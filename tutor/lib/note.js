// Obsidian 筆記：frontmatter → TODO → 摘要 callout → 正文
// Note structure 的細節還沒定，收到之後改這個檔案。
'use strict';
const fs = require('fs');
const path = require('path');
const { conclusion } = require('./page');

const pad = n => String(n).padStart(2, '0');
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = d => `${pad(d.getHours())}${pad(d.getMinutes())}`;
const one = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const LABEL = { passed: '通過', review: '待複習', skipped: '跳過', open: '未完成' };

function renderNote({ lesson, page, summary, takeaways = [], now = new Date() }) {
  const scope = lesson.scope, open = scope.filter(r => r.status !== 'passed'), wip = open.length > 0;
  const L = [];
  L.push('---', `title: ${JSON.stringify(`${page.title}（蘇格拉底對話）`)}`, `date: ${day(now)}`, 'tags:', '  - zephyr', '  - socratic');
  if (wip) L.push('  - wip');
  L.push(`source: ${JSON.stringify(lesson.bank.page)}`, '---', '');

  const todo = [];
  for (const r of scope) {
    const miss = r.confirm.map(c => c.misconception).filter(Boolean);
    if (r.status === 'review') todo.push(`- [ ] 複習第 ${r.n} 節「${r.title}」：兩題確認題都沒過${miss.length ? `，卡在「${miss.join('」和「')}」` : ''}。`);
    if (r.status === 'skipped') todo.push(`- [ ] 補上第 ${r.n} 節「${r.title}」：這次跳過，還沒確認。`);
  }
  for (const d of lesson.deferred) todo.push(`- [ ] ${one(d.topic)}：${one(d.reason)}${d.source === 'user_deferred' ? '（你說下次再看）' : ''}`);
  if (todo.length) L.push('## TODO — Next Steps', '', ...todo, '');

  const pass = scope.filter(r => r.status === 'passed').length;
  L.push('> [!summary] 這次的重點', `> 走過第 ${scope[0].n}${lesson.section.n > scope[0].n ? ` 到第 ${lesson.section.n}` : ''} 節，${pass} / ${scope.length} 節通過確認。`);
  if (one(summary)) L.push('>', `> ${one(summary)}（家教整理，未核對）`);
  L.push('');
  if (wip) L.push('> [!warning] 還沒走完', ...open.map(r => `> - 第 ${r.n} 節「${r.title}」：${LABEL[r.status]}`), '');

  const said = takeaways.map(one).filter(Boolean).slice(0, 5);
  if (said.length) L.push('## 我說出來的理解', '', '家教整理，未核對。', '', ...said.map(t => `- ${t}`), '');

  for (const r of scope) {
    if (!r.probe && !r.confirm.length) continue;
    L.push(`## ${r.n}. ${r.title}`, '', conclusion(page.sections[r.n - 1]), '');
    if (r.probe) L.push(`- **一開始的想法**：${r.probe.text}`);
    r.confirm.forEach((c, i) => L.push(`- **確認題 ${i + 1}**：${c.question}`, `  - 我選「${c.text}」，${c.correct ? '答對。' : `沒答對${c.misconception ? `。誤解：${c.misconception}` : ''}。`}`));
    L.push('');
  }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function saveNote({ dir, lesson, page, summary, takeaways, now = new Date() }) {
  fs.mkdirSync(dir, { recursive: true });
  const base = `${day(now)} ${time(now)} ${page.title}`.replace(/[\\/:*?"<>|#^[\]]/g, '-');
  const text = renderNote({ lesson, page, summary, takeaways, now });
  for (let i = 1; ; i++) {
    const file = path.join(dir, `${base}${i > 1 ? ` (${i})` : ''}.md`);
    try { fs.writeFileSync(file, text, { flag: 'wx' }); return file; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

module.exports = { renderNote, saveNote };
