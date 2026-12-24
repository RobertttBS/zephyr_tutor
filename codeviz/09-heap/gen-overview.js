// overview：apps/heap 的 lab_fragment 中「借 40、還一塊、借 60」的路徑。所有步驟為 narr；數值是 GDB 實測（verify/ch09-frag、ch09-bucket）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch9 總覽：借一段、切開、歸還、合併',
  gist: '借的時候依大小分組找一段並切掉多的，還的時候和左右的空鄰居併起來。',
  lanes: ['使用者程式', 'sys_heap'],
  variant: 'B13：qemu_cortex_m3 / 本 repo 的 apps/heap，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-heap-app/zephyr/.config 灰化（SMALL_ONLY、HARDENING_BASIC）',
  scale: '不是玩具規模：方框上的值是在 QEMU 上用 GDB 讀到的真實值。',
  notes: [
    '數值來源：verify/ch09-frag.expected、verify/ch09-bucket.expected，可以用 verify/run.sh 重跑。',
    '途中沒有畫出 B、C、D 的借用和 A、C 的歸還，細看頁逐步做完。',
    '不涵蓋：sys_heap_aligned_alloc、realloc、k_heap 的鎖與等待（codestory/09-heap 第 6 回）。',
    '文字詳解見 codestory/09-heap/ 第 3～5 回。',
  ],
});
const H = 'zephyr/lib/heap/heap.c', HH = 'zephyr/lib/heap/heap.h';
T.fn('init', { file: H, name: 'sys_heap_init()', start: 830, end: 932 })
 .fn('alloc', { file: H, name: 'sys_heap_alloc()', start: 444 })
 .fn('pick', { file: H, name: 'alloc_chunk()', start: 385 })
 .fn('split', { file: H, name: 'split_chunks()', start: 225 })
 .fn('free', { file: H, name: 'sys_heap_free()', start: 296 })
 .fn('fc', { file: H, name: 'free_chunk()', start: 249 });
T.anchors({
  'init.add': ['init', 926, 'free_list_add(h, chunk0_size);'],
  'alloc.sz': ['alloc', 453, 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);'],
  'pick.mask': ['pick', 429, 'uint32_t bmask = h->avail_buckets & ~BIT_MASK(bi + 1);'],
  'alloc.split': ['alloc', 462, 'split_chunks(h, c, c + chunk_sz);'],
  'alloc.add': ['alloc', 463, 'free_list_add(h, c + chunk_sz);'],
  'alloc.used': ['alloc', 466, 'set_chunk_used(h, c, true);'],
  'free.id': ['free', 303, 'chunkid_t c = mem_to_chunkid(h, mem);'],
  'free.un': ['free', 355, 'set_chunk_used(h, c, false);'],
  'fc.r': ['fc', 257, 'merge_chunks(h, c, rc);'],
  'fc.l': ['fc', 266, 'merge_chunks(h, lc, c);'],
  'fc.add': ['fc', 281, 'free_list_add(h, c);'],
  'pick.none': ['pick', 441, 'return 0;'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰改了哪一格', layout: LAYOUT,
  legend: '函式返回後的值是 GDB 在 B13 上讀到的值；函式執行中途的值依原始碼推得。實線外框 = 這一步寫入，虛線 = 讀取。' });

const D = 'split-merge.html';
const v = { app: '', alloc: '—', free: '—', mem: 'c0 管理 | c6 空 25', 'zh.av': '0x10', 'zh.b0': '—', 'zh.b2': '—', 'zh.b3': '—', 'zh.b4': 'c6',
  'hdr.who': 'chunk 6', 'hdr.left': '6', 'hdr.size': '25, 空', 'hdr.prev': '6', 'hdr.next': '6' };
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) && !['app', 'alloc', 'free'].includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane === undefined ? 1 : o.lane, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 初始化');
st('init.add', '<code>sys_heap_init</code> 做出管理 chunk 和一塊 25 單位的空 chunk，再把空 chunk 掛進 bucket 4。此時 <code>avail_buckets = 0x10</code>。', {
  short: '初始化完成', simple: '一開始只有一大塊空位。',
  set: { mem: 'c0 管理 | c6 空 25' }, focus: ['zh', 'mem'], active: ['a-w'],
});

T.phase('② 借 40 B');
st('alloc.sz', '使用者要 40 B。加上 4 B 表頭再往上湊成單位，是 <b>6 單位</b>（48 B）。', {
  short: '換算成單位', simple: '先把要的大小換成幾格。', set: { app: 'alloc(40)', alloc: 'sz = 6' }, focus: ['alloc'], active: ['u-al'],
});
st('pick.mask', '<code>alloc_chunk</code>：6 單位屬於 bucket 2，那裡是空的；清掉 bit0～bit2 之後剩 <code>0x10</code>，選 bucket 4 的 chunk 6。', {
  short: '找到大塊', simple: '看開關就知道哪一堆有夠大的。', r: ['zh.av', 'zh.b4'], focus: ['zh'], active: ['a-r'],
  drill: { page: D, short: '借 A：找大塊', label: '切開與合併，逐行看' },
});
st('alloc.split', 'chunk 6 有 25 單位，比需要的大：<code>split_chunks</code> 切成 6 和 19 兩段，只改表頭。這時 <code>alloc_chunk</code> 已經把 chunk 6 從 bucket 4 拿下來，<code>avail_buckets</code> 暫時是 0。', {
  short: '切成兩段', simple: '多的部分切下來，資料不用搬。',
  set: { alloc: '切 6 | 19', 'hdr.who': 'chunk 12', 'hdr.left': '6', 'hdr.size': '19, 空', 'hdr.prev': '（未掛）', 'hdr.next': '（未掛）', 'zh.av': '0x0', 'zh.b4': '—', mem: 'c0 | c6 (6) | c12 空 19' }, focus: ['hdr', 'mem'], active: ['a-h'],
  ask: '切開時，chunk 6 原本的 25 單位資料需要搬到別處嗎？', answer: '不需要，只寫大小欄位。位置完全沒變。',
});
st('alloc.add', '切下來的 chunk 12（19 單位）掛回 bucket 4，<code>avail_buckets</code> 回到 <code>0x10</code>。', {
  short: '剩下的掛回', simple: '多出來的放回空位堆。',
  set: { 'zh.av': '0x10', 'zh.b4': 'c12', 'hdr.prev': '12', 'hdr.next': '12' }, focus: ['zh.b4'], active: ['a-w'],
});
st('alloc.used', '標成使用中後回傳 <code>chunk 6 + 4</code>，即 <code>heap_mem + 52</code>。', {
  short: '交出指標', simple: '把位置告訴使用者。',
  set: { alloc: '回傳 +52', app: 'A = +52', 'hdr.who': 'chunk 6', 'hdr.left': '6', 'hdr.size': '6, 使用中', 'hdr.prev': '（資料）', 'hdr.next': '（資料）' }, focus: ['app', 'hdr'], active: ['a-h'],
});

T.phase('③ 借到快滿，歸還 A、C');
st('free.id', '之後又借了 B、C、D，再歸還 A。<code>sys_heap_free</code> 只收指標，減掉 4 B 再除以 8，算出是 chunk 6。', {
  short: '由指標找 chunk', simple: '從位置反推是哪一段。', lane: 1,
  set: { app: 'free(A)', alloc: '—', free: 'c = 6', 'zh.av': '0x1', 'zh.b0': 'c30', 'zh.b4': '—', mem: 'c0|A|B|C|D|空1' }, focus: ['free'], active: ['u-fr'],
});
st('free.un', '清掉使用中旗標。左右鄰居都在使用中，不能合併，掛進 bucket 2。歸還 C 也一樣。現在空的是 A、C、最後的 1 單位。', {
  short: 'A、C 變空', simple: '兩個空位，中間都被別人隔開。',
  set: { free: '旗標 0', 'hdr.who': 'chunk 6', 'hdr.size': '6, 空', 'hdr.prev': '18', 'hdr.next': '18', 'zh.av': '0x5', 'zh.b2': 'c6 ↔ c18', mem: 'c0|空6|B|空6|D|空1' }, focus: ['zh.b2', 'mem'], active: ['f-h', 'f-w'],
});

T.phase('④ 借 60 B：失敗');
st('pick.none', '60 B 需要 8 單位（bucket 3）。bucket 3 空著，bitmask 清掉 bit0～bit3 後是 0：回傳 0，沒有走訪任何 chunk。', {
  short: '借 60 失敗', simple: '空的總量夠，但沒有一段夠大。',
  set: { app: 'alloc(60)', alloc: 'NULL' }, r: ['zh.av', 'zh.b3'], focus: ['zh.av'], active: ['a-r'],
  ask: '空著的可用空間有 92 B，為什麼 60 B 失敗？', answer: '最大的空 chunk 是 6 單位（44 B）。bitmask <code>0x05</code> 只有 bit0 和 bit2，沒有 bit3 以上的位元。',
});

T.phase('⑤ 歸還 B：兩邊合併');
st('fc.r', '歸還 B（chunk 12）。右邊的 chunk 18 是空的：先把它從 bucket 2 拿掉，併進 B，變 12 單位。', {
  short: '併右邊', simple: '右邊是空的，黏起來。',
  set: { app: 'free(B)', alloc: '—', free: '併右', 'hdr.who': 'chunk 12', 'hdr.size': '12', 'hdr.prev': '（未掛）', 'hdr.next': '（未掛）', 'zh.b2': 'c6', mem: 'c0|空6|12|D|空1' }, focus: ['hdr'], active: ['f-h', 'f-w'],
  drill: { page: D, short: '併右邊', label: '切開與合併，逐行看' },
});
st('fc.l', '左邊的 chunk 6 也是空的：拿掉它，併成 18 單位的 chunk 6。bucket 2 這時空了，<code>avail_buckets</code> 由 <code>0x5</code> 變成 <code>0x1</code>。', {
  short: '併左邊', simple: '左邊也是空的，再黏起來。',
  set: { free: '併左', 'hdr.who': 'chunk 6', 'hdr.left': '6', 'hdr.size': '18, 空', 'zh.av': '0x1', 'zh.b2': '—', mem: 'c0|空18|D|空1' }, focus: ['mem'], active: ['f-h', 'f-w'],
});
st('fc.add', '最後只掛一次：18 單位屬於 bucket 4。<code>avail_buckets = 0x11</code>。', {
  short: '掛回一次', simple: '併好之後才放回架上。',
  set: { free: '完成', 'hdr.prev': '6', 'hdr.next': '6', 'zh.av': '0x11', 'zh.b4': 'c6' }, focus: ['zh.b4'], active: ['f-w'],
});

T.phase('⑥ 再借 60 B：成功');
st('alloc.used', '這次 bitmask 清掉低 4 位後剩 <code>0x10</code>，拿 chunk 6（18 單位），切成 8（交出去）和 10（掛回 bucket 3），最後把 chunk 6 標成使用中。', {
  short: '借 60 成功', simple: '合併之後就借得到了。',
  set: { app: 'alloc(60)', alloc: '回傳 +52', 'hdr.prev': '（資料）', 'hdr.next': '（資料）', 'hdr.who': 'chunk 6', 'hdr.size': '8, 使用中', 'zh.av': '0x9', 'zh.b4': '—', 'zh.b3': 'c14', mem: 'c0|8|空10|D|空1' }, focus: ['zh.b3', 'mem'], active: ['a-h', 'a-w'],
  ask: '18 單位的 chunk 借出 8 單位後，剩下的 10 單位放在哪個 bucket？', answer: 'bucket 3（8～15 單位）。所以 <code>avail_buckets</code> 由 <code>0x11</code> 變成 <code>0x9</code>。',
});
T.emit(__dirname + '/overview.html');
