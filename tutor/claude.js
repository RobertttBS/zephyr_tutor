#!/usr/bin/env node
// 給外部代理（例如 Claude Code 語音對話）操作本機家教頁面的 CLI。
'use strict';
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./lib/config');
const { listBanks, loadBank } = require('./lib/bank');
const { loadPage, sectionText } = require('./lib/page');

const LESSON_FILE = path.join(__dirname, '.claude-lesson'); // 第 1 行課堂 ID，第 2 行最後出的題號
const { port } = loadConfig();
const BASE = `http://127.0.0.1:${port}`;
const OLD_SERVER_MSG = '目前的本機服務是舊版（缺少 /api/tutor/events 或 /api/tutor/wait）。請重新啟動 node tutor/server.js';

function die(msg) {
  console.error(msg);
  process.exit(1);
}

async function post(name, body) {
  let res;
  try {
    res = await fetch(`${BASE}/api/tutor/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    die('本機服務沒有在跑。請先執行 node tutor/server.js');
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (name === 'wait' && res.status === 404 && j.error === '沒有這個功能') die(OLD_SERVER_MSG);
    die(j.error || `本機服務回應 ${res.status}`);
  }
  return j;
}

async function readReplay() {
  let res;
  try {
    res = await fetch(`${BASE}/api/tutor/events`);
  } catch {
    die('本機服務沒有在跑。請先執行 node tutor/server.js');
  }
  if (res.status === 404) die(OLD_SERVER_MSG);
  if (!res.ok) die(`讀取課堂狀態失敗（${res.status}）`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const timer = setTimeout(() => reader.cancel().catch(() => {}), 2000);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const m = buf.match(/^data: (.*)$/m);
      if (m) return JSON.parse(m[1]).lesson;
      if (buf.includes('\n\n') && !buf.includes('data:')) return null;
    }
    return null;
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => {});
  }
}

function readLessonId() {
  let id = '';
  try { id = fs.readFileSync(LESSON_FILE, 'utf8').split('\n')[0].trim(); } catch { /* handled below */ }
  if (!id) die('還沒有開始上課。請先執行 node tutor/claude.js start');
  return id;
}

function onlyBank() {
  const banks = listBanks();
  if (banks.includes('05-sched/05-mq-best')) return '05-sched/05-mq-best';
  if (banks.length === 1) return banks[0];
  die('找不到預設題庫 05-sched/05-mq-best');
}

function printSection(bankId, n) {
  const bank = loadBank(bankId);
  const page = loadPage(bank.page);
  const sec = page.sections[n - 1];
  if (!sec) die(`找不到第 ${n} 節的教材`);
  console.log(sectionText(sec));
}

function parseIntArg(raw, name) {
  if (!/^-?\d+$/.test(String(raw))) die(`${name} 必須是整數`);
  return Number(raw);
}

async function main([cmd, ...args]) {
  switch (cmd) {
    case 'start': {
      const section = args[0] == null ? 1 : parseIntArg(args[0], 'section');
      const bankId = onlyBank();
      const bank = loadBank(bankId);
      await readReplay(); // 確認 server 有 /api/tutor/events（避免連到舊版 server）
      const snap = await post('start', { bank: bankId, section, remote: true });
      fs.writeFileSync(LESSON_FILE, snap.id + '\n');
      console.log(`頁面：http://localhost:${port}/${bank.page}?tutor=claude`);
      console.log(`課堂 ID：${snap.id}`);
      console.log('---');
      printSection(bankId, snap.section.n);
      break;
    }
    case 'point': {
      if (args.length < 1 || args.length > 3) die('用法：node tutor/claude.js point <block> [from] [to]');
      const id = readLessonId();
      const toolArgs = { block: parseIntArg(args[0], 'block') };
      if (args[1] != null) toolArgs.from = parseIntArg(args[1], 'from');
      if (args[2] != null) toolArgs.to = parseIntArg(args[2], 'to');
      const { result } = await post('tool', { id, name: 'point_at', args: toolArgs });
      if (result?.error) die(result.error);
      const lines = result.target?.lines ? `（第 ${result.target.lines[0]}–${result.target.lines[1]} 行）` : '';
      console.log(`已標示〔${toolArgs.block}〕${lines}`);
      break;
    }
    case 'ask': {
      const kind = args[0];
      if (kind !== 'probe' && kind !== 'confirm') die('用法：node tutor/claude.js ask probe|confirm');
      const id = readLessonId();
      const { result } = await post('tool', { id, name: 'show_question', args: { kind } });
      if (result?.error) die(result.error);
      fs.writeFileSync(LESSON_FILE, `${id}\n${result.question_id}\n`);
      console.log(`[${result.kind}] ${result.question_id}`);
      console.log(result.question);
      for (const o of result.options || []) console.log(`${o.key}. ${o.text}`);
      break;
    }
    case 'wait': {
      const id = readLessonId();
      const qid = fs.readFileSync(LESSON_FILE, 'utf8').split('\n')[1];
      if (!qid) die('還沒有出題。請先執行 ask probe 或 ask confirm');
      const result = await post('wait', { id, question_id: qid });
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case 'answer': {
      const raw = String(args[0] ?? '').trim();
      const choice = raw.toLowerCase() === 'unsure' ? 'unsure' : raw.toUpperCase();
      if (!['A', 'B', 'C', 'D', 'unsure'].includes(choice)) die('用法：node tutor/claude.js answer <A-D|unsure>');
      const id = readLessonId();
      const lesson = await readReplay();
      if (!lesson || lesson.id !== id) die('這堂課已經不是目前的遠端課堂，請重新執行 node tutor/claude.js start');
      if (!lesson.pending) die('目前沒有等待回答的題目。請先執行 ask probe 或 ask confirm');
      const { result } = await post('tool', { id, name: 'submit_answer', args: { question_id: lesson.pending.question_id, choice } });
      if (result?.error) die(result.error);
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case 'next': {
      const id = readLessonId();
      const { result } = await post('tool', { id, name: 'next_section', args: {} });
      if (result?.error) die(result.error);
      if (result.finished) { console.log('這是最後一節。'); break; }
      printSection(onlyBank(), result.section.n);
      break;
    }
    default:
      die('用法：node tutor/claude.js <start [section] | point <block> [from] [to] | ask probe|confirm | wait | answer <A-D|unsure> | next>');
  }
}

main(process.argv.slice(2));
