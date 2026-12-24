// 第 4 回：不走訪整個 heap，也找得到
const { P, F, r } = require('./common.js');

const buckets = (id, vals, hot) => ({
  type: 'queue', id,
  slots: vals.map((v, i) => ({ id: `${id}-${i}`, idx: i, label: v, cls: v === '空' ? 'dim' : (hot === i ? 'hot' : 'data') })),
});

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>sys_heap</code> 把陣列切成一個個帶表頭的 chunk，從任何一個 chunk 都能找到左右鄰居。現在的問題是：要借空間時，怎麼找到夠大的空 chunk。')

  // ── 1 ────────────────────────────────────────────────
  .section('把空 chunk 依大小分組', {
    goal: '要找某個大小時，只看可能裝得下的那幾組。',
    problem: '空 chunk 有大有小，散在陣列各處。如果全部串成一條，找一塊夠大的可能要走完整條，花的時間跟碎片數量成正比。即時系統需要能說出「最慢要多久」。' })
  .p('<code>sys_heap</code> 準備好幾條串列，每條只收某個大小範圍的空 chunk。一條叫一個 <b>bucket</b>（桶子），範圍是 2 的次方：')
  .code({
    file: F.heaph, fn: 'static inline int bucket_idx(struct z_heap *h, chunksz_t sz)', end: 'return 31 - __builtin_clz(usable_sz);',
    focus: {
      u: { has: 'unsigned int usable_sz = sz - min_chunk_size(h) + 1;' },
      c: { has: 'return 31 - __builtin_clz(usable_sz);', refs: ['t-2'] },
    },
  })
  .p('<code>__builtin_clz</code> 是編譯器提供的功能：數一個 32 位元整數從最高位起有幾個 0。<code>31 − clz</code> 就是「最高那個 1 在第幾位」。本章的 heap 最小 chunk 是 1 單位，所以 <code>usable_sz</code> 就等於 <code>sz</code>。')
  .fig({
    type: 'table', id: 't', title: '256 B heap 的 5 個 bucket（單位 = 8 B）',
    cols: ['bucket', '收幾單位的 chunk', '例子'],
    rows: [
      { id: 't-0', cells: ['0', '1', '最後剩下的 8 B'] },
      { id: 't-1', cells: ['1', '2～3', ''] },
      { id: 't-2', cells: ['2', '4～7', '借 40 B 需要 6 單位'], cls: 'hot' },
      { id: 't-3', cells: ['3', '8～15', '借 60 B 需要 8 單位'] },
      { id: 't-4', cells: ['4', '16～31', '一開始的 25 單位大塊'] },
    ],
    caption: '整個 heap 只有 31 單位，所以 5 組就夠了。',
  })
  .p('每個 bucket 只存一個編號：這條串列的第一個 chunk。串列本身是雙向的環，指標就放在上一回看到的 <code>FREE_PREV</code>、<code>FREE_NEXT</code> 兩格。新的 chunk 插在 <code>next</code> 的前面，也就是環的尾端。', { cite: [F.heapc, '/* Insert before (!) the "next" pointer */'] })
  .conclude('空 chunk 依大小的 2 次方分到不同 bucket，每個 bucket 是一條由空 chunk 自己組成的環。',
    { proof: 'GDB：初始化後 <code>buckets=0,0,0,0,6</code>；還掉 A、C 後是 <code>30,0,6,0,0</code>，chunk 6 的 <code>next=18</code>（<code>verify/ch09-frag.gdb</code> step 0、4）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用一個整數記住哪組有貨', {
    goal: '不必逐一打開 bucket，就知道哪些非空。',
    problem: '大的 heap 有十幾個 bucket。要找「第一個有東西、而且夠大的組」，一組一組檢查雖然有上限，但每次都要讀記憶體。' })
  .p('<code>struct z_heap</code> 裡的 <code>avail_buckets</code> 是一個 <b>bitmask</b>：把整數的每個位元當成一個開關。第 <code>i</code> 位是 1，代表 bucket <code>i</code> 至少有一個 chunk。加入和移除串列時順手維護：')
  .code({
    file: F.heapc, fn: 'static void free_list_add_bidx(struct z_heap *h, chunkid_t c, int bidx)', title: 'free_list_add_bidx（串列原本是空的）',
    from: 'if (b->next == 0U) {', to: 'set_next_free_chunk(h, c, c);',
    focus: {
      s: { has: 'h->avail_buckets |= BIT(bidx);', refs: ['m-2'] },
      n: { has: 'b->next = c;' },
    },
  })
  .code({
    file: F.heapc, fn: 'static void free_list_remove_bidx(struct z_heap *h, chunkid_t c, int bidx)', title: 'free_list_remove_bidx（拿走最後一個）',
    from: 'if (next_free_chunk(h, c) == c) {', to: 'b->next = 0;',
    focus: { c: { has: 'h->avail_buckets &= ~BIT(bidx);' } },
  })
  .p('<code>BIT(i)</code> 是「只有第 i 位是 1 的整數」。<code>|=</code> 把那一位打開，<code>&amp;= ~</code> 把它關掉。')
  .fig({
    type: 'table', id: 'm', title: '範例中 avail_buckets 的值',
    cols: ['時刻', 'avail_buckets', '二進位（bit4…bit0）', '非空的 bucket'],
    rows: [
      { id: 'm-0', cells: ['初始化', '<code>0x10</code>', '<code>10000</code>', '4（大塊）'] },
      { id: 'm-1', cells: ['借了 A～D', '<code>0x01</code>', '<code>00001</code>', '0（剩 1 單位）'] },
      { id: 'm-2', cells: ['還掉 A、C', '<code>0x05</code>', '<code>00101</code>', '0、2'], cls: 'hot' },
      { id: 'm-3', cells: ['再還掉 B', '<code>0x11</code>', '<code>10001</code>', '0、4'] },
    ],
  })
  .conclude('avail_buckets 的第 i 位代表 bucket i 非空，加入第一個時打開，拿走最後一個時關掉。',
    { proof: 'GDB 四個時刻：<code>0x10</code>、<code>0x1</code>、<code>0x5</code>、<code>0x11</code>（step 0、2、4、6）' })

  // ── 3 ────────────────────────────────────────────────
  .section('在固定步數內回答有或沒有', {
    goal: '看懂 alloc_chunk 的兩段搜尋，以及為什麼借 60 B 失敗。',
    problem: '需要 <code>sz</code> 單位。同一組的 chunk 不一定夠大（6 和 4 都在 bucket 2）；更大的組一定夠大，但直接拿大塊來切會讓大塊越來越少。要怎麼兼顧又不走完整條串列？' })
  .code({
    file: F.heapc, fn: 'static chunkid_t alloc_chunk(struct z_heap *h, chunksz_t sz)', title: 'alloc_chunk（節錄）',
    from: 'int bi = bucket_idx(h, sz);', to: 'return 0;',
    skip: [['/* First try a bounded count', '*/'], ['/* Otherwise pick the smallest', '*/']],
    focus: {
      first: { has: 'int i = CONFIG_SYS_HEAP_ALLOC_LOOPS;', refs: ['w-1'] },
      rot: { has: 'b->next = next_free_chunk(h, c);', refs: ['w-1'] },
      mask: { has: 'uint32_t bmask = h->avail_buckets & ~BIT_MASK(bi + 1);', refs: ['w-2'] },
      ctz: { has: 'int minbucket = __builtin_ctz(bmask);', refs: ['w-3'] },
      fail: { has: 'return 0;', refs: ['w-4'] },
    },
  })
  .p(`第一段：在大小剛好的那組裡最多試 <code>CONFIG_SYS_HEAP_ALLOC_LOOPS</code> 次（本章是 3）。不合的就把 <code>next</code> 往後移一格，下次從別的開始。第二段：${r('w-2', '用 <code>~BIT_MASK(bi + 1)</code> 把第 bi 位和以下全部清掉')}，剩下的位元都是「保證夠大」的組；${r('w-3', '<code>__builtin_ctz</code> 數尾端的 0')}，得到其中最小的一組。`)
  .p('兩段都有固定上限：最多 3 次比較，加上一次位元運算。這就是「有限時間」的意思，跟碎片有多少無關。', { cite: [F.sysh, 'All operations'] })
  .fig({
    type: 'table', id: 'w', title: '範例：A、C 還掉後借 60 B（sz = 8，bi = 3，avail = 0x05）',
    cols: ['步驟', '計算', '結果'],
    rows: [
      { id: 'w-1', cells: ['看 bucket 3', '<code>b-&gt;next = 0</code>', '空的，跳過'] },
      { id: 'w-2', cells: ['清掉 bit0～bit3', '<code>0x05 &amp; ~0x0F</code>', '<code>0</code>'], cls: 'hot' },
      { id: 'w-3', cells: ['找最小的大組', '沒有位元可找', '不執行'], cls: 'dim' },
      { id: 'w-4', cells: ['回傳', '<code>return 0</code>', '<code>sys_heap_alloc</code> 回傳 NULL'], cls: 'bad' },
    ],
    caption: '中間沒有走訪任何 chunk。bucket 2 裡的兩個 6 單位空 chunk 連看都不用看。',
  })
  .p('對照第一次借 40 B：<code>avail = 0x10</code>、<code>sz = 6</code>、<code>bi = 2</code>。bucket 2 空著，清掉 bit0～bit2 後剩 <code>0x10</code>，<code>ctz</code> 得 4，拿走那個大塊。大塊比需要的大，剩下的部分下一回處理。')
  .aside('第一段只試幾個，有可能漏掉同一組裡其實夠大的 chunk，改拿更大的塊；如果沒有更大的組，即使那個夠大的 chunk 存在也會回報失敗。把 <code>CONFIG_SYS_HEAP_ALLOC_LOOPS</code> 調大可以減少這種情況，代價是最壞時間變長。', { kind: 'deep', title: '進階（可跳過）：只試 3 次的代價' })
  .conclude('alloc_chunk 先在剛好的 bucket 有限次試找，再用 bitmask 直接跳到最小的「保證夠大」組；都沒有就失敗。',
    { proof: 'GDB：停在 <code>alloc_chunk</code>，<code>sz=8 avail=0x5 b3.next=0</code>，回傳 <code>0</code>；第一次借 40 B 是 <code>sz=6 avail=0x10</code>（<code>verify/ch09-bucket.gdb</code>）' })

  .verify('<p><code>verify/ch09-bucket.gdb</code> 停在 <code>alloc_chunk</code> 三次：</p><ol><li>第一次借 40 B：<code>sz=6 avail=0x10</code>。</li><li>借 60 B 失敗那次：<code>sz=8 avail=0x5</code>，回傳 0。</li><li>還掉 B 之後再借：<code>sz=8 avail=0x11 b4.next=6</code>，回傳 6。</li></ol>')
  .next('第 3 次之所以成功，是因為還掉 B 時，三塊相鄰的空間併成了一塊 18 單位的 chunk。下一回看切開和合併怎麼改表頭。')
  .emit();
