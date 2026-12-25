// 第 6 回：讓同優先級的執行緒輪流（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TS = 'zephyr/kernel/timeslicing.c';
const TO = 'zephyr/kernel/timeout.c';
const SCH = 'zephyr/kernel/sched.c';
const PQ = 'zephyr/kernel/include/priority_q.h';
const SMP = 'zephyr/kernel/include/ksmp.h';
const EXIT = 'zephyr/arch/arm/core/cortex_m/exc_exit.c';
const APP = 'zephyr/samples/synchronization/src/main.c';

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，<code>next_up</code> 讀 <code>cached_queue_index</code>、取那一格的串列頭；格號只在放進更重要的人、或最好的那格被拿空時才改，重算只要 <code>rbit</code> + <code>clz</code> 兩條指令。' +
          '同一格有兩個人時，永遠是排頭先跑。如果排頭一直不讓出，後面的人就永遠輪不到。')

  // ── 1 ────────────────────────────────────────────────
  .section('定下一個時間片有多長', {
    goal: '知道時間片有多長：一個執行緒連續跑完一個時間片，就要讓給同優先級的下一個人。',
    problem: '要輪流，先得有一個長度。Kconfig 用毫秒設定（人好懂），但核心的計時以 tick 為單位（核心計時的最小單位；<code>B7</code> 每秒 100 個，1 tick = 10 ms）。所以要換算一次，而且不能算成 0。' })
  .code({
    file: TS, fn: 'static int slice_ticks = DIV_ROUND_UP(CONFIG_TIMESLICE_SIZE * Z_HZ_ticks, Z_HZ_ms);', end: 'static int slice_max_prio = CONFIG_TIMESLICE_PRIORITY;',
    focus: {
      t: { has: 'static int slice_ticks = DIV_ROUND_UP(CONFIG_TIMESLICE_SIZE * Z_HZ_ticks, Z_HZ_ms);', refs: ['s-ticks'] },
      p: { has: 'static int slice_max_prio = CONFIG_TIMESLICE_PRIORITY;', refs: ['s-prio'] },
    },
  })
  .p(`<code>B7</code> 的 <code>CONFIG_TIMESLICE_SIZE=20</code>（毫秒）、每秒 100 個 tick，所以 ${r('s-ticks', '20 × 100 ÷ 1000 = 2 個 tick')}。<code>DIV_ROUND_UP</code> 無條件進位，不足一個 tick 也算一個。` +
     `${r('s-prio', '<code>slice_max_prio</code>')} 是 <code>CONFIG_TIMESLICE_PRIORITY=0</code>，下一節用到。兩個值都是全域變數，可以在執行期用 <code>k_sched_time_slice_set</code> 改。`)
  .fig({
    type: 'struct', id: 'cfg', name: '時間片設定（B7）',
    fields: [
      { id: 's-ticks', name: 'slice_ticks', type: 'int', val: '2', note: '20 ms × 100 Hz', cls: 'hot' },
      { id: 's-prio', name: 'slice_max_prio', type: 'int', val: '0', note: '優先級數值 ≥ 0（不比 0 高）才輪流' },
    ],
    caption: 'slice_ticks 是時間片的長度，單位是 tick；slice_max_prio 是時間片輪轉的天花板，優先級比它更高的執行緒不會被時間片打斷。',
  })
  .conclude('B7 的時間片是 2 個 tick（20 ms），只對優先級不高於 0 的執行緒生效。',
    { proof: 'GDB：<code>p slice_ticks</code> → <code>2</code>、<code>p slice_max_prio</code> → <code>0</code>；<code>.config</code>：<code>CONFIG_TIMESLICE_SIZE=20</code>、<code>CONFIG_SYS_CLOCK_TICKS_PER_SEC=100</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('只替該輪流的執行緒計時', {
    goal: '換上一個新執行緒時，決定它要不要計時；要的話，排一個時間片長度的計時器。',
    problem: '不是每個執行緒都該輪流：cooperative 被承諾不會被搶（第 1 回），idle 沒有同伴，不能跑的執行緒也不用計時。' +
      '計時器要在「換上新人」的那一刻重新開始，否則新人可能一上場就只剩半個時間片。' })
  .code({
    file: TS, fn: 'static int z_time_slice_size(struct k_thread *thread)',
    skip: [['#ifdef CONFIG_TIMESLICE_PER_THREAD', '#endif']],
    focus: {
      no:  { has: 'if (z_is_thread_prevented_from_running(thread) ||', refs: ['z-no'] },
      yes: { has: 'if (thread_is_preemptible(thread) &&', refs: ['z-yes'] },
      ret: { has: 'return slice_ticks;', near: 62, refs: ['z-yes'] },
    },
  })
  .p(`${r('z-no', '不能跑的、idle、或時間片設成 0')}，回傳 0：不計時。${r('z-yes', '可搶佔、而且優先級不比 slice_max_prio 高')}（數字 ≥ 0），回傳 2。cooperative 的 <code>preempt</code> ≥ <code>0x80</code>，第二個 <code>if</code> 的第一個條件 <code>thread_is_preemptible(thread)</code> 為 0，不會進入回傳 <code>slice_ticks</code> 的分支，最後落到底部回傳 0。`)
  .p('這個長度在哪裡用？第 2 回看過 <code>update_cache</code> 裡有一行 <code>z_time_slice_reset(thread)</code>：每當 cache 要換成另一個執行緒，就替新人重新開始計時。<code>slice_reset</code> 先取消舊的計時器，長度不是 0 才加入新的：',
     { cite: [SCH, 'z_time_slice_reset(thread);'] })
  .code({
    file: TS, fn: 'static void slice_reset(int slice_size)', title: 'slice_reset（節錄）',
    note: '<code>cpu</code> 是目前這顆 CPU 的編號，單核時是 0。',
    from: '(void)z_try_abort_timeout(&slice_timeouts[cpu]);', to: 'atomic_clear(&slice_expired[cpu]);',
    skip: [['/* When invoked because the slicer just fired (this CPU or', '*/']],
    focus: {
      ab:  { has: '(void)z_try_abort_timeout(&slice_timeouts[cpu]);' },
      add: { has: 'z_add_timeout(&slice_timeouts[cpu], slice_timeout,', refs: ['z-yes'] },
    },
  })
  .p('<code>delay</code> 那一行處理不滿一個 tick 的零頭。新人通常在兩個 tick 中間上場，<code>z_add_timeout</code> 會多等 1 個 tick，讓時間片不會短於 2 個 tick，所以實際是 2 到 3 個 tick。如果新人是因為時間片到期才換上來，他剛好從 tick 的邊界開始；這時先減 1 抵銷，就是整整 2 個 tick。',
     { cite: [TO, 'the current tick. Rounding up by one tick guarantees'] })
  .fig({
    type: 'table', id: 'who', title: 'B7 的四個執行緒誰會被計時',
    cols: ['執行緒', 'prio', 'z_time_slice_size'],
    rows: [
      { id: 'z-yes', cells: ['main', '0', '2（0 不比 0 高）'], cls: 'hot' },
      { id: 'z-ab', cells: ['thread_a、thread_b', '7', '2'] },
      { id: 'z-no', cells: ['idle', '15', '0（idle 不計時）'] },
      { id: 'z-coop', cells: ['（cooperative，B7 沒有）', '&lt; 0', '0'] },
    ],
    caption: '計時器是 <code>slice_timeouts[0]</code>，到期時呼叫 <code>slice_timeout</code>。',
  })
  .conclude('z_time_slice_size 對 idle、不能跑的和 cooperative 回傳 0，對優先級 ≥ 0 的可搶佔執行緒回傳 2；換人時 slice_reset 替新人從頭計時。',
    { proof: 'GDB：<code>slice_timeout</code> 在 main 執行期間被呼叫，參數 <code>timeout=0x20000390 &lt;slice_timeouts&gt;</code>，<code>current</code> = <code>0x20000250</code>（main）' })

  // ── 3 ────────────────────────────────────────────────
  .section('時間到了，先在中斷裡記下來', {
    goal: '計時器到期時只做最少的事：記下「時間片用完了」，真正的處理留給同一個中斷的最後。',
    problem: '計時器的處理函式在 SysTick 中斷裡執行，同一次中斷可能有好幾個計時器到期。' +
      '輪替要移動排頭、重新選人。這件事可以等這次中斷到期的計時器都處理完再做，但核心得先記住「時間片用完了」。' })
  .code({
    file: TS, fn: 'static void slice_timeout(struct _timeout *timeout)',
    focus: { set: { has: 'atomic_set(&slice_expired[cpu], 1);', refs: ['t-flag'] } },
  })
  .p(`到期只把 ${r('t-flag', '<code>slice_expired[0]</code> 設成 1')}（後半段的 IPI 是多核時通知另一顆 CPU 的中斷，單核用不到）。其他計時器的到期函式不一定這樣做：<code>k_msleep</code> 到期時，<code>z_thread_timeout</code> 會直接把執行緒放進 ready queue。所有到期的計時器都處理完、硬體計時器重新設定之後，<code>sys_clock_announce_locked</code> 的最後才呼叫 ${r('t-call', '<code>z_time_slice()</code>')}，看要不要輪替：`,
     { cite: [SCH, 'z_sched_wake_thread_locked(thread);', 342] })
  .code({
    file: TO, fn: '#ifdef CONFIG_TIMESLICING', near: 430, end: '#endif /* CONFIG_TIMESLICING */',
    title: 'sys_clock_announce_locked 的最後幾行',
    focus: { call: { has: 'z_time_slice();', near: 431, refs: ['t-call'] } },
  })
  .fig({
    type: 'chain', id: 'bt', title: 'GDB bt：停在 slice_timeout 時',
    items: [
      { id: 't-isr', fn: 'sys_clock_isr()', file: 'drivers/timer/cortex_m_systick.c', depth: 0, note: 'SysTick 中斷' },
      { id: 't-ann', fn: 'timer_core_announce_from()', depth: 1 },
      { id: 't-lock', fn: 'sys_clock_announce_locked()', file: 'kernel/timeout.c', depth: 2, note: '逐一呼叫到期的計時器' },
      { id: 't-flag', fn: 'slice_timeout()', file: 'kernel/timeslicing.c', depth: 3, cls: 'hot', note: 'slice_expired[0] = 1' },
      { id: 't-call', fn: 'z_time_slice()', file: 'kernel/timeslicing.c', depth: 3, note: '同一個函式的最後（另一次停下時的 bt）' },
    ],
    caption: '同一次 SysTick 中斷分成前後兩段：到期函式 slice_timeout 只立旗標，等所有到期計時器跑完後才由 z_time_slice 統一轉動佇列。',
  })
  .conclude('時間片到期時，slice_timeout 只把 slice_expired[0] 設成 1；同一次 SysTick 中斷的最後，sys_clock_announce_locked 呼叫 z_time_slice 處理它。',
    { proof: '停在 <code>slice_timeout</code>：<code>bt</code> = <code>sys_clock_isr</code> → <code>timer_core_announce_from</code> → <code>sys_clock_announce_locked</code>（<code>timeout.c:417</code>）；停在 <code>z_time_slice</code>：上一層是 <code>timeout.c:431</code>，<code>slice_expired</code> = <code>{1}</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把排頭移到同一格的隊尾', {
    goal: '時間片用完的執行緒排到同優先級的最後面，下一個同優先級的人變成排頭，被寫進 ready_q.cache。',
    problem: '第 5 回說過，選人就是取格子的排頭。所以「讓下一個人跑」只要把目前的排頭移到隊尾，再重新選一次。要注意兩件事：' +
      '這格只有自己一個人時，移完還是自己，要重新開始計時；而換人不能在中斷裡直接搬暫存器（Ch4），只能請求 PendSV。' })
  .code({
    file: TS, fn: 'void z_time_slice(void)', title: 'z_time_slice（節錄）',
    note: '<code>curr</code> 就是 <code>_current</code>。前面略過上鎖和一段 <code>pending_current</code> 的檢查（<code>B7</code> 有編進）：<code>curr</code> 已經要去等或睡、只是還沒換走時，不輪替，只呼叫 <code>z_time_slice_reset(curr)</code>。它不能跑，第 2 節算出的長度是 0，所以結果是取消計時。',
    from: 'int slice_size = 0;', to: '}', toNear: 211,
    skip: [['#ifdef CONFIG_TIMESLICE_PER_THREAD', '#endif'], ['/* If the rotation kept curr at the front (no other', '*/']],
    focus: {
      flag: { has: 'if (atomic_get(&slice_expired[_current_cpu->id])) {' },
      mv:   { has: 'move_current_to_end_of_prio_q();', refs: ['r-b'] },
      keep: { has: 'if (z_sched_slice_keeps_current(curr)) {', refs: ['r-head'] },
      re:   { has: 'slice_reset(slice_size);', near: 205, refs: ['r-head'] },
    },
  })
  .p('先讀上一節立的旗標：<code>slice_expired</code> 是 1 才算出時間片長度；長度不是 0，才往下輪替。沒到期的中斷，走到這裡什麼都不做。',
     { cite: [TS, 'if (pending_current == curr) {'] })
  .p(`${r('r-b', '<code>move_current_to_end_of_prio_q</code>')} 只有兩行：<code>runq_yield()</code>，再 <code>update_cache(1)</code>。MULTIQ 的 yield 是這樣：`,
     { cite: [SCH, 'runq_yield();', 71] })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_mq_yield(struct _priq_mq *pq)',
    focus: {
      deq: { has: 'sys_dlist_dequeue(&_current->base.qnode_dlist);', refs: ['r-b'] },
      app: { has: 'sys_dlist_append(&pq->queues[pos.offset_prio],', refs: ['r-b'] },
    },
  })
  .p('拆下自己、接回同一格的尾端，bitmask 和格號都不用動。接著 <code>update_cache(1)</code> 傳 1，第 2 回的第 ① 條直接成立，cache 換成新的排頭。' +
     `如果 ${r('r-head', 'cache 仍是自己')}（這格只有自己），<code>update_cache(1)</code> 不會重新計時，因為它只在 <code>thread != _current</code> 時才呼叫 <code>z_time_slice_reset</code>，所以要在這裡補做。如果已經換人，前一行的 <code>update_cache(1)</code> 已經替新人重新計時。` +
     '中斷返回時，<code>z_arm_exc_exit</code> 看到 cache 和 current 不同，就請求 PendSV（Ch4 第 4 回），換人在那裡完成。',
     { cite: [EXIT, 'if (_kernel.ready_q.cache != _kernel.cpus->current) {'] })
  .fig({
    type: 'memory', id: 'rot', title: 'queues[23] 在時間片到期前後（GDB）',
    states: [
      { name: '到期前', note: 'thread_b 是排頭、正在跑；thread_a 在後面等。', regions: [
        { id: 'r-b', label: 'thread_b', sub: '在跑', w: 6, cls: 'hot' },
        { id: 'r-a', label: 'thread_a', w: 6, cls: 'data' },
      ], ptrs: [ { id: 'r-head', label: 'head', at: 'r-b' } ] },
      { name: '到期後', note: 'thread_b 移到隊尾；排頭換成 thread_a，cache 跟著換，中斷返回時經 PendSV 換人。', regions: [
        { id: 'r-a', label: 'thread_a', sub: '下一個', w: 6, cls: 'ok' },
        { id: 'r-b', label: 'thread_b', w: 6, cls: 'data' },
      ], ptrs: [ { id: 'r-head', label: 'head', at: 'r-a' } ] },
    ],
    caption: '點上方按鈕切換「到期前 / 到期後」看 head 指標：yield 只把排頭拆下改接到同一格尾端，bitmask 與格號都不必動。',
  })
  .p('上圖是在 <code>B7</code> 用 GDB 停住 thread_b 才量到的，因為 thread_b 平常用不到 2 個 tick 就去等 semaphore。不靠 GDB 也能看到輪轉：本教材的範例 <code>B10</code> 有兩個優先級 7 的執行緒，都只跑忙迴圈、從不讓出。main 睡 500 ms 之後檢查，兩個計數器都不是 0。第一個沒有讓出，第二個卻跑到了，只能是時間片把它換上來的。')
  .code({
    file: 'apps/lab/src/main.c', fn: 'void lab_time_slice(void)',
    focus: { a: { has: 'k_thread_start(spin_a);' }, b: { has: 'k_thread_start(spin_b);' }, chk: { has: 'printk("time_slice: a=%d b=%d\\n", spin_a_count > 0, spin_b_count > 0);' } },
  })
  .aside('在 <code>B7</code>，thread_a 用 <code>k_busy_wait(100000)</code>（讓 CPU 原地空轉 100,000 微秒的忙等函式）期間，時間片到期了 4 次。當時 queues[23] 只有它自己，移完還是排頭，所以沒有換人，只重新計時。', { kind: 'note', title: '只有一個人的情況' })
  .conclude('時間片到期時，z_time_slice 用 z_priq_mq_yield 把 thread_b 從 queues[23] 的排頭移到隊尾，update_cache(1) 把 cache 換成 thread_a；只有自己一個人時不換，只重新計時。',
    { proof: '<code>B10</code> 不接 GDB 執行，印出 <code>time_slice: a=1 b=1</code>。<code>B7</code> 停在 thread_b 入口後繼續：<code>z_time_slice</code> 第 1 次時 <code>queues[23]</code> head = thread_b、tail = thread_a；第 2 次時 head = thread_a、tail = thread_b；到 thread_a 入口時 thread_b state = <code>0x80</code>（仍在佇列）。正常執行時 thread_a 忙等期間 4 次到期，<code>queues[23]</code> 始終只有 thread_a' })

  // ── 5 ────────────────────────────────────────────────
  .section('把整條選人路徑串起來', {
    goal: '從一個執行緒變成能跑，到 CPU 換上下一個執行緒，每一步用到哪個資料、在哪一回講過，都能指出來。',
    problem: '這一章拆成了六塊：優先級數字、搶不搶、資料結構、放進拿掉、選人、輪流。每一塊單看都很短，但讀者需要知道它們怎麼接在一起，以及哪些步驟和執行緒數量無關。' })
  .p(`任何讓執行緒狀態改變的${r('a-ev', '事件')}（<code>k_thread_start</code>、semaphore give、睡醒、時間片到期）最後都走同一條路：先透過 ${r('a-add', '<code>add</code> / <code>remove</code> / <code>yield</code>')} 更新串列與 ${r('a-bm', '<code>bitmask</code>、快取格號')}，再由 ${r('a-next', '<code>next_up()</code>')} 取出排頭、經 ${r('a-pre', '<code>should_preempt</code>')} 寫入 ${r('a-cache', '<code>ready_q.cache</code>')}，有變動時交給 ${r('a-sw', '<code>z_swap</code> / PendSV')} 換人：`)
  .fig({
    type: 'flow', id: 'all', title: 'B7 的一次選人（括號是回數）',
    nodes: [
      { id: 'a-ev', label: '事件', sub: '啟動 · 睡醒 · 時間片', kind: 'note', col: 0, row: 0 },
      { id: 'a-add', label: 'add · remove · yield', sub: '格號 = prio + 16（4）', kind: 'mem', col: 1, row: 0, ch: 4 },
      { id: 'a-bm', label: 'bitmask · 格號', sub: 'rbit + clz（5）', kind: 'mem', col: 2, row: 0, ch: 5 },
      { id: 'a-next', label: 'next_up()', sub: '取排頭，空則 idle（5）', kind: 'code', col: 2, row: 1, ch: 5 },
      { id: 'a-pre', label: 'should_preempt', sub: 'preempt ≤ 0x7f？（1、2）', kind: 'code', col: 1, row: 1, ch: 2 },
      { id: 'a-cache', label: 'ready_q.cache', sub: '+ 重新計時（6）', kind: 'ok', col: 0, row: 1, ch: 6 },
      { id: 'a-sw', label: 'z_swap / PendSV', sub: 'Ch4', kind: 'hw', col: 0, row: 2 },
    ],
    edges: [
      { from: 'a-ev', to: 'a-add', kind: 'call' },
      { from: 'a-add', to: 'a-bm', kind: 'data' },
      { from: 'a-bm', to: 'a-next', kind: 'data' },
      { from: 'a-next', to: 'a-pre', kind: 'call' },
      { from: 'a-pre', to: 'a-cache', kind: 'data' },
      { from: 'a-cache', to: 'a-sw', kind: 'call', label: 'cache ≠ current' },
    ],
    caption: '點方塊跳到對應的回。從事件到 cache，沒有任何一步會走過所有執行緒。',
  })
  .p('回到本章的問題：<code>next_up()</code> 怎麼做到 O(1)？答案分成三個部分。第一，<b>每個優先級一條串列</b>，同優先級先來先排，取人就是取排頭。第二，<b>一個 32 位元 bitmask</b> 記住哪幾格有人，找最重要的那格是一次 ctz，在 Cortex-M3 是 <code>rbit</code> + <code>clz</code>。第三，<b>答案先算好放在 <code>cached_queue_index</code></b>，只有格子被拿空時才重算，選人時連這兩條指令都不用跑。')
  .conclude('B7 的選人路徑是：事件 → MULTIQ 的 add/remove/yield 更新串列和 bitmask → next_up 讀快取格號取排頭 → should_preempt 決定 cache → cache 和 current 不同時經 PendSV 換人；每一步的步數都和執行緒數量無關。',
    { proof: '本章 GDB 量測：bitmask <code>0x0</code> → <code>0x10000</code> → <code>0x810000</code> → <code>0x800000</code> → <code>0x0</code>；格號 31 → 16 → 23 → 31；cache 依序 main → thread_b → thread_a → idle' })

  .verify('用同一個 <code>B7</code> 從開機跑到 idle，量到這一章的每一個結論：' +
    '<ol><li>優先級：main 0、thread_a 和 thread_b 7、idle 15；<code>preempt</code> 都 ≤ <code>0x7f</code>，上鎖時 <code>0xff00</code>（第 1 回）。</li>' +
    '<li>thread_a 加入時 cache 仍是 main（第 2 回）。</li>' +
    '<li>ready queue 是 264 B 的 MULTIQ（第 3 回）。</li>' +
    '<li>bitmask 和格號隨放進、拿掉變化，同一格先來先排（第 4 回）。</li>' +
    '<li>main 結束後 <code>rbit</code> + <code>clz</code> 算出 23，全空時是 31 → idle（第 5 回）。</li>' +
    '<li>時間片 2 tick；到期時 thread_b 移到隊尾、thread_a 成為排頭（本回；<code>B10</code> 不靠 GDB 也會輪轉）。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: 'B7 從開機到 idle 的選人紀錄（GDB）',
      cols: ['時間點', 'bitmask', '格號', 'queues[23]', 'cache'],
      rows: [
        { id: 'v1', cells: ['<code>bg_thread_main</code>', '<code>0x10000</code>', '16', '空', 'main'] },
        { id: 'v2', cells: ['<code>main</code> 的 <code>return 0;</code>', '<code>0x810000</code>', '16', 'b → a', 'main'] },
        { id: 'v3', cells: ['<code>thread_b_entry_point</code>', '<code>0x800000</code>', '23', 'b → a', 'thread_b'] },
        { id: 'v4', cells: ['時間片到期（GDB 停住 thread_b）', '<code>0x800000</code>', '23', '<b>a → b</b>', 'thread_a'], cls: 'hot' },
        { id: 'v5', cells: ['<code>idle</code>', '<code>0x0</code>', '31', '空', 'idle'] },
      ],
    } })
  .emit();
