// detail：sys_heap 的切開與合併。狀態由本頁的 JavaScript port 算出，8 個時間點和 verify/ch09-frag.expected（GDB 實測）比對。
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch9 細看：chunk 怎麼切開、怎麼合併',
  gist: '借的時候改表頭把一段切成兩段，還的時候改表頭把相鄰的空段併成一段，資料一次也沒搬。',
  variant: 'B13：qemu_cortex_m3 / 本 repo 的 apps/heap，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-heap-app/zephyr/.config 灰化（SMALL_ONLY、HARDENING_BASIC、ALLOC_LOOPS=3）',
  scale: '不是縮小版：256 B 的 heap、大小和順序都是 apps/heap 的 lab_fragment。',
  notes: [
    '狀態由本頁的 port 執行 alloc_chunk、split_chunks、merge_chunks、free_chunk、free_list_add／remove 算出。',
    '產生頁面時，每個時間點的所有 chunk 表頭、bucket 和 avail_buckets 都和 verify/ch09-frag.expected 比對，不一致就產生失敗。',
    '不涵蓋：大型 heap、aligned 配置、realloc、heap 以外的鎖。',
    '文字詳解見 codestory/09-heap/ 第 4、5 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});
const H = 'zephyr/lib/heap/heap.c';
T.fn('alloc', { file: H, name: 'sys_heap_alloc()', start: 444 })
 .fn('pick', { file: H, name: 'alloc_chunk()', start: 385 })
 .fn('split', { file: H, name: 'split_chunks()', start: 225 })
 .fn('merge', { file: H, name: 'merge_chunks()', start: 241 })
 .fn('fc', { file: H, name: 'free_chunk()', start: 249 })
 .fn('free', { file: H, name: 'sys_heap_free()', start: 296 })
 .fn('add', { file: H, name: 'free_list_add_bidx()', start: 143 })
 .fn('rem', { file: H, name: 'free_list_remove_bidx()', start: 103 });
T.anchors({
  'pick.first': ['pick', 416, 'if (chunk_size(h, c) >= sz) {'],
  'pick.mask': ['pick', 429, 'uint32_t bmask = h->avail_buckets & ~BIT_MASK(bi + 1);'],
  'pick.ctz': ['pick', 432, 'int minbucket = __builtin_ctz(bmask);'],
  'pick.none': ['pick', 441, 'return 0;'],
  'alloc.sz': ['alloc', 453, 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);'],
  'alloc.used': ['alloc', 466, 'set_chunk_used(h, c, true);'],
  'split.l': ['split', 232, 'set_chunk_size(h, lc, lsz);'],
  'split.r': ['split', 233, 'set_chunk_size(h, rc, rsz);'],
  'split.ll': ['split', 235, 'set_left_chunk_size(h, right_chunk(h, rc), rsz);'],
  'add.empty': ['add', 151, 'h->avail_buckets |= BIT(bidx);'],
  'add.ins': ['add', 170, 'set_next_free_chunk(h, first, c);'],
  'rem.last': ['rem', 112, 'h->avail_buckets &= ~BIT(bidx);'],
  'rem.more': ['rem', 126, 'set_next_free_chunk(h, first, second);'],
  'free.un': ['free', 355, 'set_chunk_used(h, c, false);'],
  'fc.rc': ['fc', 254, 'if (!chunk_used(h, rc)) {'],
  'fc.lc': ['fc', 263, 'if (!chunk_used(h, lc)) {'],
  'merge.sz': ['merge', 245, 'set_chunk_size(h, lc, newsz);'],
  'merge.left': ['merge', 246, 'set_left_chunk_size(h, right_chunk(h, rc), newsz);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰改了哪一格', layout: LAYOUT,
  legend: '值由本頁的 port 算出。實線外框 = 這一步寫入，虛線 = 讀取。' })
 .panel({ id: 'ds', type: 'ds', title: 'heap_mem 和 bucket', legend: '每一列是一個 chunk，高度是示意。黃 = 使用中，綠 = 空。' });

// ── port ──────────────────────────────────────────────
const END = 31, NB = 5;
const s = { ch: {}, b: [0, 0, 0, 0, 0], avail: 0 };
const C = (id) => s.ch[id];
s.ch[0] = { size: 6, used: 1, left: 0 };
s.ch[6] = { size: 25, used: 0, left: 6, prev: 0, next: 0 };
s.ch[31] = { size: 0, used: 1, left: 25 };
const bidx = (sz) => 31 - Math.clz32(sz);                       // min_chunk_size = 1
const right = (c) => c + C(c).size;
const left = (c) => c - C(c).left;
const sizeFor = (bytes) => Math.floor(bytes / 8) + Math.floor((bytes % 8 + 4 + 7) / 8);
const hex = (x) => '0x' + x.toString(16);

let hook = () => {};
function addList(c) {
  const i = bidx(C(c).size);
  if (!s.b[i]) { s.avail |= 1 << i; s.b[i] = c; C(c).prev = c; C(c).next = c; hook('add.empty', c, i); }
  else {
    const second = s.b[i], first = C(second).prev;
    C(c).prev = first; C(c).next = second; C(first).next = c; C(second).prev = c; hook('add.ins', c, i);
  }
}
function remList(c, i = bidx(C(c).size)) {
  if (C(c).next === c) { s.avail &= ~(1 << i); s.b[i] = 0; hook('rem.last', c, i); }
  else {
    const first = C(c).prev, second = C(c).next;
    s.b[i] = second; C(first).next = second; C(second).prev = first; hook('rem.more', c, i);
  }
}
function split(lc, rc) {
  const sz0 = C(lc).size, lsz = rc - lc, rsz = sz0 - lsz;
  C(lc).size = lsz; C(lc).used = 0; hook('split.l', lc, lsz);
  s.ch[rc] = { size: rsz, used: 0, left: lsz }; hook('split.r', rc, rsz);
  C(right(rc)).left = rsz; hook('split.ll', right(rc), rsz);
}
function merge(lc, rc) {
  const n = C(lc).size + C(rc).size, rr = right(rc);
  C(lc).size = n; C(lc).used = 0; delete s.ch[rc]; hook('merge.sz', lc, n);   // rc 的表頭併完就不算一個 chunk
  C(rr).left = n; hook('merge.left', rr, n);
}
function allocChunk(sz) {
  const bi = bidx(sz);
  if (s.b[bi]) {
    const first = s.b[bi]; let i = 3;
    do {
      const c = s.b[bi];
      if (C(c).size >= sz) { hook('pick.first', c, bi); remList(c, bi); return c; }
      s.b[bi] = C(c).next;
    } while (--i && s.b[bi] !== first);
  }
  const mask = (s.avail & ~((1 << (bi + 1)) - 1)) >>> 0;
  hook('pick.mask', mask, sz);
  if (mask) {
    const mb = 31 - Math.clz32(mask & -mask), c = s.b[mb];
    hook('pick.ctz', c, mb); remList(c, mb); return c;
  }
  hook('pick.none', 0, bi); return 0;
}
function alloc(bytes) {
  const sz = sizeFor(bytes); hook('alloc.sz', bytes, sz);
  const c = allocChunk(sz);
  if (!c) return 0;
  if (C(c).size > sz) { split(c, c + sz); addList(c + sz); }
  C(c).used = 1; delete C(c).prev; delete C(c).next; hook('alloc.used', c, sz);
  return c;
}
function freeChunk(c) {
  const rc = right(c);
  hook('fc.rc', rc, c);
  if (!C(rc).used) { remList(rc); merge(c, rc); }
  const lc = left(c);
  hook('fc.lc', lc, c);
  if (!C(lc).used) { remList(lc); merge(lc, c); c = lc; }
  addList(c);
}
function free(c) { C(c).used = 0; hook('free.un', c); freeChunk(c); }
// 初始化：和 sys_heap_init 一樣只呼叫一次 free_list_add
addList(6);

// ── 和 GDB 實測比對 ─────────────────────────────────────
const exp = fs.readFileSync(path.join(__dirname, '../../verify/ch09-frag.expected'), 'utf8').split('\n');
function check(step) {
  const line = exp.find((x) => x.startsWith(`ch9 step ${step}:`));
  assert(line, 'expected 缺 step ' + step);
  const ids = Object.keys(s.ch).map(Number).filter((c) => c < END).sort((a, b) => a - b);
  const chunks = ids.map((c) => { const x = C(c); return `[c${c} size=${x.size} used=${x.used} left=${x.left}${x.used ? '' : ` prev=${x.prev} next=${x.next}`}]`; }).join(' ');
  assert(line.includes(`avail=${hex(s.avail)}`), `step ${step} avail ${hex(s.avail)}：${line}`);
  assert(line.includes(`| ${chunks} |`), `step ${step} chunks：port ${chunks}\n${line}`);
  assert(line.endsWith(`buckets=${s.b.join(',')}`), `step ${step} buckets ${s.b}：${line}`);
}

// ── snapshot ──────────────────────────────────────────
const names = {};                           // chunk id -> 使用者的名字
let hdrOf = 6, appV = '', alV = '—', frV = '—';
const chain = (i) => { if (!s.b[i]) return '—'; const out = []; let c = s.b[i]; do { out.push('c' + c); c = C(c).next; } while (c !== s.b[i] && out.length < 6); return out.join(' ↔ '); };
function snap(hl = {}) {
  const x = C(hdrOf) || { size: 0, used: 0, left: 0 };
  const ids = Object.keys(s.ch).map(Number).sort((a, b) => a - b);
  const raw = {
    app: appV || '—', alloc: alV, free: frV,
    mem: '空：' + (ids.filter((c) => c < END && !C(c).used).map((c) => 'c' + c).join(' ') || '無'),
    'zh.av': hex(s.avail), 'zh.b0': chain(0), 'zh.b2': chain(2), 'zh.b3': chain(3), 'zh.b4': chain(4),
    'hdr.who': 'chunk ' + hdrOf, 'hdr.left': String(x.left), 'hdr.size': `${x.size}×2+${x.used}`,
    'hdr.prev': x.used || x.prev === undefined ? '（資料）' : String(x.prev), 'hdr.next': x.used || x.next === undefined ? '（資料）' : String(x.next),
  };
  const values = {};
  for (const [k, v] of Object.entries(raw)) values[k] = (hl.w || []).includes(k) ? [v, 'hw'] : (hl.r || []).includes(k) ? [v, 'hr'] : v;
  const rows = ids.map((c) => ({ id: 'c' + c, at: c * 8, size: c === END ? 4 : C(c).size * 8,   // 結尾記號只有 4 B 表頭
    label: c === END ? '結尾記號' : `chunk ${c}${c === 0 ? '（管理）' : names[c] && C(c).used ? '（' + names[c] + '）' : ''}`,
    val: c === END ? `left=${C(c).left}` : `${C(c).size} 單位 · ${C(c).used ? '使用中' : '空'}`,
    cls: c === END || c === 0 ? 'home' : C(c).used ? 'need' : 'good' }));
  if (hl.mark) for (const r of rows) if (hl.mark.includes(r.id)) r.cls += ' hw';
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items: [
      { id: 'heap', shape: 'memory', label: 'heap_mem（位移 = 單位 × 8）', rows },
      { id: 'bk', shape: 'array', label: 'buckets[]', cells: s.b.map((c, i) => [chain(i) === '—' ? '—' : chain(i), c ? 'good' : 'ff']), index: ['0', '1', '2', '3', '4'] },
    ] },
  };
}
function st(anchor, text, o) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl || {}) });
}

// ── 劇本 ──────────────────────────────────────────────
let who = '';                 // 目前的使用者名稱
let tag = '';                 // short 的後綴（同一行多次走到時區分）
const PH = {};
hook = (k, a, b) => {
  if (k === 'alloc.sz') { alV = `sz = ${b}`; appV = `alloc(${a})`; st(k, `要 ${a} B：加 4 B 表頭，湊成 <b>${b} 單位</b>。`, { short: `${tag}：換算`, simple: '先把要的大小換成幾格。', hl: { active: ['u-al'], focus: ['alloc'] } }); }
  else if (k === 'pick.mask') st(k, `${b} 單位屬於 bucket ${bidx(b)}（目前空的）。清掉 bit0～bit${bidx(b)}：<code>${hex(s.avail)}</code> 變成 <code>${hex(a)}</code>。`, {
    short: tag === '借 A' ? '借 A：找大塊' : `${tag}：查 bitmask`, simple: '看開關就知道哪一堆有夠大的。',
    deep: `<code>bi = ${bidx(b)}</code>；<code>~BIT_MASK(${bidx(b) + 1})</code> 保留比 bi 大的位元。剛好那組空著，所以跳過第一段搜尋。`,
    hl: { r: ['zh.av'], active: ['a-r'], focus: ['zh.av'] } });
  else if (k === 'pick.ctz') st(k, `最低的 1 在第 ${b} 位，拿 bucket ${b} 的第一個：chunk ${a}。`, { short: `${tag}：挑中 chunk`, simple: '在夠大的組裡挑最小的那組。', hl: { r: ['zh.b' + b], active: ['a-r'], focus: ['zh.b' + b] } });
  else if (k === 'pick.none') st(k, `清掉之後是 0，沒有保證夠大的組：回傳 0。沒有走訪任何 chunk。`, {
    short: '借 60 失敗', simple: '空的總量夠，但沒有一段夠大。',
    ask: '三個空 chunk 合計 92 B 可用，為什麼 60 B 失敗？', answer: `最大只有 6 單位（44 B）。<code>avail_buckets = ${hex(s.avail)}</code> 沒有 bit3 以上的位元。`,
    hl: { r: ['zh.av'], focus: ['zh.av'], active: ['a-r'] } });
  else if (k === 'rem.last') st(k, `chunk ${a} 是 bucket ${b} 唯一的成員：把第 ${b} 位關掉，<code>avail_buckets = ${hex(s.avail)}</code>。`, {
    short: `${tag}：拿掉 c${a}`, simple: '這一堆拿完了，開關關掉。', hl: { w: ['zh.av', 'zh.b' + b], active: [who === 'free' ? 'f-w' : 'a-w'], focus: ['zh'] } });
  else if (k === 'rem.more') st(k, `chunk ${a} 所在的 bucket ${b} 還有別人：讓前後兩個互指，繞過它。`, {
    short: `${tag}：繞過 c${a}`, simple: '把它從串列中抽出來，前後接起來。', hl: { w: ['zh.b' + b], active: [who === 'free' ? 'f-w' : 'a-w'], focus: ['zh.b' + b] } });
  else if (k === 'split.l') { hdrOf = a; st(k, `左段 chunk ${a} 的大小改成 ${b} 單位。`, { short: `${tag}：左段`, simple: '先把前半段的大小改小。', hl: { w: ['hdr.size'], mark: ['c' + a], active: ['a-h'], focus: ['hdr'] } }); }
  else if (k === 'split.r') { hdrOf = a; st(k, `在偏移 ${a * 8} B 寫出新表頭：chunk ${a}，大小 ${b}，左鄰 ${C(a).left} 單位。那裡原本只是空的資料。`, {
    short: `${tag}：右段`, simple: '在切口寫一張新標籤。', hl: { w: ['hdr.who', 'hdr.size', 'hdr.left'], mark: ['c' + a], active: ['a-h'], focus: ['hdr'] },
    ask: tag === '借 A' ? '切開需要把任何資料搬到別處嗎？' : undefined, answer: tag === '借 A' ? '不需要：只寫兩個表頭欄位，chunk 的位置沒有移動。' : undefined }); }
  else if (k === 'split.ll') { hdrOf = a; st(k, `右段右邊的鄰居（chunk ${a}）也要知道左邊變小了：<code>LEFT_SIZE = ${b}</code>。`, { short: `${tag}：通知右鄰`, simple: '告訴右邊的人，左邊換了大小。', hl: { w: ['hdr.left'], mark: ['c' + a], active: ['a-h'], focus: ['hdr.left'] } }); }
  else if (k === 'add.empty') { hdrOf = a; st(k, `chunk ${a}（${C(a).size} 單位）放進 bucket ${b}。原本空的，它自己指自己，第 ${b} 位打開：<code>${hex(s.avail)}</code>。`, {
    short: `${tag}：掛 c${a}`, simple: '放到對應大小的那一堆，開關打開。', hl: { w: ['zh.av', 'zh.b' + b, 'hdr.prev', 'hdr.next'], active: [who === 'free' ? 'f-w' : 'a-w'], focus: ['zh'] } }); }
  else if (k === 'add.ins') { hdrOf = a; st(k, `bucket ${b} 已經有成員，chunk ${a} 插在隊頭前面（環的尾端）。隊伍：${chain(b)}。`, {
    short: `${tag}：插入 c${a}`, simple: '接到隊伍尾端。', hl: { w: ['zh.b' + b, 'hdr.prev', 'hdr.next'], active: [who === 'free' ? 'f-w' : 'a-w'], focus: ['zh.b' + b] } }); }
  else if (k === 'alloc.used') { hdrOf = a; names[a] = tag === '再借 60' ? '60 B' : tag.slice(-1); alV = `回傳 +${a * 8 + 4}`; appV = `借到 +${a * 8 + 4}`;
    st(k, `chunk ${a} 打開使用中旗標，回傳 <code>heap_mem + ${a * 8 + 4}</code>。`, { short: `${tag}：交出`, simple: '貼上「使用中」，把位置交給使用者。', hl: { w: ['hdr.size', 'app'], mark: ['c' + a], active: ['a-h'], focus: ['hdr'] } }); }
  else if (k === 'free.un') { hdrOf = a; st(k, `歸還 chunk ${a}：指標減 4 再除以 8 得到編號 ${a}，先清掉使用中旗標。`, { short: `${tag}：清旗標`, simple: '撕掉「使用中」。', hl: { w: ['hdr.size'], mark: ['c' + a], active: ['f-h', 'u-fr'], focus: ['hdr'] } }); }
  else if (k === 'fc.rc') { hdrOf = a; st(k, `看右鄰 chunk ${a}：<code>used = ${C(a).used}</code>，${C(a).used ? '使用中，不併。' : '是空的，要併進來。'}`, {
    short: tag === '還 B' && !C(a).used ? '併右邊' : `${tag}：看右鄰`, simple: tag === '還 B' && !C(a).used ? '右邊是空的，黏起來。' : '先看右邊有沒有人用。', hl: { r: ['hdr.size'], mark: ['c' + a], focus: ['hdr'] } }); }
  else if (k === 'fc.lc') { hdrOf = a; st(k, `看左鄰 chunk ${a}（用 <code>LEFT_SIZE</code> 往回算）：<code>used = ${C(a).used}</code>，${C(a).used ? '使用中，不併。' : '是空的，併過去。'}`, {
    short: `${tag}：看左鄰`, simple: '再看左邊。', hl: { r: ['hdr.size'], mark: ['c' + a], focus: ['hdr'] } }); }
  else if (k === 'merge.sz') { hdrOf = a; st(k, `chunk ${a} 的大小變成兩者之和：<b>${b} 單位</b>。右邊那張舊表頭從此只是普通資料。`, {
    short: `${tag}：併成 ${b}`, simple: '前面那段的標籤改成兩段的總和。', hl: { w: ['hdr.size'], mark: ['c' + a], active: [who === 'free' ? 'f-h' : 'a-h'], focus: ['hdr'] } }); }
  else if (k === 'merge.left') { hdrOf = a; st(k, `併完的右邊鄰居 chunk ${a}：<code>LEFT_SIZE = ${b}</code>，這樣它往左仍找得到起點。`, {
    short: `${tag}：通知右鄰 ${b}`, simple: '右邊的人也要更新左鄰居的大小。', hl: { w: ['hdr.left'], mark: ['c' + a], active: ['f-h'], focus: ['hdr.left'] } }); }
};

const doAlloc = (name, bytes) => { who = 'alloc'; tag = '借 ' + name; frV = '—'; return alloc(bytes); };
const doFree = (name, c) => { who = 'free'; tag = '還 ' + name; alV = '—'; appV = `free(${name})`; frV = `c = ${c}`; free(c); };

T.phase('① 借 A（40 B）：切開');
const A = doAlloc('A', 40); check(1);
// B、C、D 不逐步展示，只執行
T.phase('② 借完 B、C、D');
const saved = hook; hook = () => {};
const B = alloc(40), Cc = alloc(40), D = alloc(40); names[B] = 'B'; names[Cc] = 'C'; names[D] = 'D'; hook = saved;
check(2);
appV = 'B, C, D = 借出'; alV = '—'; hdrOf = D;
st('alloc.used', `B、C、D 用同樣的步驟借出，各 6 單位。剩下 chunk 30 只有 1 單位，<code>avail_buckets = ${hex(s.avail)}</code>。`, {
  short: 'B、C、D 借出', simple: '同樣的動作做三次。', hl: { mark: ['c12', 'c18', 'c24'], active: ['u-al'], focus: ['mem'] } });

T.phase('③ 歸還 A、C：兩邊都是使用中');
doFree('A', A); check(3);
doFree('C', Cc); check(4);

T.phase('④ 借 60 B：失敗');
who = 'alloc'; tag = '借 60'; frV = '—'; const E0 = alloc(60); assert.equal(E0, 0); check(5);

T.phase('⑤ 歸還 B：併右、併左');
doFree('B', B); check(6);

T.phase('⑥ 再借 60 B：切開 18 單位');
who = 'alloc'; tag = '再借 60'; frV = '—'; const E = alloc(60); assert.equal(E, 6); check(7);

T.emit(__dirname + '/split-merge.html');
