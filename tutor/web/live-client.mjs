// 和 Gemini Live 的連線：收發訊息、轉送工具呼叫、斷線續接。
// 不碰畫面，也不碰音效裝置，所以可以在 Node 裡測試。

export class LiveClient {
  /**
   * api(name, body)  呼叫本機服務
   * speaker          { play(base64, mime), clear(), drained() }
   * mic              { start(onChunk), stop() }，onChunk(base64, mime)
   * on(type, data)   畫面事件：state, lesson, question, graded, section, me, tutor, turn, ended, error
   */
  constructor({ api, speaker, mic, on, WebSocketImpl = globalThis.WebSocket, idleMs = 5 * 60e3, retryMs = 800 }) {
    Object.assign(this, { api, speaker, mic, on, WS: WebSocketImpl, idleMs, retryMs });
    this.id = null; this.ws = null; this.handle = null; this.gen = 0;
    this.plain = false; this.retries = 0; this.state = 'idle'; this.busy = false; this.cancelled = new Set();
  }

  setState(s, detail) { this.state = s; this.on('state', { state: s, detail }); }

  async start({ bank, section }) {
    const lesson = await this.api('start', { bank, section });
    this.id = lesson.id;
    this.on('lesson', lesson);
    await this.open();
  }

  /** resume=true 時用續接代碼接回同一段對話 */
  async open({ resume = false } = {}) {
    const gen = ++this.gen;
    this.setState('connecting');
    let c;
    try { c = await this.api('connect', { id: this.id, plain: this.plain }); }
    catch (e) { if (gen === this.gen) this.fail(e.message); return; }
    if (gen !== this.gen) return; // 等 token 的時候，使用者已經按了暫停或結束
    this.on('lesson', c.lesson);
    const handle = resume ? this.handle : null;
    if (!resume) this.handle = null;
    const ws = this.ws = new this.WS(c.url);
    ws.binaryType = 'arraybuffer';
    this.ready = false;
    let chain = Promise.resolve(); // 工具呼叫要等本機服務，訊息仍然依序處理
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: c.model, sessionResumption: handle ? { handle } : {} } }));
    ws.onmessage = ev => {
      chain = chain.then(async () => {
        if (gen !== this.gen) return;
        const d = ev.data;
        const text = typeof d === 'string' ? d : new TextDecoder().decode(d instanceof ArrayBuffer ? d : await d.arrayBuffer());
        await this.receive(JSON.parse(text), { resumed: !!handle });
      }).catch(e => { if (gen === this.gen) this.fail(e.message); });
    };
    ws.onclose = ev => { chain = chain.then(() => { if (gen === this.gen) this.lost(ev, { resumed: !!handle }); }); };
  }

  send(msg) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  say(text) { this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }); }

  async receive(m, { resumed }) {
    if (m.setupComplete) {
      this.ready = true; this.busy = false;
      this.setState('live'); this.touch();
      await this.mic.start((data, mimeType) => { if (this.ready) this.send({ realtimeInput: { audio: { data, mimeType } } }); });
      // Live API 要先收到使用者的話才會開口
      if (!resumed) this.say('【畫面】使用者已經準備好了，請依目前進度開始。');
      return;
    }
    if (m.sessionResumptionUpdate) {
      const u = m.sessionResumptionUpdate;
      if (u.resumable && u.newHandle) this.handle = u.newHandle;
    }
    if (m.toolCallCancellation) for (const id of m.toolCallCancellation.ids || []) this.cancelled.add(id);
    if (m.serverContent) this.content(m.serverContent);
    if (m.toolCall) await this.tools(m.toolCall.functionCalls || []);
    if (m.goAway) { this.leaving = true; if (!this.busy) this.reconnect(); }
  }

  content(c) {
    if (c.interrupted) this.speaker.clear();
    for (const p of (c.modelTurn && c.modelTurn.parts) || []) if (p.inlineData) { this.busy = true; this.speaker.play(p.inlineData.data, p.inlineData.mimeType); }
    if (c.inputTranscription && c.inputTranscription.text) { this.touch(); this.on('me', c.inputTranscription.text); }
    if (c.outputTranscription && c.outputTranscription.text) { this.busy = true; this.on('tutor', c.outputTranscription.text); }
    if (c.turnComplete || c.interrupted) {
      // 連線能撐過一輪對話，才算真的恢復正常
      this.busy = false; this.retries = 0; this.on('turn');
      if (this.finishing) return void this.finish().catch(e => this.fail(e.message));
      if (this.leaving) this.reconnect();
    }
  }

  async tools(calls) {
    this.touch();
    const gen = this.gen, responses = [];
    let after = null;
    for (const fc of calls) {
      if (this.cancelled.has(fc.id)) continue;
      const { result, lesson } = await this.api('tool', { id: this.id, name: fc.name, args: fc.args || {} });
      if (gen !== this.gen) return;
      this.on('lesson', lesson);
      responses.push({ id: fc.id, name: fc.name, response: result });
      if (result.error) continue;
      if (fc.name === 'show_question') this.on('question', result);
      if (fc.name === 'submit_answer' && !result.already_answered) this.on('graded', result);
      if (fc.name === 'next_section' && result.moved) after = 'section';
      if (fc.name === 'end_session') after = 'end';
    }
    if (after === 'section') return this.changeSection();
    if (responses.length) this.send({ toolResponse: { functionResponses: responses } });
    if (after === 'end') this.wrapUp();
  }

  /** 下一節用新的連線，模型只會拿到那一節的教材 */
  async changeSection() {
    const gen = ++this.gen; // 舊連線之後的訊息和斷線都不用再理
    this.ready = false; this.handle = null; // 續接代碼屬於上一節，不能帶過來
    await this.speaker.drained();
    if (gen !== this.gen) return;
    this.drop();
    this.on('section');
    await this.open();
  }

  /** 使用者在畫面上點選 */
  async pick(question_id, choice) {
    const { result, lesson } = await this.api('answer', { id: this.id, question_id, choice });
    this.touch(); this.speaker.clear();
    this.on('lesson', lesson); this.on('graded', result);
    this.say(`【畫面】使用者點選作答。判定結果：${JSON.stringify(result)}`);
  }

  /** 文字輸入：不方便說話時用 */
  type(text) { this.touch(); this.speaker.clear(); this.on('me', text); this.on('turn'); this.say(text); }

  touch() { clearTimeout(this.idle); this.idle = setTimeout(() => { if (this.state === 'live') this.pause('5 分鐘沒有互動，已自動暫停'); }, this.idleMs); this.idle.unref?.(); }

  drop() {
    this.gen++; this.ready = false; this.leaving = false; this.busy = false; clearTimeout(this.idle); clearTimeout(this.timer);
    this.mic.stop();
    if (this.ws) { try { this.ws.close(1000); } catch { /* 已經關了 */ } this.ws = null; }
  }

  pause(detail) { this.drop(); this.speaker.clear(); this.setState('paused', detail); }
  resume() { this.retries = 0; return this.open({ resume: !!this.handle }); }

  reconnect() { const resume = !!this.handle; this.drop(); return this.open({ resume }); }

  lost(ev, { resumed }) {
    const wasReady = this.ready;
    this.drop();
    if (this.finishing) return void this.finish().catch(e => this.fail(e.message));
    if (ev.code === 1008 && /inactivity/i.test(ev.reason || '')) return this.setState('paused', '太久沒有聲音，連線已暫停');
    const why = `${ev.reason || '連線中斷'}（代碼 ${ev.code || '無'}）`;
    if (this.retries >= 3) return this.fail(why);
    this.retries++;
    if (!wasReady) {
      // 還沒接上就被拒絕：先放棄續接，再放棄選用設定
      if (resumed) this.handle = null; else if (!this.plain) this.plain = true; else return this.fail(why);
    }
    this.setState('connecting', '重新連線');
    this.timer = setTimeout(() => this.open({ resume: !!this.handle }), this.retryMs * this.retries);
  }

  fail(message) { this.drop(); this.speaker.clear(); this.setState('error', message); }

  /** 筆記已存，等家教道別完再關 */
  wrapUp() { this.finishing = true; this.timer = setTimeout(() => this.finish().catch(e => this.fail(e.message)), 12000); this.timer.unref?.(); }
  async finish() {
    if (this.closing) return;
    this.closing = true;
    let lesson;
    try { ({ lesson } = await this.api('end', { id: this.id })); } catch (e) { this.closing = false; throw e; }
    await this.speaker.drained();
    this.drop(); this.setState('ended'); this.on('ended', lesson.ended);
  }
  /** 按「結束並存筆記」：不等模型，直接用目前的紀錄存 */
  async stop() { this.speaker.clear(); return this.finish(); }
}
