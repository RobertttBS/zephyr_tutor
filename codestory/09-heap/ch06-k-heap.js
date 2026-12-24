// 第 6 回：要不到就睡覺（大完結）
const { P, F, r } = require('./common.js');

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，<code>sys_heap</code> 借的時候切開、還的時候合併，搜尋步數有上限。但它沒有鎖，要不到也只回傳 <code>NULL</code>。核心給執行緒用的是外面那一層：<code>k_heap</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('開機前就把靜態 heap 準備好', {
    goal: '知道 K_HEAP_DEFINE 宣告了什麼，誰在什麼時候初始化。',
    problem: '宣告一個全域的 heap 時，C 只能填入常數，沒辦法跑 <code>sys_heap_init</code>。可是 <code>main</code> 一開始就要能借。' })
  .p('<code>k_heap</code> 是三樣東西包在一起：一個 <code>sys_heap</code>、一條等待隊伍、一把 spinlock。')
  .code({
    file: F.kh, fn: 'struct k_heap {',
    skip: [['/**', '*/'], ['/**', '*/', 6590, 6592]],
    focus: {
      h: { has: 'struct sys_heap heap;', refs: ['kh-h'] },
      w: { has: '_wait_q_t wait_q;', refs: ['kh-w'] },
      l: { has: 'struct k_spinlock lock;', refs: ['kh-l'] },
    },
  })
  .code({
    file: F.kh, fn: '#define Z_HEAP_DEFINE_IN_SECT(name, bytes, in_section)', end: '.init_bytes = MAX(bytes, Z_HEAP_MIN_SIZE),',
    title: 'K_HEAP_DEFINE 展開（節錄）',
    focus: {
      b: { has: 'kheap_##name[MAX(bytes, Z_HEAP_MIN_SIZE)];', refs: ['kh-h'] },
      s: { has: 'STRUCT_SECTION_ITERABLE(k_heap, name) = {' },
    },
  })
  .p('<code>##</code> 是巨集裡把字黏起來的符號，所以 <code>lab_kheap</code> 的陣列叫 <code>kheap_lab_kheap</code>。巨集只把陣列位址和大小記在 <code>init_mem</code>、<code>init_bytes</code>。<code>STRUCT_SECTION_ITERABLE</code> 讓所有 <code>k_heap</code> 排在記憶體的同一區，開機時可以一個一個走訪：')
  .code({
    file: F.kheap, fn: 'static int statics_init(void)',
    focus: { i: { has: 'k_heap_init(heap, heap->heap.init_mem, heap->heap.init_bytes);', refs: ['kh-h'] } },
  })
  .p('<code>SYS_INIT_NAMED</code> 把 <code>statics_init</code> 登記在 <code>PRE_KERNEL_1</code> 階段，也就是任何執行緒開始之前。', { cite: [F.kheap, 'SYS_INIT_NAMED(statics_init_pre, statics_init, PRE_KERNEL_1'] })
  .fig({
    type: 'struct', id: 'kh', name: 'lab_kheap（K_HEAP_DEFINE(lab_kheap, 256)）',
    fields: [
      { id: 'kh-h', name: 'heap', type: 'struct sys_heap', val: '指向 kheap_lab_kheap', note: '開機前是 NULL，只記大小 256', cls: 'hot' },
      { id: 'kh-w', name: 'wait_q', type: '_wait_q_t', val: '空', note: '等記憶體的執行緒' },
      { id: 'kh-l', name: 'lock', type: 'struct k_spinlock', val: '大小 0', note: '單核時上鎖就是關中斷（Ch7）' },
    ],
  })
  .p('宣告 256 B，不代表能借 256 B：管理資料也在裡面，這個大小最多借 196 B。')
  .conclude('K_HEAP_DEFINE 只記下陣列和大小，statics_init 在 PRE_KERNEL_1 階段才呼叫 sys_heap_init。',
    { proof: 'GDB：停在 <code>statics_init</code> 時 <code>heap=(nil) init_bytes=256</code>，返回後指向陣列開頭、<code>end=31</code>（<code>verify/ch09-kheap.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('在鎖裡面試，不成就睡', {
    goal: '看懂 k_heap_alloc 的迴圈。',
    problem: '<code>sys_heap</code> 規定同一時間只能有一個人操作它。另外，有些呼叫者寧可等別人歸還，也不要拿到 <code>NULL</code>。' })
  .p('<code>sys_heap</code> 的文件寫明它內部不做同步，鎖要由使用者提供。', { cite: [F.sysh, 'The sys_heap implementation is not internally synchronized.', 142] })
  .code({
    file: F.kheap, fn: 'static void *z_heap_alloc_helper(', title: 'z_heap_alloc_helper（節錄）',
    from: 'k_timepoint_t end = sys_timepoint_calc(timeout);', to: 'return ret;',
    skip: [['__ASSERT(!arch_is_in_isr()', '__ASSERT(!arch_is_in_isr()'], ['if (!blocked_alloc) {', 'Trace attempt to avoid empty trace segments', 100], ['*/', '}', 103]],
    focus: {
      lk: { has: 'k_spinlock_key_t key = k_spin_lock(&heap->lock);', refs: ['lp-1'] },
      tr: { has: 'ret = sys_heap_allocator(&heap->heap, align, bytes);', refs: ['lp-1'] },
      to: { has: 'if (K_TIMEOUT_EQ(timeout, K_NO_WAIT)) {', refs: ['lp-3'] },
      pd: { has: '(void) z_pend_curr(&heap->lock, key, &heap->wait_q, timeout);', refs: ['lp-2'] },
      re: { has: 'key = k_spin_lock(&heap->lock);', near: 108, refs: ['lp-1'] },
    },
  })
  .p('<code>k_heap_alloc</code> 只是呼叫它。流程是：先用 <code>end</code> 記下最晚等到什麼時候，上鎖，試一次；失敗且還有時間，就用 Ch7 的 <code>z_pend_curr</code> 睡覺（同時放開鎖）；醒來重新上鎖，<b>再試一次</b>。醒來不代表一定借得到，所以它是 <code>while</code> 而不是 <code>if</code>。')
  .fig({
    type: 'flow', id: 'lp', title: 'k_heap_alloc 的迴圈',
    nodes: [
      { id: 'lp-1', label: '上鎖，sys_heap 試一次', sub: '成功就解鎖返回', kind: 'code', col: 0, row: 0 },
      { id: 'lp-3', label: '時間到了？', sub: '回傳 NULL', kind: 'bad', col: 1, row: 0 },
      { id: 'lp-2', label: 'z_pend_curr', sub: '排進 wait_q 睡覺', kind: 'code', col: 1, row: 1 },
    ],
    edges: [
      { from: 'lp-1', to: 'lp-3', kind: 'call', label: '失敗' },
      { from: 'lp-3', to: 'lp-2', kind: 'call', label: '還沒' },
      { from: 'lp-2', to: 'lp-1', kind: 'back', label: '醒來重試', route: 'hv' },
    ],
  })
  .p('單核時這把鎖就是關中斷。因為 <code>sys_heap</code> 的搜尋步數有上限，關中斷的時間才不會隨著碎片變多而拉長。')
  .conclude('k_heap_alloc 在鎖裡呼叫 sys_heap，失敗就睡在 wait_q，醒來再試，直到成功或逾時。',
    { proof: '序列埠 <code>kheap_timeout: held=0x20000d44 second=0</code>：已借 150 B，再借 150 B 等 20 ms 後回傳 NULL' })

  // ── 3 ────────────────────────────────────────────────
  .section('歸還時把所有人叫起來重試', {
    goal: '知道 k_heap 的叫醒方式和 k_mem_slab 為什麼不同。',
    problem: '兩個執行緒 <code>heap_a</code>、<code>heap_b</code> 都在等 150 B。slab 的做法是把區塊直接交給排頭。heap 上的要求大小各不相同，歸還的這一塊可能不夠排頭用、卻夠後面的人用。' })
  .code({
    file: F.kheap, fn: 'void k_heap_free(struct k_heap *heap, void *mem)',
    focus: {
      f: { has: 'sys_heap_free(&heap->heap, mem);', refs: ['kw-free'] },
      u: { has: 'if (IS_ENABLED(CONFIG_MULTITHREADING) && (z_unpend_all(&heap->wait_q) != 0)) {', refs: ['kw-a', 'kw-b'] },
      s: { has: 'z_reschedule(&heap->lock, key);' },
    },
  })
  .code({
    file: F.sched, fn: 'int z_unpend_all(_wait_q_t *wait_q)', title: 'z_unpend_all（節錄）',
    skip: [['/* Abort the timeout and ready', '*/']],
    focus: {
      l: { has: 'thread = z_waitq_head_locked(wait_q)) {' },
      rd: { has: 'ready_thread(thread);' },
    },
  })
  .p('它不帶任何資料給被叫醒的人，也不判斷誰放得下：<b>全部移回 ready queue</b>，讓排程器依優先級讓他們一個一個重試。')
  .fig({
    type: 'table', id: 'kw', title: '範例：main 歸還 150 B（a 優先級 -2，b 優先級 -1，兩個都比 main 優先）',
    cols: ['順序', '誰', '做什麼', 'free（B）'],
    rows: [
      { id: 'kw-free', cells: ['1', 'main', '<code>sys_heap_free</code>，接著 <code>z_unpend_all</code>', '196'] },
      { id: 'kw-a', cells: ['2', '<code>heap_a</code>', '重試成功，拿到原本那個位址', '36'], cls: 'ok' },
      { id: 'kw-b', cells: ['3', '<code>heap_b</code>', '重試失敗，再睡一次', '36'], cls: 'bad' },
      { id: 'kw-c', cells: ['4', 'main', '歸還 a 拿到的那塊，b 再醒一次並成功', '…'] },
    ],
  })
  .fig({
    type: 'table', id: 'cmp', title: '兩種配置器',
    cols: ['', '<code>k_mem_slab</code>', '<code>k_heap</code>'],
    rows: [
      { cells: ['大小', '固定', '任意'] },
      { cells: ['碎片', '不會有放不下的洞', '可能'] },
      { cells: ['表頭', '無', '每塊 4 B'] },
      { cells: ['歸還時叫醒', '排頭一個，直接交給他', '全部，各自重試'] },
    ],
  })
  .aside('<code>k_heap_realloc</code> 把區塊縮小或搬走時，也會用同樣的方式叫醒等待者。系統另外提供 <code>k_malloc</code>／<code>k_free</code>，內部是一個叫 <code>_system_heap</code> 的 <code>k_heap</code>；本章的設定 <code>CONFIG_HEAP_MEM_POOL_SIZE=0</code>，沒有建立它。', { kind: 'deep', title: '進階（可跳過）：realloc 和 k_malloc' })
  .conclude('k_heap_free 叫醒 wait_q 裡的全部執行緒重試；放得下的拿走，放不下的回去睡。',
    { proof: 'GDB：歸還後 <code>free=196</code>，接著停在 <code>z_pend_curr</code> 時執行緒是 b、<code>got_a</code> 已設定、<code>free=36</code>；序列埠 <code>kheap_wake: a=0x20000d44 b=0</code>、<code>kheap_next: b=0x20000d44</code>' })

  .verify('<p>整章的路徑，用 <code>apps/heap</code> 的輸出從頭對一次：</p><ol><li>碎片：<code>alloc60=0</code>，合併後成功。</li><li>slab：<code>fifth=-12</code>，歸還的區塊直接交給等待者。</li><li>k_heap：逾時回傳 0；歸還後一個成功、一個繼續等，下一次歸還才輪到他。</li></ol>')
  .emit();
