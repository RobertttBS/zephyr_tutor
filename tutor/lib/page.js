// 讀 code-story 產生的頁面：取出 const D = {...}，把小節轉成純文字
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');

function extractData(html) {
  const m = html.match(/^const D = (\{.*\});\s*$/m);
  if (!m) throw new Error('頁面裡找不到 const D = {...}，code-story 的輸出格式可能改了');
  return JSON.parse(m[1]);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
function strip(html) {
  return String(html ?? '')
    .replace(/<(\/p|\/li|br|\/div|\/tr)[^>]*>/g, '\n')
    .replace(/<[a-z/!][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENT[e]);
}
// 比對用：去掉反引號，把連續空白縮成一個
const norm = s => String(s).replace(/`/g, '').replace(/\s+/g, ' ').trim();

function figText(f) {
  const out = [`【圖表】${f.title || f.name || ''}`];
  if (f.type === 'table') {
    out.push(f.cols.map(strip).join(' | '));
    for (const r of f.rows) out.push(r.cells.map(strip).join(' | '));
  } else if (f.type === 'memory') {
    for (const st of f.states || [f]) {
      if (st.name) out.push(`狀態：${strip(st.name)}`);
      out.push(st.regions.map(r => strip(r.label) + (r.sub ? `（${strip(r.sub)}）` : '')).join('、'));
      const at = id => { const [rid, end] = String(id ?? '').split(':'); const r = st.regions.find(x => x.id === rid); return r ? strip(r.label) + (end ? ' 的結尾' : '') : ''; };
      for (const p of st.ptrs || []) out.push(strip(p.label) + (at(p.at) ? `（指向 ${at(p.at)}）` : ''));
      for (const p of st.spans || []) out.push(strip(p.label) + (at(p.from) ? `（範圍 ${at(p.from)}${p.to !== p.from && at(p.to) ? ` 到 ${at(p.to)}` : ''}）` : ''));
      if (st.note) out.push(strip(st.note));
    }
  } else if (f.type === 'struct') {
    for (const s of f.structs || [f]) {
      if (s !== f && s.name) out.push(`〈${strip(s.name)}〉`);
      for (const x of s.fields) out.push(x.gap != null ? `… ${x.gap === true ? '' : strip(x.gap)}`.trim() : [x.name, x.type, x.val, x.note].filter(v => v != null).map(strip).join(' '));
    }
  } else if (f.type === 'chain') {
    for (const it of f.items) out.push([it.fn, it.file, it.note].filter(Boolean).map(strip).join(' '));
  } else if (f.type === 'flow') {
    const name = Object.fromEntries(f.nodes.map(n => [n.id, n.label]));
    for (const n of f.nodes) out.push(strip(n.label) + (n.sub ? `（${strip(n.sub)}）` : ''));
    for (const e of f.edges || []) out.push(`${name[e.from]} → ${name[e.to]}${e.label ? `：${strip(e.label)}` : ''}`);
  } else if (f.type === 'queue') {
    out.push(f.slots.map((s, i) => `[${s.idx ?? i}] ${strip(s.label)}`).join('、'));
    for (const p of f.ptrs || []) { const s = f.slots[p.at] || f.slots.find(x => x.id === p.at); out.push(strip(p.label) + (s ? `（指向 ${strip(s.label)}）` : '')); }
  }
  if (f.caption) out.push(strip(f.caption));
  return out.join('\n');
}

function blockText(b) {
  if (b.type === 'p') return strip(b.html);
  if (b.type === 'code') {
    const lines = b.lines.map(l => (l.gap ? `… 略過 ${l.gap} 行` : `${l.n}: ${l.t}${l.off ? '   // 這個組態不會編進去' : ''}`));
    return `【程式碼】${b.file}${b.title && b.title !== b.file ? `（${strip(b.title)}）` : ''}\n${lines.join('\n')}${b.note ? `\n${strip(b.note)}` : ''}`;
  }
  if (b.type === 'fig') return figText(b.fig);
  if (b.type === 'aside') return `【${b.title || '補充'}】${strip(b.html)}${b.limit ? `\n${strip(b.limit)}` : ''}`;
  if (b.type === 'conclude') return `【結果】${strip(b.html)}${b.proof ? `\n實測：${strip(b.proof)}` : ''}`;
  return '';
}

function sectionText(s) {
  const head = [`小節：${s.title}`];
  if (s.goal) head.push(`目標：${strip(s.goal)}`);
  if (s.problem) head.push(`問題：${strip(s.problem)}`);
  const body = s.blocks.map((b, i) => {
    const t = blockText(b);
    return t ? `〔${i + 1}〕\n${t}` : '';
  });
  return [...head, ...body].filter(Boolean).join('\n\n');
}

// 把教材編號〔k〕與可選的程式碼行號轉成畫面標示目標
function pointTarget(s, k, from, to) {
  if (!s || !Number.isInteger(k) || k < 1 || k > s.blocks.length) return null;
  const idx = k - 1, b = s.blocks[idx];
  if (!blockText(b)) return null;
  let nth = 0;
  for (let i = 0; i < idx; i++) if (s.blocks[i].type === b.type) nth++;
  const text = b.type === 'p' ? norm(strip(b.html)).slice(0, 40) : '';
  let lines = null;
  if (b.type === 'code' && Number.isInteger(from)) {
    const end = to == null ? from : to;
    if (Number.isInteger(end)) {
      const lo = Math.min(from, end), hi = Math.max(from, end);
      if (b.lines.some(l => !l.gap && l.n >= lo && l.n <= hi)) lines = [lo, hi];
    }
  }
  return { type: b.type, nth, text, lines };
}

// 題目的 evidence 在哪些區塊：依教材順序，最多 3 處。程式碼對得到單一行時只標那一行
function evidencePoints(s, evidence) {
  const texts = s.blocks.map(b => norm(blockText(b))), found = new Map();
  for (const e of (evidence || []).map(norm)) {
    const i = texts.findIndex(t => t.includes(e));
    if (i < 0) continue;
    const b = s.blocks[i];
    const hit = b.type === 'code' ? b.lines.filter(l => !l.gap && norm(l.t).includes(e)) : [];
    found.set(i, [...(found.get(i) || []), hit.length === 1 ? hit[0].n : null]);
  }
  return [...found].sort((a, b) => a[0] - b[0]).slice(0, 3).map(([i, lines]) => (
    lines.includes(null) ? { block: i + 1 } : { block: i + 1, from: Math.min(...lines), to: Math.max(...lines) }));
}

function conclusion(s) {
  const c = s.blocks.find(b => b.type === 'conclude');
  return c ? strip(c.html) : '';
}

function loadPage(rel, repo = REPO) {
  return extractData(fs.readFileSync(path.join(repo, rel), 'utf8'));
}

module.exports = { REPO, extractData, strip, norm, sectionText, pointTarget, evidencePoints, conclusion, loadPage };
