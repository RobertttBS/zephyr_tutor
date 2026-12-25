// 從下課筆記還原學習進度。只讀 lib/note.js 寫出的格式，使用者手動改過的筆記也以現在的內容為準。
'use strict';
const fs = require('fs');
const path = require('path');
const { listLessons, loadBank, lessonCode, lessonName } = require('./bank');

const STATUS = { 未完成: 'open', 待複習: 'review', 跳過: 'skipped' };
const LABEL = { open: '還沒上完', review: '待複習', skipped: '上次跳過' };

/** 一份筆記 → { page, date, sections: Map(節 → 狀態) }；不是上課筆記就是 null */
function parseNote(text, total) {
  const page = text.match(/^source: "?(codestory\/[^"\n]+\.html)"?\s*$/m)?.[1];
  const from = Number(text.match(/^> 走過第 (\d+)/m)?.[1]);
  const count = page && total(page);
  if (!count || !(from >= 1 && from <= count)) return null;
  const sections = new Map();
  for (let n = from; n <= count; n++) sections.set(n, 'passed');
  for (const [, n, label] of text.matchAll(/^> - 第 (\d+) 節「.*」：(未完成|待複習|跳過)\s*$/gm)) if (sections.has(+n)) sections.set(+n, STATUS[label]);
  // 使用者在 TODO 打勾，就算補完了
  for (const [, box, verb, n] of text.matchAll(/^- \[([ xX])\] (複習|補上)第 (\d+) 節/gm)) if (sections.has(+n)) sections.set(+n, box !== ' ' ? 'passed' : verb === '複習' ? 'review' : 'skipped');
  return { page, date: text.match(/^date: (\S+)/m)?.[1] || '', sections };
}

/** 有紀錄的回，最近上的排最前面 */
function readProgress({ dir, repo }) {
  let files;
  try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const byPage = new Map(listLessons(repo).map(l => [l.page, l]));
  const counts = new Map();
  const total = page => {
    if (!byPage.has(page)) return 0;
    if (!counts.has(page)) counts.set(page, loadBank(byPage.get(page).id, repo).sections.length);
    return counts.get(page);
  };
  const notes = [];
  for (const f of files) {
    const file = path.join(dir, f), note = parseNote(fs.readFileSync(file, 'utf8'), total);
    if (note) notes.push({ ...note, at: f.match(/^\d{4}-\d\d-\d\d \d{4}/)?.[0] || note.date, mtime: fs.statSync(file).mtimeMs });
  }
  notes.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.mtime - b.mtime));
  const out = new Map();
  for (const { page, at, sections } of notes) {
    const x = out.get(page) || { lesson: byPage.get(page), total: total(page), sections: new Map() };
    // 以前通過的，不因為後來跳過或沒上到就退回
    for (const [n, s] of sections) if (!(x.sections.get(n) === 'passed' && (s === 'open' || s === 'skipped'))) x.sections.set(n, s);
    x.at = at;
    out.delete(page); out.set(page, x);
  }
  return [...out.values()].reverse().map(x => {
    const left = [];
    for (let n = 1; n <= x.total; n++) if (x.sections.get(n) !== 'passed') left.push({ n, status: x.sections.get(n) || 'open' });
    return { lesson: x.lesson, at: x.at, total: x.total, left };
  });
}

const leftText = left => Object.keys(LABEL).map(s => [s, left.filter(x => x.status === s).map(x => x.n)]).filter(([, ns]) => ns.length)
  .map(([s, ns]) => `第 ${ns.join('、')} 節${LABEL[s]}`).join('，');

/** 最多 2 個建議。active 是還沒下課的那一堂：{ bank, section } */
function suggest(progress, active, repo) {
  const all = listLessons(repo), done = new Set(progress.filter(p => !p.left.length).map(p => p.lesson.id));
  const out = [], used = new Set();
  const add = (lesson, what, args) => { if (lesson && !used.has(lesson.id)) { used.add(lesson.id); out.push({ text: `${what}：${lessonName(lesson)}`, args }); } };
  const makeUp = p => add(p.lesson, leftText(p.left), `${lessonCode(p.lesson)} ${p.left[0].n}`);
  const activeLesson = active && all.find(l => l.id === active.bank);
  if (activeLesson) add(activeLesson, `還沒下課，接續第 ${active.section} 節`, lessonCode(activeLesson));
  const last = activeLesson || progress[0]?.lesson;
  if (!last) { add(all[0], '從頭開始', all[0] && lessonCode(all[0])); return out; }
  if (!activeLesson && progress[0].left.length) makeUp(progress[0]);
  const next = all.slice(all.findIndex(l => l.id === last.id) + 1).find(l => !done.has(l.id));
  if (next) {
    const p = progress.find(x => x.lesson.id === next.id);
    if (p) makeUp(p); else add(next, '接著上', lessonCode(next));
  }
  for (const p of progress) if (p.left.length) makeUp(p);
  return out.slice(0, 2);
}

module.exports = { parseNote, readProgress, suggest, leftText };
