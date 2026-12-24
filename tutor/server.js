#!/usr/bin/env node
// 本機家教服務。只接受同一台電腦的連線，不需要安裝套件。
//   node tutor/server.js          用 tutor/.env 的金鑰
//   node tutor/server.js --mock   不用金鑰，用假的模型試流程（只有字幕，沒有聲音）
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { REPO, loadPage, pointTarget } = require('./lib/page');
const { listBanks, loadBank, checkBank } = require('./lib/bank');
const { Lesson, ToolError } = require('./lib/engine');
const { buildSetup } = require('./lib/prompt');
const { mintToken, liveUrl } = require('./lib/gemini');
const { saveNote, saveTranscript } = require('./lib/note');
const { loadConfig } = require('./lib/config');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8' };
const PUBLIC = ['codestory', 'codeviz', 'tutor/web'];

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function createServer(cfg) {
  const lessons = new Map(); // id -> { lesson, page, transcript, remote, lastPoint }
  const subscribers = new Set(); // SSE responses
  const waiters = new Map(); // `${id}:${question_id}` -> Set<fn>
  let activeRemote = null;
  const localHost = h => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h || '');

  const sendSse = (res, data) => {
    if (res.writableEnded || res.destroyed) { subscribers.delete(res); return; }
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
  const broadcast = (x, type, name, result, snap) => {
    if (!x.remote) return;
    const msg = { type, name, result, bank: x.lesson.bank.id, page: x.lesson.bank.page, lesson: snap };
    for (const res of [...subscribers]) sendSse(res, msg);
  };
  const resolveWaiters = (id, question_id, result) => {
    if (result.already_answered) return;
    lessons.get(id).results.set(question_id, result); // 比 wait 早作答時，完整結果留著給它
    const key = `${id}:${question_id}`;
    const set = waiters.get(key);
    if (!set) return;
    waiters.delete(key);
    for (const fn of [...set]) fn(result);
  };

  function serveFile(req, res, pathname) {
    const rel = path.posix.normalize(decodeURIComponent(pathname)).replace(/^\/+/, '');
    // 只開放教材和前端程式。.env、.git、筆記、題庫都不在清單裡。
    const allowed = PUBLIC.some(p => rel === p || rel.startsWith(p + '/')) && !rel.split('/').some(s => s.startsWith('.')) && !rel.includes('\\') && !rel.includes('\0');
    const file = path.join(REPO, rel);
    if (!allowed || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new HttpError(404, '找不到這個頁面');
    if (!fs.realpathSync(file).startsWith(fs.realpathSync(REPO) + path.sep)) throw new HttpError(404, '找不到這個頁面');
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  }

  function home(res) {
    const banks = listBanks().map(id => loadBank(id));
    // 只有一回時不用選，直接打開那一回和家教面板
    if (banks.length === 1) { res.writeHead(302, { location: `/${banks[0].page}?tutor` }); return res.end(); }
    const li = banks.map(b => `<li><a href="/${b.page}?tutor">${b.title}</a></li>`).join('');
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zephyr 家教</title><body style="font:18px/1.8 system-ui;max-width:640px;margin:40px auto;padding:0 16px"><h1>Zephyr 家教</h1><p>選一回開始：</p><ul>${li}</ul></body></html>`);
  }

  async function readJson(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new HttpError(415, '只接受 JSON');
    // 擋下其他網站從瀏覽器打過來的請求
    const o = req.headers.origin;
    if (o && o !== `http://${req.headers.host}`) throw new HttpError(403, '只接受本機頁面的請求');
    let size = 0; const parts = [];
    for await (const c of req) { size += c.length; if (size > 64 * 1024) throw new HttpError(413, '內容太大'); parts.push(c); }
    try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'JSON 格式不對'); }
  }

  const find = id => { const x = lessons.get(id); if (!x) throw new HttpError(404, '這堂課已經不在了，請重新開始'); return x; };

  function endLesson(x, args = {}) {
    if (!x.lesson.ended) {
      const file = saveNote({ dir: cfg.notesDir, lesson: x.lesson, page: x.page, summary: args.summary, takeaways: Array.isArray(args.takeaways) ? args.takeaways : [] });
      x.lesson.ended = { file: path.basename(file), wip: !x.lesson.complete };
      console.log(`筆記已存：${file}`);
    }
    // 道別在存筆記之後才說，所以每次都用最新的內容重寫這堂課自己的逐字稿
    if (x.transcript.length) x.lesson.ended.transcript = saveTranscript({ dir: cfg.notesDir, note: x.lesson.ended.file, page: x.page, lines: x.transcript });
    return { saved: true, ...x.lesson.ended };
  }

  const TOOL = {
    show_question: (x, a) => x.lesson.showQuestion(a),
    submit_answer: (x, a) => x.lesson.submitAnswer({ ...a, source: 'voice' }),
    next_section: (x, a) => x.lesson.nextSection(a),
    defer_topic: (x, a) => x.lesson.deferTopic(a),
    end_session: (x, a) => ({ ...endLesson(x, a), directive: '筆記已經存好。說一句簡短的道別就停下來。' }),
    point_at: (x, a) => {
      const target = pointTarget(x.page.sections[x.lesson.section.n - 1], a.block, a.from, a.to);
      if (!target) throw new ToolError('沒有這個編號。請用這一節教材裡〔〕的編號。');
      return { target };
    },
  };

  const API = {
    // 開一堂課
    start({ bank: id, section = 1, remote = false }) {
      if (typeof id !== 'string' || !listBanks().includes(id)) throw new HttpError(400, '這一回還沒有題庫');
      const bank = loadBank(id), page = loadPage(bank.page);
      const err = checkBank(bank, page);
      if (err.length) throw new HttpError(409, `題庫和頁面對不上，請先執行 node tutor/check.js：${err[0]}`);
      const lesson = new Lesson({ id: crypto.randomUUID(), bank, start: Number(section) });
      const x = { lesson, page, transcript: [], remote: remote === true, lastPoint: null, results: new Map() };
      lessons.set(lesson.id, x);
      const snap = lesson.snapshot();
      if (x.remote) { activeRemote = x; broadcast(x, 'start', 'start', snap, snap); }
      return snap;
    },
    // 每次連線都換一個新的短期 token；指令和教材鎖在 token 裡，不經過瀏覽器
    async connect({ id, plain = false }) {
      const x = find(id);
      if (x.lesson.ended) throw new HttpError(409, '這堂課已經結束');
      if (!cfg.key) throw new HttpError(503, '還沒有金鑰。請把 tutor/.env.example 複製成 tutor/.env，填好 GEMINI_API_KEY 後重新啟動。');
      const mint = p => mintToken({ cfg, setup: buildSetup({ lesson: x.lesson, page: x.page, cfg, plain: p }) });
      const token = await mint(plain === true).catch(e => {
        // 400 可能是某個選用設定不被接受，拿掉後再試一次
        if (e.googleStatus !== 400 || plain === true) throw e;
        console.warn(`${e.message}。改用最少設定再試一次。`);
        return mint(true);
      });
      return { url: liveUrl(cfg, token), model: `models/${cfg.model}`, lesson: x.lesson.snapshot() };
    },
    // 模型的工具呼叫。規則不允許的動作回傳 error 給模型，不當成伺服器錯誤
    tool({ id, name, args, said }) {
      const x = find(id);
      if (!Object.hasOwn(TOOL, name)) return { result: { error: `沒有這個工具：${name}` }, lesson: x.lesson.snapshot() };
      try {
        if (x.lesson.ended && name !== 'end_session') throw new ToolError('這堂課已經結束');
        const result = TOOL[name](x, { ...(args && typeof args === 'object' ? args : {}), said });
        const snap = x.lesson.snapshot();
        if (x.remote) {
          if (name === 'point_at') x.lastPoint = result;
          else if ((name === 'next_section' && result.moved) || name === 'end_session') x.lastPoint = null;
          broadcast(x, 'tool', name, result, snap);
        }
        if (name === 'submit_answer') resolveWaiters(id, result.question_id, result);
        return { result, lesson: snap };
      } catch (e) {
        if (!(e instanceof ToolError)) throw e;
        return { result: { error: e.message }, lesson: x.lesson.snapshot() };
      }
    },
    // 使用者在畫面上點選
    answer({ id, question_id, choice }) {
      const x = find(id);
      const result = x.lesson.submitAnswer({ question_id, choice, source: 'click' });
      const snap = x.lesson.snapshot();
      broadcast(x, 'answer', 'answer', result, snap);
      resolveWaiters(id, result.question_id, result);
      return { result, lesson: snap };
    },
    // 對話全文只留在記憶體，下課時寫進筆記資料夾
    transcript({ id, lines }) {
      const x = find(id);
      if (!Array.isArray(lines)) throw new HttpError(400, 'lines 要是陣列');
      x.transcript.push(...lines);
      return {};
    },
    // 診斷用：只記事件和音量，不記說了什麼
    log({ line }) { console.log(`${new Date().toTimeString().slice(0, 8)} ${String(line).replace(/\s+/g, ' ').slice(0, 200)}`); return {}; },
    end({ id }) { return { result: endLesson(find(id)), lesson: find(id).lesson.snapshot() }; },
  };

  return http.createServer(async (req, res) => {
    const json = (status, body) => { res.writeHead(status, { 'content-type': MIME['.json'], 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    try {
      if (!localHost(req.headers.host)) throw new HttpError(403, '只接受 localhost');
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/tutor/')) {
        const name = pathname.slice('/api/tutor/'.length);
        if (name === 'status' && req.method === 'GET') return json(200, { tutor: true, hasKey: !!cfg.key, model: cfg.model, mock: !!cfg.mock });
        if (name === 'events' && req.method === 'GET') {
          res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
          res.flushHeaders?.();
          subscribers.add(res);
          res.on('close', () => subscribers.delete(res));
          if (activeRemote) {
            const { lesson, lastPoint } = activeRemote;
            const snap = lesson.snapshot();
            const base = { bank: lesson.bank.id, page: lesson.bank.page, lesson: snap, replay: true };
            sendSse(res, { ...base, type: 'start', name: 'start', result: snap });
            if (lastPoint) sendSse(res, { ...base, type: 'tool', name: 'point_at', result: lastPoint });
            if (snap.pending) sendSse(res, { ...base, type: 'tool', name: 'show_question', result: snap.pending });
          } else res.write(': ok\n\n');
          return;
        }
        if (name === 'wait' && req.method === 'POST') {
          const { id, question_id, timeout_ms } = await readJson(req);
          const x = find(id);
          if (typeof question_id !== 'string' || !question_id) throw new HttpError(400, '缺少 question_id');
          const done = x.results.get(question_id) || x.lesson.findAnswer(question_id);
          if (done) return json(200, done);
          const ms = timeout_ms == null ? 90000 : Math.min(Math.max(1, Number(timeout_ms) || 90000), 100000);
          const key = `${id}:${question_id}`;
          return await new Promise(resolve => {
            let settled = false;
            const finish = body => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              const set = waiters.get(key);
              if (set) { set.delete(onAnswer); if (!set.size) waiters.delete(key); }
              res.off('close', onClose);
              if (!res.writableEnded && !res.destroyed) json(200, body);
              resolve();
            };
            const onAnswer = result => finish(result);
            const onClose = () => finish({ waiting: true });
            const timer = setTimeout(() => finish({ waiting: true }), ms);
            timer.unref?.();
            if (!waiters.has(key)) waiters.set(key, new Set());
            waiters.get(key).add(onAnswer);
            res.on('close', onClose);
          });
        }
        if (!Object.hasOwn(API, name)) throw new HttpError(404, '沒有這個功能');
        if (req.method !== 'POST') throw new HttpError(405, '只接受 POST');
        return json(200, await API[name](await readJson(req)));
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, '不支援');
      if (pathname === '/') return home(res);
      serveFile(req, res, pathname);
    } catch (e) {
      const status = e instanceof ToolError ? 409 : e instanceof URIError ? 400 : e.status || 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(status, { error: status === 500 ? '服務發生錯誤，請看終端機' : e.message }); else res.end();
    }
  });
}

async function main(args) {
  let cfg = loadConfig();
  if (args.includes('--mock')) {
    const { startMock } = require('./mock/live');
    const mock = await startMock();
    cfg = { ...cfg, key: 'mock-key', mock: true, httpBase: mock.httpBase, wsBase: mock.wsBase };
  }
  const server = createServer(cfg);
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? `連接埠 ${cfg.port} 已被使用。可以在 tutor/.env 改 TUTOR_PORT。` : e.message);
    process.exit(1);
  });
  server.listen(cfg.port, '127.0.0.1', () => {
    console.log(`家教已啟動：http://localhost:${cfg.port}/`);
    console.log(cfg.mock ? '示範模式：假的模型，沒有聲音，不會連到 Google。' : cfg.key ? `模型 ${cfg.model}，已讀到金鑰。` : '還沒有金鑰：選擇題可以用，語音家教不行。請填 tutor/.env。');
    console.log(`筆記會存在 ${cfg.notesDir}`);
  });
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { createServer };
