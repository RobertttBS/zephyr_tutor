// 語音家教面板。只有本機服務在跑時才會載入。
import { LiveClient } from './live-client.mjs';
import { Mic, Speaker } from './audio.mjs';

const { status, bank, sections, fmt, KEYS } = window.TUTOR_LOCAL;
const api = async (name, body) => {
  const r = await fetch(`/api/tutor/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `本機服務回應 ${r.status}`);
  return j;
};
const silent = { allow() {}, start() {}, stop() {}, release() {} };

document.body.insertAdjacentHTML('beforeend', `
<button type="button" class="tv-open">語音家教</button>
<section class="tv" hidden aria-label="語音家教">
  <div class="tv-hd"><b>語音家教</b><span class="tv-st" role="status"></span><button type="button" class="tv-x" aria-label="收起面板">×</button></div>
  <div class="tv-body"></div>
  <form class="tv-ft tv-say" hidden><input type="text" aria-label="用打字的回答" placeholder="也可以打字" autocomplete="off"><button class="tq-btn">送出</button></form>
  <div class="tv-ft"><select aria-label="從哪一節開始">${sections.map(s => `<option value="${s.n}">從第 ${s.n} 節開始：${fmt(s.title)}</option>`).join('')}</select>
    <button type="button" class="tq-btn main" data-do="start">開始</button>
    <button type="button" class="tq-btn" data-do="pause" hidden>暫停</button>
    <button type="button" class="tq-btn main" data-do="resume" hidden>繼續</button>
    <button type="button" class="tq-btn" data-do="stop" hidden>結束並存筆記</button></div>
</section>`);
const $ = s => document.querySelector(s);
const panel = $('.tv'), opener = $('.tv-open'), body = $('.tv-body'), pick = $('.tv select'), say = $('.tv-say');
const btn = Object.fromEntries([...panel.querySelectorAll('[data-do]')].map(b => [b.dataset.do, b]));

const line = (cls, html) => { const p = document.createElement('p'); p.className = cls; p.innerHTML = html; body.append(p); body.scrollTop = body.scrollHeight; return p; };
const note = (text, cls = 'sys') => { const p = line(cls, ''); p.textContent = text; };
let talk = null; // 字幕是一小段一小段來的，同一個人說的接在同一行
const caption = (who, text) => {
  if (!talk || talk.who !== who) talk = { who, p: line(who === 'me' ? 'me' : 'ai', '') };
  talk.p.textContent += text; body.scrollTop = body.scrollHeight;
};

let card = null, where = null;
function showQuestion(q) {
  if (card && card.q.question_id === q.question_id) return;
  talk = null;
  const el = document.createElement('div'); el.className = 'tq'; el.setAttribute('role', 'group');
  el.innerHTML = `<div class="tq-h"><b>${q.kind === 'probe' ? '先想一想' : '確認一下'}</b><span>點選，或直接說出答案</span></div><p class="tq-q">${fmt(q.question)}</p>
    <div class="tq-opts">${q.options.map(o => `<button type="button" class="tq-opt" data-k="${o.key}"><span class="k">${o.key}</span><span>${fmt(o.text)}</span></button>`).join('')}</div><div class="tq-out"></div>`;
  el.querySelectorAll('.tq-opt').forEach(b => b.addEventListener('click', async () => {
    el.querySelectorAll('.tq-opt').forEach(x => { x.disabled = true; });
    try { await client.pick(q.question_id, b.dataset.k); }
    catch (e) { note(e.message, 'err'); if (!el.dataset.done) el.querySelectorAll('.tq-opt').forEach(x => { x.disabled = false; }); }
  }));
  body.append(el); body.scrollTop = body.scrollHeight;
  card = { q, el };
}
function showGrade(r) {
  if (!card || card.q.question_id !== r.question_id) return;
  const { el } = card; el.dataset.done = '1';
  el.querySelectorAll('.tq-opt').forEach(b => {
    b.disabled = true;
    if (b.dataset.k === r.choice) b.classList.add(r.kind === 'probe' ? 'pick' : r.correct ? 'ok' : 'no');
    if (r.answer && b.dataset.k === r.answer.key) b.classList.add('ok');
  });
  if (r.kind === 'confirm') el.querySelector('.tq-out').innerHTML = `<div class="tq-fb ${r.correct ? 'ok' : 'no'}"><p><b>${r.correct ? '答對了。' : '還差一點。'}</b>${fmt(r.why)}</p></div>`;
  talk = null; card = null; body.scrollTop = body.scrollHeight;
}

const TEXT = { idle: '準備好就按開始', connecting: '連線中', live: '正在上課，直接說話就可以', paused: '已暫停', ended: '已結束', error: '出了問題' };
function render({ state, detail }) {
  $('.tv-st').textContent = detail && state !== 'error' ? `${TEXT[state]}：${detail}` : TEXT[state];
  const active = ['connecting', 'live', 'paused'].includes(state), retry = state === 'error' && client && client.id;
  pick.hidden = active || !!retry;
  btn.start.hidden = active || !!retry; btn.pause.hidden = !['connecting', 'live'].includes(state);
  btn.resume.hidden = state !== 'paused' && !retry; btn.stop.hidden = !active && !retry;
  say.hidden = state !== 'live';
  if (state === 'error') note(detail, 'err');
  if (state === 'paused' || state === 'error') mic.release(); // 暫停時不佔用麥克風
}

let client = null;
const mic = status.mock ? silent : new Mic(), speaker = new Speaker();
const handlers = {
  state: render,
  lesson(l) {
    if (where === l.section.n) return;
    where = l.section.n; talk = null;
    note(`第 ${l.section.n} 節：${l.section.title}`);
    document.getElementById('s' + l.section.n)?.scrollIntoView({ behavior: 'smooth' });
  },
  question: showQuestion, graded: showGrade, section() { card = null; },
  me: t => caption('me', t), tutor: t => caption('ai', t), turn() { talk = null; },
  ended(e) { note(`筆記已存：${e.file}${e.wip ? '（還沒走完，標成 wip）' : ''}`); mic.release(); card = null; },
};

btn.start.addEventListener('click', async () => {
  btn.start.disabled = true;
  body.replaceChildren(); where = null; card = null; talk = null; client = null;
  try {
    await speaker.unlock();
    await mic.allow(); // 先拿到麥克風授權再連線
    client = new LiveClient({ api, speaker, mic, on: (t, d) => handlers[t](d) });
    await client.start({ bank, section: +pick.value });
  } catch (e) {
    note(e.name === 'NotAllowedError' ? '瀏覽器沒有麥克風權限。請在網址列旁允許麥克風，再按一次開始。' : e.message, 'err');
    if (!client || !client.id) { mic.release(); render({ state: 'idle' }); }
  } finally { btn.start.disabled = false; }
});
btn.pause.addEventListener('click', () => client.pause());
btn.resume.addEventListener('click', async () => { try { await mic.allow(); await client.resume(); } catch (e) { note(e.message, 'err'); } });
btn.stop.addEventListener('click', () => client.stop().catch(e => note(e.message, 'err')));
say.addEventListener('submit', ev => { ev.preventDefault(); const i = say.querySelector('input'); const t = i.value.trim(); if (t) client.type(t); i.value = ''; });
opener.addEventListener('click', () => { panel.hidden = false; opener.hidden = true; btn.start.focus(); });
$('.tv-x').addEventListener('click', () => { panel.hidden = true; opener.hidden = false; });

render({ state: 'idle' });
if (status.mock) note('示範模式：假的模型，只有字幕，沒有聲音。用來試出題和作答的流程。');
else if (!status.hasKey) note('還沒有金鑰。請把 tutor/.env.example 複製成 tutor/.env，填好後重新啟動服務。', 'err');
