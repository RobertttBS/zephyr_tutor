// 第 3 回：選一種 ready queue 的資料結構
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const PQ = 'zephyr/kernel/include/priority_q.h';
const PQC = 'zephyr/kernel/priority_queues.c';
const KS = 'zephyr/include/zephyr/kernel_structs.h';
const KC = 'zephyr/kernel/Kconfig';
const DEF = 'zephyr/boards/qemu/cortex_m3/qemu_cortex_m3_defconfig';
const RB = 'zephyr/include/zephyr/sys/rb.h';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，每次有執行緒進 ready queue，<code>update_cache</code> 就用 <code>next_up</code> 挑出最好的人，再由 <code>should_preempt</code> 決定 <code>ready_q.cache</code> 寫誰。' +
          '<code>next_up</code> 的第一行是 <code>runq_best()</code>，當時把它當黑盒子。這一回打開它：ready queue 到底是什麼資料結構？')

  // ── 1 ────────────────────────────────────────────────
  .section('先定下 ready queue 要提供的操作', {
    goal: '排程器只透過一組固定名字的操作使用 ready queue，換資料結構時排程器的程式不用改。',
    problem: 'ready queue 至少要能做四件事：放進一個執行緒、拿掉一個執行緒、找出最好的、讓目前的執行緒排到同優先級的最後面（第 6 回的時間片會用到）。' +
      '不同的資料結構做這四件事的代價不同。如果 <code>sched.c</code> 直接呼叫某一種的函式，換結構就得改排程器。' })
  .p('Zephyr 的做法是用巨集取一組統一的名字 <code>_priq_run_*</code>，在 <code>priority_q.h</code> 依照 Kconfig 接到三組實作之一。<code>B7</code> 編進的是 MULTIQ 那一組：')
  .code({
    file: PQ, fn: '#elif defined(CONFIG_SCHED_MULTIQ)', title: 'priority_q.h 的 MULTIQ 分支（節錄）', end: '#endif',
    focus: {
      add:  { has: 'z_priq_mq_add', refs: ['i-add'] },
      rem:  { has: 'z_priq_mq_remove', refs: ['i-rem'] },
      yld:  { has: 'z_priq_mq_yield', refs: ['i-yld'] },
      best: { has: 'z_priq_mq_best', near: 46, refs: ['i-best'] },
    },
    note: '前面還有 <code>CONFIG_SCHED_SIMPLE</code> 和 <code>CONFIG_SCHED_SCALABLE</code> 兩段，形狀完全一樣，只是接到 <code>z_priq_simple_*</code> 和 <code>z_priq_rb_*</code>。',
  })
  .p(`第 2 回看過的 <code>runq_best()</code> 就是呼叫 ${r('i-best', '<code>_priq_run_best</code>')}；放進、拿掉與同級讓位也一樣，分別經過 <code>runq_add</code> → ${r('i-add', '<code>_priq_run_add</code>')}、<code>runq_remove</code> → ${r('i-rem', '<code>_priq_run_remove</code>')}、<code>runq_yield</code> → ${r('i-yld', '<code>_priq_run_yield</code>')}。`,
     { cite: ['zephyr/kernel/include/run_q.h', 'return _priq_run_best(curr_cpu_runq());'] })
  .fig({
    type: 'table', id: 'ops', title: '四個操作與三組實作',
    cols: ['操作', 'SIMPLE', 'SCALABLE', 'MULTIQ（B7）'],
    rows: [
      { id: 'i-add', cells: ['<code>_priq_run_add</code>', '<code>z_priq_simple_add</code>', '<code>z_priq_rb_add</code>', '<code>z_priq_mq_add</code>'] },
      { id: 'i-rem', cells: ['<code>_priq_run_remove</code>', '<code>z_priq_simple_remove</code>', '<code>z_priq_rb_remove</code>', '<code>z_priq_mq_remove</code>'] },
      { id: 'i-yld', cells: ['<code>_priq_run_yield</code>', '<code>z_priq_simple_yield</code>', '<code>z_priq_rb_yield</code>', '<code>z_priq_mq_yield</code>'] },
      { id: 'i-best', cells: ['<code>_priq_run_best</code>', '<code>z_priq_simple_best</code>', '<code>z_priq_rb_best</code>', '<code>z_priq_mq_best</code>'], cls: 'hot' },
    ],
    caption: '另外還有 <code>_priq_run_init</code>，開機時呼叫一次。多核（SMP）加上 CPU mask（限定執行緒能在哪幾個 CPU 上跑）時，best 會換成 <code>*_mask_best</code>，<code>B7</code> 不是這種設定。',
  })
  .conclude('排程器只呼叫 _priq_run_add、remove、yield、best 這組名字，priority_q.h 依 Kconfig 把它們接到三組實作之一；B7 接到 z_priq_mq_*。',
    { proof: 'GDB：<code>p &amp;_kernel.ready_q.runq</code> → <code>(struct _priq_mq *) 0x200003f4 &lt;_kernel+24&gt;</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('最省空間的做法：一條排好序的串列', {
    goal: '用一條雙向串列存所有能跑的執行緒，最好的永遠在最前面。',
    problem: '最直接的想法：把執行緒串成一條鏈，依優先級排好。取最好的只要看第一個，O(1)（步數固定，和執行緒數量無關）；代價留給放進去的時候：要從頭走，找到第一個比自己不重要的人，插在它前面。執行緒少時這很快，多時就慢。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_simple_add(sys_dlist_t *pq, struct k_thread *thread)',
    focus: {
      walk: { has: 'SYS_DLIST_FOR_EACH_CONTAINER(pq, t, base.qnode_dlist) {', refs: ['s-walk'] },
      cmp:  { has: 'if (z_sched_prio_cmp(thread, t) > 0) {', refs: ['s-ins'] },
      ins:  { has: 'sys_dlist_insert(&t->base.qnode_dlist, &thread->base.qnode_dlist);', refs: ['s-ins'] },
      app:  { has: 'sys_dlist_append(pq, &thread->base.qnode_dlist);', refs: ['s-tail'] },
    },
  })
  .p(`${r('s-walk', '從頭走')}，遇到第一個「新來的比它重要」（<code>z_sched_prio_cmp</code> 大於 0）的人，就${r('s-ins', '插在它前面')}；走完都沒有，就${r('s-tail', '接在尾端')}。` +
     '注意比較用的是「大於」：一樣重要的人不會被插隊，所以<b>同優先級先來先排</b>。最壞情況要走過整條，O(N)（步數和執行緒數量 N 成正比）。')
  .p('<code>B7</code> 的 ready queue 不用這一組，但這段程式還是編進去了：<code>B7</code> 的 <code>CONFIG_WAITQ_SIMPLE=y</code>，等 semaphore 的<b>等待佇列</b>就用它（Ch7）。',
     { cite: [PQ, '/* Simple Wait Queue */'] })
  .fig({
    type: 'queue', id: 'sq', title: 'SIMPLE：假設 B7 改用它，thread_a 加入時',
    slots: [
      { id: 's-head', label: 'main（0）', cls: 'data' },
      { id: 's-walk', label: 'thread_b（7）', cls: 'data' },
      { id: 's-tail', label: 'thread_a（7）', cls: 'hot' },
    ],
    ptrs: [ { id: 's-ins', label: '走到尾都沒有比 7 不重要的 → 接尾端', at: 2 } ],
    caption: '這張是推算，不是量測：B7 沒有編進 SIMPLE 的 ready queue。佇列長度就是走訪次數的上限。',
  })
  .aside('Kconfig 對 <code>SCHED_SIMPLE</code> 的說明寫的是「unordered list」（沒有排序），但 <code>z_priq_simple_add</code> 會依優先級插入，<code>z_priq_simple_best</code> 只取第一個。以原始碼為準：這條串列是排好序的。',
     { kind: 'warn', title: '和 Kconfig 說明不同' })
  .conclude('SIMPLE 把執行緒依優先級插進一條雙向串列，放進去是 O(N)，取最好的只看第一個；B7 的 ready queue 不用它，但等待佇列用它。',
    { proof: '<code>.config</code>：<code>CONFIG_WAITQ_SIMPLE=y</code>；GDB 停在 thread_a 入口：<code>_k_thread_obj_thread_b.base.pended_on</code> 等於 <code>&amp;thread_b_sem.wait_q</code>（<code>0x20000050</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('執行緒很多時，改用平衡樹', {
    goal: '能跑的執行緒成百上千時，放進和拿掉都只花 O(log N)。',
    problem: '排好序的串列，放進去最壞要走 N 步。平衡樹（Zephyr 用紅黑樹）能把它降到 log N，也就是 O(log N)：執行緒數量每多一倍，只多走一步。但樹本身不保證「同優先級先來先排」：兩個節點一樣大時，樹要怎麼排？' })
  .code({
    file: PQC, fn: 'bool z_priq_rb_lessthan(struct rbnode *a, struct rbnode *b)',
    focus: {
      prio: { has: 'cmp = z_sched_prio_cmp(thread_a, thread_b);', refs: ['r-prio'] },
      ord:  { has: 'return thread_a->base.order_key < thread_b->base.order_key', refs: ['r-ord'] },
    },
  })
  .p(`樹用這個函式比較兩個節點：先比 ${r('r-prio', '優先級')}；一樣重要時再比 ${r('r-ord', '<code>order_key</code>')}。` +
     '<code>z_priq_rb_add</code> 每放進一個執行緒，就把佇列的 <code>next_order_key</code> 發給它再加 1，所以 <code>order_key</code> 小的就是先來的。最好的人是樹最左邊的節點（<code>rb_get_min</code>）。',
     { cite: [PQ, 'thread->base.order_key = pq->next_order_key;'] })
  .fig({
    type: 'table', id: 'rbcmp', title: 'SCALABLE 的比較順序',
    cols: ['先比', '再比', '最好的人'],
    rows: [
      { id: 'r-prio', cells: ['<code>prio</code>（小的先）', '', ''] },
      { id: 'r-ord', cells: ['', '<code>order_key</code>（先來的小）', '樹最左邊的節點'], cls: 'hot' },
    ],
    caption: '紅黑樹靠 (prio, order_key) 這組雙重鍵值保持唯一順序，讓同優先級也能維持先來先排。',
  })
  .aside('<code>next_order_key</code> 繞回 0 時，<code>z_priq_rb_add</code> 會把樹裡所有執行緒重新編號一次。<code>priority_q.h</code> 的註解說，這在實際系統幾乎不會碰到。另外，每次樹變空，<code>z_priq_rb_remove</code> 就把 <code>next_order_key</code> 歸零，下一個人又從 0 號開始。',
     { kind: 'deep', title: '進階（可跳過）：order_key 用完怎麼辦' })
  .conclude('SCALABLE 用紅黑樹，先比優先級、再比加入時發的 order_key，放進和拿掉都是 O(log N)；B7 沒有編進它。',
    { proof: '<code>nm build-sync/zephyr/zephyr.elf</code> 找不到 <code>rb_insert</code>，<code>.config</code>：<code># CONFIG_SCHED_SCALABLE is not set</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('用記憶體換時間：每個優先級一條串列', {
    goal: '放進、拿掉、找最好的，三件事都和執行緒數量無關。',
    problem: '前兩種都把所有人放在同一個結構裡，所以「找位置」的代價跟人數有關。換個想法：優先級只有 32 種，那就準備 32 條串列，每個優先級一條。' +
      '放進去只要接到自己那條的尾端。剩下的問題是：32 條裡哪一條有人？一條一條看要 32 步。' })
  .code({
    file: KS, fn: 'struct _priq_mq {',
    focus: {
      q:  { has: 'sys_dlist_t queues[K_NUM_THREAD_PRIO];', refs: ['m-q'] },
      bm: { has: 'unsigned long bitmask[PRIQ_BITMAP_SIZE];', refs: ['m-bm'] },
      ci: { has: 'unsigned int cached_queue_index;', refs: ['m-ci'] },
    },
  })
  .p(`${r('m-q', '<code>queues[]</code>')} 就是每個優先級一條的串列。${r('m-bm', '<code>bitmask</code>')} 回答「哪一條有人」：第 i 個位元是 1，表示 queues[i] 不是空的。` +
     `${r('m-ci', '<code>cached_queue_index</code>')} 記住目前最好的那一格，第 5 回會看到它省下了什麼。`)
  .p('陣列大小來自第 1 回的數線：<code>K_NUM_THREAD_PRIO</code> = 15 + 16 + 1 = 32，<code>PRIQ_BITMAP_SIZE</code> = 32 ÷ 32 = 1。<b>32 個優先級剛好裝進一個 32 位元的字</b>。',
     { cite: [KS, '#define K_NUM_THREAD_PRIO (CONFIG_NUM_PREEMPT_PRIORITIES + CONFIG_NUM_COOP_PRIORITIES + 1)'] })
  .fig({
    type: 'memory', id: 'mq', title: '_kernel.ready_q.runq（struct _priq_mq，264 B）',
    regions: [
      { id: 'm-q', label: 'queues[0..31]', sub: '32 × 8 B = 256 B', w: 20, cls: 'data' },
      { id: 'm-bm', label: 'bitmask[0]', sub: '4 B', w: 4, cls: 'meta' },
      { id: 'm-ci', label: 'cached_queue_index', sub: '4 B', w: 5, cls: 'info' },
    ],
    ptrs: [
      { id: 'p-q', label: '0x200003f4', at: 'm-q' },
      { id: 'p-bm', label: '0x200004f4', at: 'm-bm' },
      { id: 'p-ci', label: '0x200004f8', at: 'm-ci' },
    ],
    caption: '每條串列的頭是兩個指標（head、tail），8 B。256 B 的串列頭就是 Kconfig 說明裡「fairly large RAM budget」的來源；SIMPLE 只要 8 B。',
  })
  .conclude('MULTIQ 用 32 條串列加一個 32 位元的 bitmask，B7 的 struct _priq_mq 是 264 B，佔了 288 B 的 _kernel 的大部分。',
    { proof: 'GDB：<code>p sizeof(struct _priq_mq)</code> → <code>264</code>（<code>queues</code> 256、<code>bitmask</code> 4）；<code>nm -S</code>：<code>_kernel</code> 大小 <code>0x120</code>（288）' })

  // ── 5 ────────────────────────────────────────────────
  .section('確認 B7 實際編進哪一種', {
    goal: '從 Kconfig 和 board 設定，確認 B7 的 ready queue 是 MULTIQ，並知道它是誰選的。',
    problem: '一般資料常說「Zephyr 的排程器是 multi-queue」或「預設是 simple」。兩句可能都對，也可能都錯，要看你用哪一塊板子。只有 Kconfig 的預設值和 board 的設定合起來，才知道答案。' })
  .p('三種實作是 Kconfig 的一個 <code>choice</code>（多選一），預設是 SIMPLE：')
  .code({
    file: KC, fn: 'choice SCHED_ALGORITHM', end: 'default SCHED_SIMPLE',
    focus: { def: { has: 'default SCHED_SIMPLE', refs: ['k-def'] } },
  })
  .p(`${r('k-def', 'Kconfig 預設')}是 SIMPLE，但 board 的 defconfig（板子出廠預設開啟的 Kconfig 設定檔）會覆蓋預設值。<code>qemu_cortex_m3</code> 的 defconfig 有這一行：`)
  .code({
    file: DEF, fn: 'CONFIG_SCHED_MULTIQ=y', end: 'CONFIG_SCHED_MULTIQ=y',
    focus: { mq: { has: 'CONFIG_SCHED_MULTIQ=y', refs: ['k-board'] } },
  })
  .p(`所以 <code>B1</code>、<code>B7</code>（同一塊 board）最終產出的 ${r('k-out', '<code>.config</code>')} 都是 MULTIQ。另外，MULTIQ <code>depends on !SCHED_DEADLINE</code>：要用 deadline 排程就不能選它。`,
     { cite: [KC, 'depends on !SCHED_DEADLINE'] })
  .fig({
    type: 'flow', id: 'who', title: '誰決定了 B7 的 ready queue',
    nodes: [
      { id: 'k-def', label: 'kernel/Kconfig', sub: 'default SCHED_SIMPLE', kind: 'note', col: 0, row: 0 },
      { id: 'k-board', label: 'qemu_cortex_m3_defconfig', sub: 'CONFIG_SCHED_MULTIQ=y', kind: 'code', col: 1, row: 0 },
      { id: 'k-out', label: '.config', sub: 'SCHED_MULTIQ=y', kind: 'ok', col: 2, row: 0 },
    ],
    edges: [
      { from: 'k-def', to: 'k-board', kind: 'pass', label: '被覆蓋' },
      { from: 'k-board', to: 'k-out', kind: 'data' },
    ],
    caption: '由左到右是 Kconfig 的覆蓋順序：板子的 defconfig 蓋掉核心預設的 SIMPLE，最終在 .config 選定 MULTIQ。',
  })
  .aside('一般資料說 Zephyr 的 ready queue「預設是 SIMPLE」。這句對 Kconfig 成立，對 <code>B1</code>、<code>B7</code> 不成立。', { kind: 'warn', title: '和一般說法不同' })
  .conclude('Kconfig 預設是 SCHED_SIMPLE，但 qemu_cortex_m3 的 defconfig 選了 SCHED_MULTIQ，所以 B7 的 ready queue 是 MULTIQ。',
    { proof: '<code>build-sync/zephyr/.config</code>：<code>CONFIG_SCHED_MULTIQ=y</code>、<code># CONFIG_SCHED_SIMPLE is not set</code>、<code># CONFIG_SCHED_SCALABLE is not set</code>' })

  .verify('對照 <code>.config</code>、<code>nm</code> 和 GDB：' +
    '<ol><li><code>_kernel.ready_q.runq</code> 的型別是 <code>struct _priq_mq</code>，位址 <code>0x200003f4</code>。</li>' +
    '<li><code>sizeof(struct _priq_mq)</code> = 264：32 條串列 256 B、bitmask 4 B、<code>cached_queue_index</code> 4 B。</li>' +
    '<li>SIMPLE 的程式有編進，但只給等待佇列用；SCALABLE 沒有編進（沒有 <code>rb_insert</code>）。</li>' +
    '<li>MULTIQ 來自 board defconfig，不是 Kconfig 預設。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: '三種 ready queue 比較',
      cols: ['', 'SIMPLE', 'SCALABLE', 'MULTIQ'],
      rows: [
        { id: 'v-ds', cells: ['結構', '排好序的雙向串列', '紅黑樹', '32 條串列 + bitmask'] },
        { id: 'v-add', cells: ['放進', 'O(N)', 'O(log N)', 'O(1)'] },
        { id: 'v-best', cells: ['取最好的', 'O(1)', 'O(log N)（最左節點）', 'O(1)（第 5 回）'] },
        { id: 'v-ram', cells: ['ready queue 大小（B7 的 32 位元）', '8 B', '16 B（依宣告計算，未量測）', '<b>264 B</b>（實測）'] },
        { id: 'v-b7', cells: ['B7', '只給等待佇列', '沒有編進', '<b>ready queue</b>'], cls: 'hot' },
      ],
    } })
  .next('MULTIQ 的骨架有了：32 條串列、一個 bitmask、一個快取的格號。下一回把 <code>B7</code> 的三個執行緒放進去，看它們各自落在哪一格、bitmask 怎麼跟著變。')
  .emit();
