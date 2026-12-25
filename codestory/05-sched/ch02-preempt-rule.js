// 第 2 回：決定新來的執行緒能不能搶走 CPU
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const K = 'zephyr/include/zephyr/kernel.h';
const TH = 'zephyr/kernel/thread.c';
const SCH = 'zephyr/kernel/sched.c';
const KT = 'zephyr/kernel/include/kthread.h';
const MQ = 'zephyr/kernel/include/metairq.h';
const KC = 'zephyr/kernel/Kconfig';
const APP = 'zephyr/samples/synchronization/src/main.c';

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，每個執行緒的 <code>base.prio</code> 是 -16 到 15 的整數，數字越小越重要；負數是 cooperative，0 以上是 preemptible；' +
          '<code>prio</code> 和 <code>sched_locked</code> 合成 16 位元的 <code>preempt</code>，≤ <code>0x7f</code> 才能被搶。這一回把這些數字用起來。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓一個執行緒變成能跑', {
    goal: 'thread_a 從「睡著」變成「在 ready queue 上」，而且排程器馬上被通知。',
    problem: 'main 用 <code>K_FOREVER</code> 建立 thread_a，所以 thread_a 一出生就是 SLEEPING（Ch4 第 2 回）。main 稍後呼叫 <code>k_thread_start</code>。' +
      '這時要做兩件事：清掉擋路的狀態位元、放進 ready queue；然後還得問一句「現在要不要換人」，因為新來的可能比正在跑的重要。' })
  .code({
    file: K, fn: 'static inline void k_thread_start(k_tid_t thread)',
    focus: { wk: { has: 'k_wakeup(thread);', refs: ['f-wake'] } },
    note: '原始碼註解說這是舊 API：現在的執行緒出生就是 sleeping，start 就是 wakeup。',
  })
  .code({
    file: TH, fn: 'void z_impl_k_wakeup(k_tid_t thread)',
    focus: {
      clr:   { has: 'z_mark_thread_as_not_sleeping(thread);', refs: ['f-wake'] },
      ready: { has: 'z_sched_ready_locked(thread);', refs: ['f-ready'] },
      res:   { has: 'z_reschedule_locked(key);', refs: ['f-res'] },
    },
  })
  .p(`${r('f-wake', '清掉 SLEEPING')} 之後，<code>z_sched_ready_locked</code>（就是 <code>sched.c</code> 的 <code>ready_thread</code>）${r('f-ready', '把它放進 ready queue')}，最後 ${r('f-res', '<code>z_reschedule_locked</code>')} 檢查要不要換人。` +
     '<code>ready_thread</code> 的內容很短：', { cite: [SCH, 'void z_sched_ready_locked(struct k_thread *thread) ALIAS_OF(ready_thread);'] })
  .code({
    file: SCH, fn: 'static inline void ready_thread(struct k_thread *thread)', title: 'ready_thread（節錄）',
    from: 'if (!z_is_thread_queued(thread) && z_is_thread_ready(thread)) {', skip: [['flag_ipi(', 'flag_ipi(']],
    focus: {
      chk: { has: 'if (!z_is_thread_queued(thread) && z_is_thread_ready(thread)) {' },
      q:   { has: 'queue_thread(thread);', refs: ['f-ready'] },
      uc:  { has: 'update_cache(0);', refs: ['f-uc'] },
    },
  })
  .p(`重點是最後一行 ${r('f-uc', '<code>update_cache(0)</code>')}：每次有執行緒進 ready queue，排程器都會<b>立刻</b>重新決定「下一個是誰」，結果寫進 <code>_kernel.ready_q.cache</code>。參數 0 的意思下一節說明。`)
  .fig({
    type: 'chain', id: 'path', title: 'main 呼叫 k_thread_start(&thread_a_data) 之後',
    items: [
      { id: 'f-wake', fn: 'k_thread_start() → z_impl_k_wakeup()', file: 'kernel/thread.c', depth: 0, note: '清 SLEEPING' },
      { id: 'f-ready', fn: 'ready_thread() → queue_thread()', file: 'kernel/sched.c', depth: 1, note: '設 QUEUED、放進 ready queue' },
      { id: 'f-uc', fn: 'update_cache(0)', file: 'kernel/sched.c', depth: 2, cls: 'hot', note: '重新決定 ready_q.cache' },
      { id: 'f-res', fn: 'z_reschedule_locked()', file: 'kernel/sched.c', depth: 1, note: '不在中斷裡，而且 cache ≠ current 才換人' },
    ],
    caption: '縮排表示誰呼叫誰，由上往下是執行順序：先把執行緒放進 ready queue 並重算 ready_q.cache，最後才由 z_reschedule_locked 決定要不要發動換人。',
  })
  .conclude('k_thread_start 清掉 thread_a 的 SLEEPING、把它放進 ready queue，並呼叫 update_cache(0) 重新決定下一個執行緒。',
    { proof: '停在 <code>main.c</code> 的 <code>return 0;</code>：優先級 7 那一格（<code>_kernel.ready_q.runq.queues[23]</code>，格號下一節說明）的 tail → <code>0x20000100 &lt;thread_a_data&gt;</code>；thread_b 入口時 <code>thread_a_data.base.thread_state</code> → <code>0x80</code>（QUEUED）' })

  // ── 2 ────────────────────────────────────────────────
  .section('先挑出整個佇列裡最好的人', {
    goal: '不管規則允不允許換人，先知道 ready queue 裡最重要的是誰。',
    problem: '要決定「要不要換」，得先知道「換成誰」。候選人有兩種：ready queue 裡的執行緒，以及佇列全空時的 idle（idle 永遠不進佇列，Ch4 第 2 回）。' +
      '還有一個問題：正在跑的 main 自己算不算候選人？' })
  .code({
    file: SCH, fn: 'static ALWAYS_INLINE struct k_thread *next_up(void)',
    focus: {
      best: { has: 'struct k_thread *thread = runq_best();', refs: ['u-best'] },
      mir:  { has: 'thread = metairq_preempt_recover(thread);' },
      idle: { has: 'return (thread != NULL) ? thread : _current_cpu->idle_thread;', refs: ['u-idle'] },
    },
  })
  .p(`${r('u-best', '<code>runq_best()</code>')} 回傳 ready queue 裡優先級最高、排最前面的那一個（第 5 回看它怎麼做到 O(1)）；佇列空了就回傳 NULL，改用 ${r('u-idle', 'idle')}。` +
     '中間的 <code>metairq_preempt_recover</code> 在 <code>B7</code> 什麼都不做，第 5 節再說。')
  .p('註解回答了第二個問題：在單核設定下，<b>正在跑的執行緒也留在佇列裡</b>。<code>B7</code> 的 ready queue 是每個優先級一格的陣列 <code>queues[]</code>，<b>格號 = 優先級 + 16</b>，所以 main 在第 16 格、thread_a 和 thread_b 在第 23 格（第 3、4 回細看）。main 在跑的時候仍在 queues[16]，它自己就是候選人之一。這也是為什麼 <code>next_up</code> 不用特別比較「佇列最好的」和「目前的」。')
  .fig({
    type: 'table', id: 'cand', title: 'main 呼叫 k_thread_start 時的候選人',
    cols: ['執行緒', 'prio', '在 ready queue？', 'next_up 的結果'],
    rows: [
      { id: 'u-best', cells: ['main（正在跑）', '0', '在（queues[16]）', '<b>選中</b>：優先級最高'], cls: 'hot' },
      { id: 'c-b', cells: ['thread_b', '7', '在（queues[23] 第 1 個）', '不選'] },
      { id: 'c-a', cells: ['thread_a', '7', '在（queues[23] 第 2 個，剛加入）', '不選'] },
      { id: 'u-idle', cells: ['idle', '15', '不在', '只在佇列全空時才選'] },
    ],
    caption: '單核模式下正在跑的 main 仍留在 queues[16]，所以 next_up 直接從佇列挑第一名就能把「不換人」與「換新人」一起處理。',
  })
  .conclude('next_up 從 ready queue 取最好的執行緒，佇列空時改用 idle；main 在跑時也留在佇列裡，所以 thread_a 加入後 next_up 仍回傳 main。',
    { proof: '停在 <code>main</code>：<code>queues[16]</code> 的 head 和 tail 都是 <code>0x20000250 &lt;z_main_thread&gt;</code>；<code>cached_queue_index</code> → <code>16</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('決定能不能換成那個人', {
    goal: '把 next_up 挑出的人和目前規則比對，決定 ready_q.cache 要寫誰。',
    problem: 'next_up 挑出來的不一定能馬上上場。如果目前在跑的是 cooperative 執行緒，它被承諾「不會被搶」；就算佇列裡有更重要的人，也得等它自己讓出。' +
      '所以挑人之後還要一道關卡，而關卡要看兩件事：呼叫者是不是主動讓出（<code>preempt_ok</code>）、目前的執行緒能不能被搶（上回的 <code>preempt</code>）。' })
  .code({
    file: SCH, fn: 'static ALWAYS_INLINE void update_cache(int preempt_ok)', near: 76,
    skip: [['/* There is no ready queue cache on SMP', 'z_smp_swap_ok_set(preempt_ok);']],
    focus: {
      next: { has: 'struct k_thread *thread = next_up();' },
      ok:   { has: 'if (should_preempt(thread, preempt_ok)) {', refs: ['g-r1'] },
      ts:   { has: 'z_time_slice_reset(thread);' },
      set:  { has: '_kernel.ready_q.cache = thread;', refs: ['g-yes'] },
      keep: { has: '_kernel.ready_q.cache = _current;', refs: ['g-no'] },
    },
    note: '<code>CONFIG_SMP</code> 是 SMP（多核：一顆晶片有好幾個 CPU 同時跑同一個核心）的設定。<code>B7</code> 是單核，編進去的是 <code>#else</code> 那一段。',
  })
  .p(`${r('g-r1', '<code>should_preempt</code>')} 說可以，cache 就寫 ${r('g-yes', 'next_up 的人')}；說不行，cache ${r('g-no', '留在目前的執行緒')}。中間的 <code>z_time_slice_reset</code> 是第 6 回的時間片，先略過。關卡本身：`)
  .code({
    file: KT, fn: 'static ALWAYS_INLINE bool should_preempt(const struct k_thread *thread,',
    skip: [['/* Edge case on ARM where a thread can be pended out of an', '}']],
    focus: {
      ok:   { has: 'if (preempt_ok != 0) {', refs: ['g-r1'] },
      prev: { has: 'if (z_is_thread_prevented_from_running(_current)) {', refs: ['g-r2'] },
      pre:  { has: 'if (thread_is_preemptible(_current) || thread_is_metairq(thread)) {', refs: ['g-r3'] },
      no:   { has: 'return false;', refs: ['g-r4'] },
    },
  })
  .p(`依序四條：${r('g-r1', '① 呼叫者明說可以換')}（例如 <code>k_yield</code> 傳 1）；${r('g-r2', '② 目前的執行緒自己已經不能跑')}（在等、在睡、被暫停、已結束，或是假的執行緒）；` +
     `${r('g-r3', '③ 目前的執行緒是 preemptible')}，或新人是 Meta-IRQ；${r('g-r4', '④ 都不是就不換')}。中間略過一段邊界防護：它要 <code>CONFIG_SWAP_NONATOMIC=y</code>（<code>B7</code> 有開）而且候選執行緒掛著倒數計時器才檢查；上面第 ③ 條已先回傳 true，這個例子走不到那一段。`)
  .p('第 ② 條用到的機會不多。例子是開機放進 main 時，目前的執行緒還是假的 <code>_thread_dummy</code>（Ch3 第 4 回）；或是執行緒已經標成等待、PendSV 還沒換人，這時剛好有中斷叫醒別人。',
     { cite: [[KT, '_THREAD_DUMMY | _THREAD_SUSPENDED)) != 0U;'], ['zephyr/kernel/init.c', 'z_dummy_thread_init(&_thread_dummy);'], ['zephyr/kernel/timeslicing.c', "/* If z_swap() isn't atomic, then it's possible for a timer interrupt"]] })
  .p('套進 main 啟動 thread_a 的情況：<code>preempt_ok</code> 是 0，main 能跑，但 main 的 <code>preempt</code> 是 <code>0x0000</code>，第 ③ 條成立，回傳 true，cache 寫 next_up 的人。next_up 的人就是 main 自己，所以 <b>cache 不變</b>。')
  .fig({
    type: 'flow', id: 'gate', title: 'should_preempt 的四條規則',
    nodes: [
      { id: 'g-r1', label: '① preempt_ok ≠ 0', sub: '這裡是 0 → 否', kind: 'note', col: 0, row: 0 },
      { id: 'g-r2', label: '② current 不能跑', sub: 'main 能跑 → 否', kind: 'note', col: 0, row: 1 },
      { id: 'g-r3', label: '③ current 可搶', sub: 'main 0x0000 → 是', kind: 'code', col: 0, row: 2 },
      { id: 'g-r4', label: '④ 都不是', sub: '回傳 false', kind: 'note', col: 0, row: 3 },
      { id: 'g-yes', label: 'cache = next_up()', sub: '這次 = main', kind: 'ok', col: 1, row: 2 },
      { id: 'g-no', label: 'cache = _current', sub: '不換', kind: 'bad', col: 1, row: 3 },
    ],
    edges: [
      { from: 'g-r1', to: 'g-r2', kind: 'pass', label: '否' },
      { from: 'g-r2', to: 'g-r3', kind: 'pass', label: '否' },
      { from: 'g-r3', to: 'g-r4', kind: 'pass', label: '否' },
      { from: 'g-r1', to: 'g-yes', kind: 'call', route: 'hv', dashed: true },
      { from: 'g-r2', to: 'g-yes', kind: 'call', route: 'hv', dashed: true },
      { from: 'g-r3', to: 'g-yes', kind: 'call', label: '是' },
      { from: 'g-r4', to: 'g-no', kind: 'drop' },
    ],
    caption: '由上往下逐條檢查，任何一條成立就走到右邊的 cache = next_up()（虛線是 ①、② 成立時的路）。main 啟動 thread_a 時在第 ③ 條成立。',
  })
  .p('最後 <code>z_reschedule_locked</code> 看兩件事：現在能不能當場換（不在中斷裡、中斷也沒有被鎖住），以及 cache 和目前的執行緒是不是不同。兩個都成立才呼叫 Ch4 看過的 <code>z_swap</code>。在中斷裡就不當場換，等中斷返回時再由 PendSV 換（第 6 回；細節在 Ch6 第 5 回）。',
     { cite: [[SCH, 'return arch_irq_unlocked(key) && !arch_is_in_isr();'], [SCH, 'return new_thread != _current;']] })
  .p('初學排程器時最容易把四個名字混在一起，這張表先幫它們分好工：')
  .fig({
    type: 'table', id: 'roles', title: '排程器四個角色的分工（單核 B7）',
    cols: ['角色', '存什麼／做什麼', '會看能不能搶嗎？'],
    rows: [
      { id: 'rl-cur', cells: ['<code>_current</code>', '目前在 CPU 上跑的人；單核時<b>仍留在 ready queue 裡</b>當候選人', '—'] },
      { id: 'rl-ci', cells: ['<code>cached_queue_index</code>', '有人的格子裡，最重要的那一格的編號（第 4、5 回維護）', '不看，只管誰最優先'] },
      { id: 'rl-nu', cells: ['<code>next_up()</code>', '取出那一格的排頭；佇列全空時改回傳 <code>idle</code>', '不看，只挑第一名'] },
      { id: 'rl-ca', cells: ['<code>should_preempt</code> → <code>ready_q.cache</code>', '檢查目前執行緒能不能被搶，把最終決定寫進 <code>cache</code>（PendSV 只讀這格）', '<b>會看</b>（這一道才決定換不換）'], cls: 'hot' },
    ],
    caption: '前三個角色只負責「找出全場第一名」，最後一道 should_preempt 才決定第一名現在能不能上場。',
  })
  .conclude('update_cache 用 should_preempt 決定 cache 寫 next_up 的人還是目前的執行緒；main 啟動 thread_a 後 should_preempt 為 true，但 next_up 仍是 main，所以 cache 不變、不換人。',
    { proof: '停在 <code>main.c</code> 的 <code>return 0;</code>：<code>_kernel.ready_q.cache</code> → <code>0x20000250 &lt;z_main_thread&gt;</code>，<code>_kernel.cpus[0].current</code> → 同一個值' })

  // ── 4 ────────────────────────────────────────────────
  .section('讓 cooperative 和上鎖的執行緒不被搶', {
    goal: '目前的執行緒是 cooperative 或已上鎖時，再重要的人進佇列，cache 也留在它身上。',
    problem: '上一節 main 是 preemptible，關卡第 ③ 條直接放行。如果目前的執行緒 <code>preempt</code> ≥ <code>0x80</code>，第 ③ 條就不成立。' +
      '這時 cache 留在原地，那個被擋下的重要執行緒什麼時候才能上場？' })
  .p(`回到上一節的四條：cooperative 或上鎖的執行緒，只要還能跑，① ② ③ 都不成立（新人不是 Meta-IRQ 時），走到 ${r('k-no', '④ 不換')}，cache 寫回自己。被擋下的執行緒仍在 ready queue 上，只是沒被寫進 cache。`)
  .p(`它上場的時機有兩種。第一，目前的執行緒自己讓出：睡覺、等待、結束和 <code>k_yield</code>，核心都用 ${r('k-r1', '<code>preempt_ok = 1</code>')} 呼叫 <code>update_cache</code>，走第 ① 條。` +
     `第二，上鎖的執行緒呼叫 ${r('k-unl', '<code>k_sched_unlock</code>')}：`,
     { cite: [[SCH, 'update_cache(thread == _current);'], [SCH, 'update_cache(1);', 674], [SCH, 'update_cache(1);', 258]] })
  .code({
    file: SCH, fn: 'void z_sched_lock_reschedule(k_spinlock_key_t key)',
    focus: {
      uc: { has: 'update_cache(0);', refs: ['k-unl'] },
      rs: { has: 'reschedule_locked(key);', refs: ['k-unl'] },
    },
    note: '<code>k_spinlock_key_t</code> 是保存上鎖前中斷遮罩狀態的鑰匙型別，解鎖時用來還原中斷狀態。',
  })
  .p('解鎖把 <code>sched_locked</code> 加回 0 之後，馬上重跑一次 <code>update_cache(0)</code>。這時第 ③ 條成立，cache 換成被擋下的那個人，<code>reschedule_locked</code> 接著換人。',
     { cite: ['zephyr/kernel/scheduler.c', 'z_sched_lock_reschedule(key);', 50] })
  .fig({
    type: 'table', id: 'when', title: '被擋下的執行緒什麼時候上場：看誰呼叫 update_cache、傳什麼',
    cols: ['目前的執行緒做了什麼', '誰呼叫 update_cache', 'preempt_ok', '走哪一條', 'cache'],
    rows: [
      { id: 'k-no', cells: ['還在跑（cooperative 或已上鎖），別人變成能跑', '<code>ready_thread</code>', '0：要看它肯不肯', '④', '留在自己'], cls: 'bad' },
      { id: 'k-r1', cells: ['睡覺、等待、結束、<code>k_yield()</code>', '<code>unready_thread</code>、<code>halt_thread</code>、<code>z_sched_yield</code>', '1：它自己要走，不用問', '①', '換成被擋下的人'] },
      { id: 'k-unl', cells: ['優先級 ≥ 0，<code>k_sched_unlock()</code> 解到 0', '<code>z_sched_lock_reschedule</code>', '0：要看它肯不肯', '③', '換成被擋下的人'], cls: 'ok' },
    ],
    caption: '被擋下的高優先級執行緒一直待在 ready queue 裡排第一名；目前的執行緒讓出或解開鎖時，重跑 update_cache 就會選中它。只要知道是誰在呼叫，就能猜到走哪一條。',
  })
  .conclude('目前的執行緒 preempt ≥ 0x80 而且還能跑時，should_preempt 回傳 false，cache 留在它身上；它讓出或解鎖時，update_cache 才把 cache 換成被擋下的人。',
    { proof: '<code>B10</code>，main 在 <code>k_sched_lock()</code> 之後啟動優先級 -14 的 coop。解鎖前：coop 的 <code>thread_state</code>=<code>0x80</code>（已在佇列）、<code>cached_queue_index</code>=2（它的格號）、main 的 <code>preempt</code>=<code>0xff00</code>，但 <code>ready_q.cache</code> 仍是 main。解鎖後在 coop 入口：cache = current = coop' })

  // ── 5 ────────────────────────────────────────────────
  .section('留一個能搶 cooperative 的例外', {
    goal: '知道 Meta-IRQ 執行緒怎麼打破「cooperative 不被搶」，以及 B7 為什麼完全沒有這段邏輯。',
    problem: '驅動程式常想把中斷裡做不完的工作交給一個執行緒，而且要它「像中斷一樣」馬上跑，就算目前是 cooperative 或上鎖也一樣。' +
      '但 cooperative 執行緒被承諾不會被一般執行緒搶；被 Meta-IRQ 搶完之後，也得先回到它，而不是讓別人插隊。' })
  .p('Kconfig 說明了用途：<code>NUM_METAIRQ_PRIORITIES</code> 把數線最左邊的幾個優先級變成 Meta-IRQ，這些執行緒能跑時一定先跑，<b>就算目前的執行緒是 cooperative 或已上鎖</b>。',
     { cite: [KC, 'otherwise cooperative and/or have taken a scheduler lock.'] })
  .code({
    file: KT, fn: 'static inline int thread_is_metairq(const struct k_thread *thread)',
    focus: { zero: { has: 'return 0;', refs: ['m-zero'] } },
  })
  .p(`判斷是「格號小於 Meta-IRQ 數量」。<code>B7</code> 的 <code>CONFIG_NUM_METAIRQ_PRIORITIES=0</code>，前半段被灰掉，${r('m-zero', '一律回傳 0')}：上一節第 ③ 條的後半永遠不成立。` +
     '「搶完要回到 cooperative 執行緒」由 <code>metairq.h</code> 的兩個函式負責：<code>update_metairq_preempt</code> 記下被搶的人，<code>next_up</code> 裡的 <code>metairq_preempt_recover</code> 優先把它找回來。在 <code>B7</code> 兩個函式的本體都被 <code>#if</code> 拿掉，後者直接回傳參數。',
     { cite: [MQ, 'return thread;', 83] })
  .fig({
    type: 'table', id: 'mirq', title: 'Meta-IRQ 相關的三個函式在 B7',
    cols: ['函式', '開啟 Meta-IRQ 時', 'B7（NUM_METAIRQ_PRIORITIES=0）'],
    rows: [
      { id: 'm-zero', cells: ['<code>thread_is_metairq</code>', '格號 &lt; Meta-IRQ 數量就回傳 1', '一律回傳 0'], cls: 'hot' },
      { id: 'm-rec', cells: ['<code>update_metairq_preempt</code>', '記下被搶的 cooperative 執行緒', '空函式'] },
      { id: 'm-back', cells: ['<code>metairq_preempt_recover</code>', '優先回到被搶的人', '直接回傳參數'] },
    ],
    caption: 'B7 的 NUM_METAIRQ_PRIORITIES=0，這三個函式不是固定回傳 0 就是退化成空操作，閱讀單核一般排程時可以先略過。',
  })
  .aside('<code>update_metairq_preempt</code> 只在「新人是 Meta-IRQ、目前的執行緒不是 Meta-IRQ 而且不可搶」時，把目前的執行緒記進 <code>_current_cpu-&gt;metairq_preempted</code>。<code>metairq_preempt_recover</code> 在 Meta-IRQ 跑完、下一個不是 Meta-IRQ 時，如果被搶的人還能跑，就回傳它，取代 ready queue 的第一名。' +
     '這段要開啟 <code>NUM_METAIRQ_PRIORITIES</code> 的 build 才能實測，本章沒有做。', { kind: 'deep', title: '進階（可跳過）：Meta-IRQ 怎麼記住被搶的人' })
  .conclude('Meta-IRQ 是唯一能搶 cooperative 或上鎖執行緒的例外，搶完會先回到被搶的人；B7 的 NUM_METAIRQ_PRIORITIES=0，thread_is_metairq 一律回傳 0。',
    { proof: '<code>build-sync/zephyr/.config</code>：<code>CONFIG_NUM_METAIRQ_PRIORITIES=0</code>；<code>nm zephyr.elf</code>：<code>CONFIG_NUM_METAIRQ_PRIORITIES</code> = <code>0x0</code>' })

  .verify('在 GDB 依序停在 <code>main</code>、<code>main.c</code> 的 <code>return 0;</code>、<code>thread_b_entry_point</code>，讀 <code>_kernel.ready_q.cache</code> 和 <code>current</code>：' +
    '<ol><li>main 開始時 cache = current = main（<code>0x20000250</code>）。</li>' +
    '<li>main 啟動 thread_a 之後，thread_a 排在 queues[23] 尾端，cache 仍是 main：比 main 不重要的人進佇列，不換人。</li>' +
    '<li>main 結束後到 thread_b 入口，cache = current = thread_b（<code>0x20000060</code>）：目前的執行緒結束時，<code>update_cache(1)</code> 走第 ① 條，cache 換成 next_up 的人。</li>' +
    '<li>上鎖時 cache 留在 main，解鎖後才換成更重要的執行緒（<code>B10</code>，第 4 節）。Meta-IRQ：<code>B7</code> 沒有編進。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: 'ready_q.cache 的變化（GDB，B7）',
      cols: ['停在哪裡', 'current', 'ready_q.cache', '換人？'],
      rows: [
        { id: 'v1', cells: ['<code>main</code> 開頭', 'main', 'main', '否'] },
        { id: 'v2', cells: ['<code>k_thread_start</code> 之後', 'main', 'main', '否：thread_a（7）不比 main（0）重要'], cls: 'hot' },
        { id: 'v3', cells: ['<code>thread_b_entry_point</code>', 'thread_b', 'thread_b', '已換：main 結束'] },
      ],
    } })
  .next('這一回把 ready queue 當成黑盒子：<code>runq_best()</code> 給出最好的人。下一回打開它：Zephyr 提供三種 ready queue 的實作，代價各不相同，<code>B7</code> 用的又不是 Kconfig 預設的那一種。')
  .emit();
