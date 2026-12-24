'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createServer } = require('../server');
const { loadBank } = require('../lib/bank');

const BANK = '05-sched/05-mq-best', bank = loadBank(BANK);

async function rig(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tutor-remote-'));
  const cfg = { key: '', model: 'gemini-live-1', lang: 'zh-Hant', voice: '', notesDir: dir, apiVersion: 'v1beta', httpBase: 'http://127.0.0.1:0', wsBase: 'ws://127.0.0.1:0' };
  const server = createServer(cfg);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (name, body) => {
    const r = await fetch(`${base}/api/tutor/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    assert.equal(r.ok, true, JSON.stringify(j));
    return j;
  };
  const openEvents = async () => {
    const ac = new AbortController();
    const res = await fetch(`${base}/api/tutor/events`, { signal: ac.signal });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const events = [];
    let buf = '';
    const waiters = [];
    const pump = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) !== -1) {
            const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
            const m = chunk.match(/^data: (.*)$/m);
            if (!m) continue;
            const ev = JSON.parse(m[1]);
            events.push(ev);
            for (const w of [...waiters]) if (w.pred(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); }
          }
        }
      } catch { /* aborted */ }
    })();
    const next = (pred = () => true, label = 'event') => new Promise((resolve, reject) => {
      const hit = events.find(pred);
      if (hit) return resolve(hit);
      const timer = setTimeout(() => reject(new Error(`等不到 ${label}：${JSON.stringify(events)}`)), 3000);
      timer.unref();
      waiters.push({ pred, resolve: ev => { clearTimeout(timer); resolve(ev); } });
    });
    const close = () => { ac.abort(); return pump; };
    return { events, next, close };
  };
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { base, api, openEvents };
}

test('events 廣播 remote 課堂（不洩漏 correct:true），忽略非 remote 課堂', async t => {
  const r = await rig(t);
  const sub = await r.openEvents();
  t.after(() => sub.close());

  // 非 remote 課堂不應廣播
  await r.api('start', { bank: BANK, section: 1 });
  // remote 課堂應廣播 start / point_at / show_question / answer
  const snap = await r.api('start', { bank: BANK, section: 1, remote: true });
  const evStart = await sub.next(e => e.type === 'start', 'start');
  assert.equal(evStart.lesson.id, snap.id);
  assert.equal(evStart.bank, BANK);

  await r.api('tool', { id: snap.id, name: 'point_at', args: { block: 1 } });
  const evPoint = await sub.next(e => e.type === 'tool' && e.name === 'point_at', 'point_at');
  assert.ok(evPoint.result.target);

  await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'probe' } });
  const evProbe = await sub.next(e => e.type === 'tool' && e.name === 'show_question', 'probe');
  assert.equal(evProbe.result.kind, 'probe');

  await r.api('answer', { id: snap.id, question_id: evProbe.result.question_id, choice: 'B' });
  const evAns = await sub.next(e => e.type === 'answer', 'answer');
  assert.equal(evAns.result.choice, 'B');

  await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'confirm' } });
  const evConfirm = await sub.next(e => e.type === 'tool' && e.name === 'show_question' && e.result.kind === 'confirm', 'confirm');
  assert.ok(!JSON.stringify(evConfirm.result.options).includes('"correct":true'));
  assert.ok(!JSON.stringify(evConfirm.lesson.pending.options).includes('"correct":true'));
  assert.ok(!sub.events.filter(e => e.type === 'start' || e.name === 'show_question').some(e => JSON.stringify(e).includes('"correct":true')));
  assert.equal(sub.events.filter(e => e.type === 'start').length, 1);
});

test('晚連上 events 會重播 section、lastPoint、pending question；換節會清掉 lastPoint', async t => {
  const r = await rig(t);
  const snap = await r.api('start', { bank: BANK, section: 1, remote: true });
  await r.api('tool', { id: snap.id, name: 'point_at', args: { block: 1 } });
  const { result: q } = await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'probe' } });

  const sub1 = await r.openEvents();
  const s1 = await sub1.next(e => e.type === 'start', 'replay start');
  const p1 = await sub1.next(e => e.name === 'point_at', 'replay point');
  const q1 = await sub1.next(e => e.name === 'show_question', 'replay question');
  assert.equal(s1.replay, true);
  assert.equal(s1.lesson.section.n, 1);
  assert.ok(p1.result.target);
  assert.equal(q1.result.question_id, q.question_id);
  assert.ok(!JSON.stringify(q1.result.options).includes('"correct":true'));
  await sub1.close();

  // 完成第一節並換到第二節後，重播應為第 2 節且不帶舊的 point_at
  await r.api('answer', { id: snap.id, question_id: q.question_id, choice: 'B' });
  const { result: c1 } = await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'confirm' } });
  const rightIdx = bank.sections[0].confirm[0].options.findIndex(o => o.correct);
  await r.api('tool', { id: snap.id, name: 'submit_answer', args: { question_id: c1.question_id, choice: 'ABCD'[rightIdx] } });
  await r.api('tool', { id: snap.id, name: 'next_section', args: {} });

  const sub2 = await r.openEvents();
  const s2 = await sub2.next(e => e.type === 'start', 'replay s2');
  assert.equal(s2.lesson.section.n, 2);
  await new Promise(ok => setTimeout(ok, 40));
  assert.equal(sub2.events.some(e => e.name === 'point_at'), false);
  await sub2.close();
});

test('wait 在作答後立刻回傳完整結果；已作答立即回傳；逾時回傳 waiting:true', async t => {
  const r = await rig(t);
  const snap = await r.api('start', { bank: BANK, section: 1, remote: true });
  const { result: q } = await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'probe' } });

  // 逾時
  const timedOut = await r.api('wait', { id: snap.id, question_id: q.question_id, timeout_ms: 60 });
  assert.deepEqual(timedOut, { waiting: true });

  // 等待點選作答
  const pendingWait = r.api('wait', { id: snap.id, question_id: q.question_id, timeout_ms: 5000 });
  await new Promise(ok => setTimeout(ok, 20));
  await r.api('answer', { id: snap.id, question_id: q.question_id, choice: 'B' });
  const fresh = await pendingWait;
  assert.equal(fresh.question_id, q.question_id);
  assert.equal(fresh.choice, 'B');
  assert.ok(fresh.reply);
  assert.ok(fresh.directive);

  // 已作答：立即回傳（經由 Lesson.findAnswer）
  const already = await r.api('wait', { id: snap.id, question_id: q.question_id, timeout_ms: 5000 });
  assert.equal(already.question_id, q.question_id);
  assert.equal(already.choice, 'B');
  assert.equal(already.level, fresh.level);

  // 等待語音作答（confirm）
  const { result: c } = await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'confirm' } });
  const rightIdx = bank.sections[0].confirm[0].options.findIndex(o => o.correct);
  const waitConfirm = r.api('wait', { id: snap.id, question_id: c.question_id, timeout_ms: 5000 });
  await new Promise(ok => setTimeout(ok, 20));
  await r.api('tool', { id: snap.id, name: 'submit_answer', args: { question_id: c.question_id, choice: 'ABCD'[rightIdx] } });
  const confirmRes = await waitConfirm;
  assert.equal(confirmRes.correct, true);
  assert.ok(confirmRes.directive);
  assert.ok(confirmRes.why);
});

test('events 擋掉非 localhost Host；wait 提早斷線不會讓服務出錯', async t => {
  const r = await rig(t);
  const u = new URL(r.base);
  const status = await new Promise((ok, no) => {
    const req = http.request({ host: u.hostname, port: u.port, path: '/api/tutor/events', headers: { host: 'evil.example' } }, res => { res.resume(); ok(res.statusCode); });
    req.on('error', no); req.end();
  });
  assert.equal(status, 403);

  const snap = await r.api('start', { bank: BANK, section: 1, remote: true });
  const { result: q } = await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'probe' } });
  const ac = new AbortController();
  const p = fetch(`${r.base}/api/tutor/wait`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: snap.id, question_id: q.question_id, timeout_ms: 5000 }),
    signal: ac.signal,
  }).catch(() => {});
  await new Promise(ok => setTimeout(ok, 20));
  ac.abort();
  await p;
  // 服務仍正常回應
  const again = await r.api('wait', { id: snap.id, question_id: q.question_id, timeout_ms: 40 });
  assert.deepEqual(again, { waiting: true });
});

test('比 wait 早點選，wait 仍拿得到含 directive 的完整結果', async t => {
  const r = await rig(t);
  const snap = await r.api('start', { bank: BANK, section: 1, remote: true });
  const q = (await r.api('tool', { id: snap.id, name: 'show_question', args: { kind: 'probe' } })).result;
  await r.api('answer', { id: snap.id, question_id: q.question_id, choice: 'B' });
  const got = await r.api('wait', { id: snap.id, question_id: q.question_id, timeout_ms: 100 });
  assert.equal(got.choice, 'B');
  assert.ok(got.directive);
  assert.ok(got.reply);
});
