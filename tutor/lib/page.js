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
      for (const p of [...(st.ptrs || []), ...(st.spans || [])]) out.push(strip(p.label));
      if (st.note) out.push(strip(st.note));
    }
  } else if (f.type === 'struct') {
    for (const s of f.structs || [f]) for (const x of s.fields) {
      if (x.gap == null) out.push([x.name, x.type, x.val, x.note].filter(v => v != null).map(strip).join(' '));
    }
  } else if (f.type === 'chain') {
    for (const it of f.items) out.push([it.fn, it.file, it.note].filter(Boolean).map(strip).join(' '));
  } else if (f.type === 'flow') {
    const name = Object.fromEntries(f.nodes.map(n => [n.id, n.label]));
    for (const n of f.nodes) out.push(strip(n.label) + (n.sub ? `（${strip(n.sub)}）` : ''));
    for (const e of f.edges || []) out.push(`${name[e.from]} → ${name[e.to]}${e.label ? `：${strip(e.label)}` : ''}`);
  } else if (f.type === 'queue') {
    out.push(f.slots.map((s, i) => `[${s.idx ?? i}] ${strip(s.label)}`).join('、'));
  }
  if (f.caption) out.push(strip(f.caption));
  return out.join('\n');
}

function blockText(b) {
  if (b.type === 'p') return strip(b.html);
  if (b.type === 'code') {
    const lines = b.lines.map(l => (l.gap ? `… 略過 ${l.gap} 行` : `${l.n}: ${l.t}${l.off ? '   // 這個組態不會編進去' : ''}`));
    return `【程式碼】${b.file}\n${lines.join('\n')}${b.note ? `\n${strip(b.note)}` : ''}`;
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
  return [...head, ...s.blocks.map(blockText)].filter(Boolean).join('\n\n');
}

function conclusion(s) {
  const c = s.blocks.find(b => b.type === 'conclude');
  return c ? strip(c.html) : '';
}

function loadPage(rel, repo = REPO) {
  return extractData(fs.readFileSync(path.join(repo, rel), 'utf8'));
}

module.exports = { REPO, extractData, strip, norm, sectionText, conclusion, loadPage };
