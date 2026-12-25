// 第 3 回：大小可變時，怎麼記帳
const { P, F, r, strip } = require('./common.js');
const SAMPLE = 'zephyr/samples/basic/sys_heap/src/main.c';

const H = ['h', 6, 1, '管理資料'];

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>k_mem_slab</code> 把記憶體切成同樣大小的格子，借和還都只改串列頭，但大小不能選。現在回到可以借任意大小的 <code>sys_heap</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('把一個普通陣列變成 heap', {
    goal: '知道 sys_heap 自己的資料放在哪裡。',
    problem: '使用者只給一塊位元組陣列和它的大小。「哪裡空著、哪裡借出去了」這些資料要存在某個地方，但 heap 不能再跟別人借記憶體。' })
  .p('Zephyr 的現成範例 <code>samples/basic/sys_heap</code>（<code>B2</code>）是最短的用法：')
  .code({
    file: SAMPLE, fn: 'int main(void)', from: 'sys_heap_init(&heap, heap_mem, HEAP_SIZE);', to: 'sys_heap_free(&heap, p);',
    skip: [28, 31, 34].map(n => ['print_sys_memory_stats(&heap);', 'print_sys_memory_stats(&heap);', n, n]),
    note: '<code>HEAP_SIZE</code> 是 256。<code>realloc</code> 是「把借到的這塊改成別的大小」。',
  })
  .p('<code>struct sys_heap</code> 本身幾乎是空的：真正有用的只有一個指向陣列內部的指標。整個 heap 的管理資料（<code>struct z_heap</code>）就<b>放在陣列的最前面</b>。每塊空間自己的大小和「有沒有借出去」不在這裡，而是寫在那塊空間的開頭（本回第 3 節）。', { cite: [F.heaph, 'SIZE_AND_USED: the total size (including header) of the chunk in'] })
  .code({
    file: F.sysh, fn: 'struct sys_heap {',
    focus: { h: { has: 'struct z_heap *heap;', refs: ['z-h'] } },
    note: '<code>init_mem</code>、<code>init_bytes</code> 只給靜態宣告暫存參數用（第 6 回）。',
  })
  .code({
    file: F.heaph, fn: 'struct z_heap {',
    focus: {
      e: { has: 'chunkid_t end_chunk;', refs: ['z-e'] },
      a: { has: 'uint32_t avail_buckets;', refs: ['z-a'] },
      s: { has: '#ifdef CONFIG_SYS_HEAP_RUNTIME_STATS', refs: ['z-s'] },
      b: { has: 'struct z_heap_bucket buckets[];', refs: ['z-b'] },
    },
  })
  .fig({
    type: 'struct', id: 'z', name: 'heap_mem 開頭的 struct z_heap（heap 大小 256 B）',
    fields: [
      { id: 'z-h', name: 'chunk0_hdr[2]', type: '8 B', val: '表頭', note: '讓管理資料本身看起來像一個 chunk' },
      { id: 'z-e', name: 'end_chunk', type: '4 B', val: '31', note: '陣列共 31 單位', cls: 'hot' },
      { id: 'z-a', name: 'avail_buckets', type: '4 B', val: '0x10', note: '第 4 回' },
      { id: 'z-s', name: 'free / allocated / max', type: '12 B', val: '196 / 0 / 0', note: '統計，開了 RUNTIME_STATS 才有' },
      { id: 'z-b', name: 'buckets[5]', type: '20 B', val: '…', note: '第 4 回' },
    ],
    caption: '共 48 B。buckets 的個數由 heap 大小決定，所以 <code>sizeof(struct z_heap)</code> 不含它：28 B，再加 5 個 bucket 的 20 B。',
  })
  .conclude('sys_heap 把管理用的 struct z_heap 放在使用者陣列的最前面，外面的 struct sys_heap 只留一個指標指過去。',
    { proof: 'GDB：<code>&heap_mem</code> 和 <code>lab_sys_heap.heap</code> 同為 <code>0x20000250</code>，<code>sizeof(struct z_heap)=28</code>（<code>verify/ch09-frag.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用 8 個位元組當一格', {
    goal: '知道 chunk 是什麼，以及初始化後陣列裡有哪三段。',
    problem: '如果用位元組記每段的位置和長度，要用比較大的整數，也會出現歪掉的位址。需要一個固定的小單位，並且讓整個陣列從頭到尾都分得清楚誰是誰。' })
  .p('<code>sys_heap</code> 把陣列切成 8 B 的<b>單位</b>（<code>CHUNK_UNIT</code>）。連續幾個單位組成一段，叫做 <b>chunk</b>。chunk 用它起點的單位編號當名字（<code>chunkid_t</code>），所以第 6 號 chunk 從陣列的第 48 個位元組開始。', { cite: [F.heaph, '#define CHUNK_UNIT 8U'] })
  .code({
    file: F.heapc, fn: 'void sys_heap_init(struct sys_heap *heap, void *mem, size_t bytes)', title: 'sys_heap_init（節錄）', from: 'int nb_buckets = bucket_idx(h, heap_sz) + 1;', to: 'free_list_add(h, chunk0_size);',
    skip: [['if (chunk0_size + min_chunk_size(h) > heap_sz) {', 'h->avail_buckets = 0;'], ['#ifdef CONFIG_SYS_HEAP_RUNTIME_STATS', '/* chunk containing our struct z_heap */'], ['if (SYS_HEAP_HARDENING_FULL) {', '}']],
    focus: {
      c0: { has: 'set_chunk_size(h, 0, chunk0_size);', refs: ['i-h'] },
      fr: { has: 'set_chunk_size(h, chunk0_size, heap_sz - chunk0_size);', refs: ['i-big'] },
      end: { has: 'set_chunk_size(h, heap_sz, 0);', refs: ['i-end'] },
      add: { has: 'free_list_add(h, chunk0_size);', refs: ['i-big'] },
    },
  })
  .p(`初始化做出三段：${r('i-h', '第 0 號')}裝管理資料，標成使用中；${r('i-big', '一塊大的空 chunk')}；陣列尾端一個大小為 0、標成使用中的${r('i-end', '結尾記號')}。頭尾兩個「使用中」的好處在第 5 回：合併時往左右看，永遠不會看到陣列外面。`)
  .fig({
    type: 'memory', id: 'i', title: '256 B 的 heap，初始化後',
    regions: [
      { id: 'i-h', label: 'chunk 0', sub: '6 單位 · 48 B', w: 6, cls: 'info' },
      { id: 'i-big', label: 'chunk 6（空）', sub: '25 單位 · 200 B', w: 25, cls: 'free' },
      { id: 'i-end', label: '結尾', sub: '4 B', w: 3, cls: 'info' },
      { id: 'i-x', label: '用不到', sub: '4 B', w: 3, cls: 'dim' },
    ],
    caption: '48 + 200 + 4 = 252 B。剩下 4 B 湊不成一個單位。空 chunk 扣掉 4 B 表頭，能給使用者 196 B。',
  })
  .aside('結尾記號只需要表頭，所以先扣掉 4 B 再把長度往下捨入到 8 的倍數：(256 − 4) 捨入成 248 B，也就是 31 單位。', { kind: 'deep', title: '進階（可跳過）：31 是怎麼來的' })
  .conclude('初始化後是三段：48 B 的管理 chunk、200 B 的空 chunk、結尾記號，使用者最多能拿 196 B。',
    { proof: '<code>B2</code> 序列埠 <code>allocated 0, free 196</code>；GDB <code>end_chunk=31</code>、<code>[c0 size=6 used=1] [c6 size=25 used=0]</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓每一段都能自我介紹', {
    goal: '只拿到一個使用者指標，就能知道這段多大、左鄰右舍在哪。',
    problem: '<code>sys_heap_free(p)</code> 只給指標，沒有給大小。合併時還要知道左右兩邊是誰。這些資訊必須能從 <code>p</code> 直接算出來。' })
  .p('每個 chunk 的開頭有<b>表頭</b>（header）。本章的 heap 小於 256 KB，表頭是兩個 16 位元的數字，共 4 B：左邊鄰居的大小，以及自己的大小和「使用中」旗標。空的 chunk 另外用緊接著的 4 B 存串列指標。', { cite: [F.heaph, 'SIZE_AND_USED: the total size (including header) of the chunk in'] })
  .code({
    file: F.heaph, fn: 'static inline bool chunk_used(struct z_heap *h, chunkid_t c)',
    focus: { u: { has: 'return chunk_field(h, c, SIZE_AND_USED) & 1U;', refs: ['k-size'] } },
  })
  .code({
    file: F.heaph, fn: 'static inline chunkid_t left_chunk(struct z_heap *h, chunkid_t c)', end: 'return c + chunk_size(h, c);',
    title: '找左右鄰居（節錄）',
    focus: {
      l: { has: 'return c - chunk_field(h, c, LEFT_SIZE);', refs: ['k-left'] },
      rr: { has: 'return c + chunk_size(h, c);', refs: ['k-size'] },
    },
  })
  .p(`大小和旗標擠在同一個數字裡：<b>最低位元</b>是使用中旗標，其餘位元是大小（所以寫入時左移一位）。${r('k-size', '往右')}是自己的編號加自己的大小；${r('k-left', '往左')}是減掉左鄰居的大小。兩個方向都只要一次加減。`)
  .fig({
    type: 'struct', id: 'k', title: '借出 A（40 B）之後，chunk 6 的前 8 B',
    structs: [
      { name: '使用中（A）', fields: [
        { id: 'k-left', name: 'LEFT_SIZE', type: '16 位元', val: '6', note: '左邊的 chunk 0 是 6 單位' },
        { id: 'k-size', name: 'SIZE_AND_USED', type: '16 位元', val: '0x000d', note: '大小 6、旗標 1（6×2+1）', cls: 'hot' },
        { id: 'k-data', name: '使用者資料', type: '44 B', val: '←pa', note: '指標指在表頭後面', cls: 'ok' },
      ] },
      { name: '空的 chunk', fields: [
        { id: 'k-l2', name: 'LEFT_SIZE', type: '16 位元', val: '左鄰大小' },
        { id: 'k-s2', name: 'SIZE_AND_USED', type: '16 位元', val: '大小×2+0' },
        { id: 'k-p', name: 'FREE_PREV', type: '16 位元', val: 'chunk 編號', note: '第 4 回' },
        { id: 'k-n', name: 'FREE_NEXT', type: '16 位元', val: 'chunk 編號', note: '第 4 回' },
      ] },
    ],
    caption: '串列指標佔的是空 chunk 裡沒人用的位置，借出去之後就變成使用者的資料。和上一回的 free list 是同一招。',
  })
  .p(`所以使用者拿到的指標是 chunk 起點再往後 4 B。範例的 <code>a</code> 在 <code>heap_mem + 52</code>，也就是 6 × 8 + 4。反過來，<code>sys_heap_free</code> 把指標減 4 再除以 8，就得到編號 6。`, { cite: [F.heapc, 'return (mem - chunk_header_bytes(h) - base) / CHUNK_UNIT;'] })
  .aside('使用者指標因此只保證 4 B 對齊，不保證 8 B。需要更大的對齊要用 <code>sys_heap_aligned_alloc</code>。大型 heap 的表頭欄位是 32 位元，表頭 8 B。', { kind: 'deep', title: '進階（可跳過）：對齊與大型 heap' })
  .conclude('每個 chunk 表頭記著左鄰大小、自己大小和使用中旗標，所以從一個指標可以用減法和加法找到它和左右鄰居。',
    { proof: 'GDB：<code>a</code> 的表頭 <code>left=6 size_and_used=0xd</code>，位移 <code>a − heap_mem = 52</code>（<code>verify/ch09-frag.gdb</code>）' })

  .verify('<p>執行 <code>verify/ch09-frag.gdb</code>，step 0 和 step 1 應該是：</p><ol><li><code>end=31 free=196</code>，<code>[c0 size=6 used=1 left=0] [c6 size=25 used=0 left=6]</code>。</li><li>借出 A 後：<code>[c6 size=6 used=1] [c12 size=19 used=0]</code>，原本的大塊被切開了。</li></ol>')
  .next('借的時候要找一塊夠大的空 chunk。最笨的方法是從頭走到尾，但那樣 chunk 越多就越慢。下一回看 sys_heap 怎麼分組。')
  .emit();
