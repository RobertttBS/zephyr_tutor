// 第 2 回：大小固定，就沒有碎片
const { P, F, r } = require('./common.js');

const blocks = (id, used, heads) => used.map((u, i) => ({ id: `${id}-b${i}`, label: `第 ${i + 1} 塊`, sub: `+${i * 32}`, w: 8, cls: u ? 'data' : 'free' }));
const st = (name, id, used, head, note) => ({ name, note, regions: blocks(id, used),
  ptrs: head == null ? [] : [{ id: `${id}-h`, label: 'free_list', at: `${id}-b${head}` }] });

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，heap 空著 92 B 卻借不出 60 B，因為借出的記憶體必須連續，配置器又不能搬動已借出的區塊。第一條路是限制大小。')

  // ── 1 ────────────────────────────────────────────────
  .section('先把一大塊切成同樣大小的格子', {
    goal: '準備 4 塊 32 B 的區塊，任何一塊空著都能滿足下一個要求。',
    problem: '如果每次要的大小都相同，任何一個空位都剛好放得下。我們需要：一塊 4 × 32 B 的記憶體，加上一個記錄「哪些格子空著」的方法。' })
  .p('Zephyr 把這種固定大小的區塊池叫做 <b>memory slab</b>。範例用一行巨集宣告：')
  .code({
    file: F.app, fn: 'K_MEM_SLAB_DEFINE(lab_slab, 32, 4, 4);', end: 'K_MEM_SLAB_DEFINE(lab_slab, 32, 4, 4);',
    note: '四個參數：名字、每塊大小、塊數、對齊（位址要是 4 的倍數）。',
  })
  .p('這個巨集宣告兩樣東西：一塊 128 B 的陣列當格子，和一個 <code>struct k_mem_slab</code> 當管理資料。', { cite: [F.kh, '_k_mem_slab_buf_##name[(slab_num_blocks) * WB_UP(slab_block_size)]', 6308] })
  .code({
    file: F.kh, fn: 'struct k_mem_slab {', end: 'struct k_obj_core  obj_core;', title: 'struct k_mem_slab（節錄）',
    focus: {
      w: { has: '_wait_q_t wait_q;', refs: ['s-w'] },
      b: { has: 'char *buffer;', refs: ['s-b'] },
      f: { has: 'char *free_list;', refs: ['s-f'] },
      i: { has: 'struct k_mem_slab_info info;', refs: ['s-i'] },
    },
  })
  .p(`${r('s-b', '<code>buffer</code>')} 指向格子陣列；${r('s-f', '<code>free_list</code>')} 是本回主角；${r('s-i', '<code>info</code>')} 記塊數、大小和借出幾塊；${r('s-w', '<code>wait_q</code>')} 是 Ch7 看過的等待隊伍，第 3 節用到。`)
  .fig({
    type: 'struct', id: 'sl', name: 'lab_slab（B13，開機後）',
    fields: [
      { id: 's-w', name: 'wait_q', type: '_wait_q_t', val: '空', note: '沒有人在等' },
      { id: 's-b', name: 'buffer', type: 'char *', val: '0x20001e10', note: '128 B 的格子' },
      { id: 's-f', name: 'free_list', type: 'char *', val: '0x20001e10', note: '指向第 1 塊', cls: 'hot' },
      { id: 's-i', name: 'info', type: '…', val: '4 塊、32 B、借出 0', note: '' },
    ],
    caption: '整個結構 28 B，不管池子裡有幾塊都一樣。',
  })
  .conclude('k_mem_slab 由一塊切成固定大小的陣列，加上一個 28 B 的管理結構組成。',
    { proof: 'GDB：<code>sizeof(struct k_mem_slab)=28</code>、<code>block_size=32</code>、<code>num_blocks=4</code>（<code>verify/ch09-slab.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用空格子自己串成一條隊伍', {
    goal: '不另外花記憶體，就能立刻找到一個空格子。',
    problem: '要知道哪些格子空著，可以另外放一個陣列記錄，但借的時候就得一格一格找。空著的格子反正沒有人用，能不能把資訊直接寫在格子裡？' })
  .p('開機時，<code>create_free_list</code> 把每一塊的<b>前 4 個位元組</b>寫成「下一個空格子的位址」。這種藏在空區塊裡的串列叫做 <b>free list</b>。')
  .code({
    file: F.slab, fn: 'static int create_free_list(struct k_mem_slab *slab)', title: 'create_free_list（節錄）', from: 'slab->free_list = NULL;', to: 'return 0;',
    focus: {
      n: { has: '*(char **)p = slab->free_list;', refs: ['f-b0'] },
      h: { has: 'slab->free_list = p;', refs: ['f-h'] },
    },
  })
  .p(`<code>*(char **)p = …</code> 的意思是「把 <code>p</code> 指的前 4 B 當成一個指標來寫」。迴圈從最後一塊往前做，每次把新的一塊插到隊伍最前面，所以做完之後 ${r('f-h', '<code>free_list</code>')} 指向第 1 塊。第二行的 <code>total_size</code> 名字像大小，但前面幾行已經把 <code>buffer</code> 加進去，它是陣列結尾的位址，所以 <code>p</code> 一開始指向最後一塊。`)
  .p('有了這條串列，借和還都只改串列頭：')
  .code({
    file: F.slab, fn: 'int k_mem_slab_alloc(struct k_mem_slab *slab, void **mem, k_timeout_t timeout)', title: 'k_mem_slab_alloc（節錄：拿得到的路）',
    from: 'if (slab->free_list != NULL) {', to: 'slab->info.num_used++;',
    focus: {
      t: { has: '*mem = slab->free_list;' },
      n: { has: 'slab->free_list = *(char **)(slab->free_list);' },
    },
  })
  .code({
    file: F.slab, fn: 'void k_mem_slab_free(struct k_mem_slab *slab, void *mem)', title: 'k_mem_slab_free（節錄：沒有人在等的路）',
    from: '*(char **) mem = slab->free_list;', to: 'slab->info.num_used--;',
    focus: {
      w: { has: '*(char **) mem = slab->free_list;' },
      h: { has: 'slab->free_list = (char *) mem;', state: 'f:還第4塊' },
    },
  })
  .p('兩個函式都沒有迴圈。不管池子有 4 塊還是 4000 塊，借一塊和還一塊都是同樣的幾個指令。')
  .fig({
    type: 'memory', id: 'f', title: 'lab_slab 的 128 B（偏移量從 buffer 起算）',
    states: [
      st('開機', 'f', [0, 0, 0, 0], 0, '全部空著。串列：+0 → +32 → +64 → +96 → NULL。'),
      st('借光', 'f', [1, 1, 1, 1], null, '借了四次，free_list 是 NULL。第五次回傳 -12（-ENOMEM）。'),
      st('還第2塊', 'f', [1, 0, 1, 1], 1, '還第 2 塊。串列：+32 → NULL。'),
      st('還第4塊', 'f', [1, 0, 1, 0], 3, '再還第 4 塊，插在最前面。串列：+96 → +32 → NULL。'),
      st('再借一次', 'f', [1, 0, 1, 1], 1, '再借一次，拿到 +96，也就是最後還的那一塊。'),
    ],
    caption: '按按鈕依序看：範例的五個時刻。每一塊沒有額外的表頭，32 B 全部給使用者。',
  })
  .conclude('空格子的前 4 B 串成 free list；借是取下第一個，還是插回最前面，兩者都不用走訪。',
    { proof: '序列埠 <code>fifth=-12</code>、<code>slab_reuse: got=0x20001e70</code>（+96）；GDB step 16 的串列是 <code>+96 +32</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('池子空了，還回來的直接交給等的人', {
    goal: '知道有人在等時，歸還的區塊不會先回到 free list。',
    problem: '四塊都借出去了，另一個執行緒又想要一塊，而且願意等。之後有人歸還時，如果只是插回串列，等的人怎麼知道？而且別人可能搶先拿走。' })
  .p('呼叫端給了等待時間（不是 <code>K_NO_WAIT</code>）時，<code>k_mem_slab_alloc</code> 走 Ch7 的老路：把目前執行緒排進 <code>wait_q</code> 睡覺。醒來後的指標放在 <code>_current-&gt;base.swap_data</code>。', { cite: [F.slab, '*mem = _current->base.swap_data;'] })
  .code({
    file: F.slab, fn: 'void k_mem_slab_free(struct k_mem_slab *slab, void *mem)', title: 'k_mem_slab_free（節錄：有人在等的路）', from: 'if (unlikely(slab->free_list == NULL) && IS_ENABLED(CONFIG_MULTITHREADING)) {', to: 'return;', toNear: 286,
    focus: {
      e: { has: 'if (unlikely(slab->free_list == NULL) && IS_ENABLED(CONFIG_MULTITHREADING)) {' },
      w: { has: 'if (z_sched_wake(&slab->wait_q, 0, mem)) {', refs: ['h-w'] },
      s: { has: 'z_reschedule(&slab->lock, key);' },
    },
  })
  .p(`${r('h-w', '<code>z_sched_wake</code>')} 在 Ch7 用過：叫醒排頭，寫好回傳值 0。這次第三個參數 <code>mem</code> 不是 <code>NULL</code>，就是把區塊的位址一起交給他。成功的話直接返回，<code>free_list</code> 和 <code>num_used</code> 都沒有改。`)
  .fig({
    type: 'flow', id: 'hand', title: '範例：main 歸還 blk[0]，slab_wait 正在等',
    nodes: [
      { id: 'h-free', label: 'main：free(blk[0])', sub: 'free_list = NULL', kind: 'code', col: 0, row: 0 },
      { id: 'h-w', label: 'z_sched_wake', sub: 'swap_data = 區塊', kind: 'ok', col: 1, row: 0 },
      { id: 'h-t', label: 'slab_wait 醒來', sub: 'm = blk[0]', kind: 'code', col: 1, row: 1 },
    ],
    edges: [ { from: 'h-free', to: 'h-w', kind: 'call' }, { from: 'h-w', to: 'h-t', kind: 'data', label: '0x20001e10' } ],
    caption: '區塊從一個人手上直接到另一個人手上，中間沒有「公開可拿」的時刻。',
  })
  .conclude('池子空而有人在等時，歸還的區塊直接交給排頭，借出數量維持 4。',
    { proof: '序列埠 <code>slab_wait: freed=0x20001e10 waiter_got=0x20001e10 used=4</code>' })

  .verify('<p><code>verify/ch09-slab.gdb</code> 在每一步之後走訪串列，摘要：</p><ol><li>開機：<code>+0 +32 +64 +96</code>。</li><li>借光：串列空，<code>used=4</code>。</li><li>還第 2、第 4 塊：<code>+96 +32</code>。</li><li>有人在等時歸還：串列仍空，<code>used=4</code>。</li></ol>')
  .next('固定大小很快，可是只要 8 B 也得佔一整格，要 33 B 就完全放不下。下一回回到大小可變的 heap，看它怎麼在一塊普通的陣列裡記帳。')
  .emit();
