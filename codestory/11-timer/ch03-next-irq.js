// 第 3 回：下一次中斷定在什麼時候
const { P, r, APP, TO, ST, CORE, CLK } = require('./common.js');
const SYS = 'zephyr/include/zephyr/drivers/timer/system_timer.h';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，timeout_list 只記差值：啟動 A、B、C 之後是 B=3、A=2、C=5。排頭就是最早到期的人。')

  .section('只有排頭改變了才去動硬體', {
    goal: '看懂三次插入裡，哪幾次需要重新設定硬體計時器。',
    problem: '硬體只需要知道「最早的那一個」。新節點排在後面時，硬體原本定的時間仍然正確，改它是白做工。' })
  .code({
    file: TO, fn: 'k_ticks_t z_add_timeout(struct _timeout *to, _timeout_func_t fn, k_timeout_t timeout)',
    from: 'if (z_timeout_q_insert(to, dticks) && !any_cpu_announcing()) {', to: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);',
    title: 'z_add_timeout 的結尾（節錄）',
    focus: {
      cond: { has: 'if (z_timeout_q_insert(to, dticks) && !any_cpu_announcing()) {', refs: ['t-a', 't-b', 't-c'] },
      set: { has: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);', refs: ['t-a', 't-b'] },
    },
  })
  .p('<code>z_timeout_q_insert</code> 回傳 true 表示「新節點現在是排頭」。只有這時才往下呼叫。第二個條件 <code>!any_cpu_announcing()</code> 是說：如果核心正在處理到期（第 4 回），處理完會一起重設，這裡不用搶著做。')
  .fig({
    type: 'table', id: 'calls', title: '三次啟動，重設兩次（B12）',
    cols: ['啟動', '插入後的串列', '是排頭嗎', 'sys_clock_set_timeout 傳入'],
    rows: [
      { id: 't-a', cells: ['A（40 ms）', 'A=5', '是', '<b>5</b>'] },
      { id: 't-b', cells: ['B（20 ms）', 'B=3, A=2', '是', '<b>3</b>'] },
      { id: 't-c', cells: ['C（90 ms）', 'B=3, A=2, C=5', '否', '不呼叫'], cls: 'dim' },
    ],
  })
  .conclude('只有新節點成為排頭時才重設硬體；插入 A、B 各重設一次，插入 C 不重設。',
    { proof: 'GDB：<code>sys_clock_set_timeout(5)</code>、<code>(3)</code>，啟動 C 之後沒有呼叫（<code>verify/ch11-list.gdb</code>）' })

  .section('算出硬體還要等幾個 tick', {
    goal: '知道傳給硬體的數字怎麼算，以及串列是空的時候怎麼辦。',
    problem: '排頭的 dticks 是從 curr_tick 起算的。從那時到現在，硬體可能又走了幾格，要扣掉。另外，沒有任何人在等時，核心仍要偶爾醒來，否則時間紀錄會爆掉。' })
  .code({
    file: TO, fn: 'static uint32_t next_timeout(uint32_t ticks_elapsed)',
    skip: [['/*', '*/', 131], ['/*', '*/', 142], ['/* Otherwise', '/* Otherwise']],
    focus: {
      first: { has: 'k_ticks_t next = z_timeout_q_next_expiry();', refs: ['n-1'] },
      cap: { has: 'if (next == K_TICKS_FOREVER || next >= SYS_CLOCK_MAX_WAIT) {', refs: ['n-3'] },
      sub: { has: 'return (dticks > ticks_elapsed) ? (dticks - ticks_elapsed) : 0;', refs: ['n-1'] },
    },
  })
  .p(`${r('n-1', '讀排頭的 dticks')}，一般情況${r('n-1', '扣掉已經過的格數')}，已經過期就${r('n-2', '回 0')}。${r('n-3', '串列是空的、或排頭太遠')}時，回一個很大的上限值 <code>SYS_CLOCK_MAX_WAIT</code>（約 21 億格）。`, { cite: [SYS, '#define SYS_CLOCK_MAX_WAIT'] })
  .fig({
    type: 'table', id: 'nx', title: '三種情況',
    cols: ['情況', '回傳', 'B12 的例子'],
    rows: [
      { id: 'n-1', cells: ['排頭還沒到期', 'dticks − 已過格數', 'B：3 − 0 = 3'] },
      { id: 'n-2', cells: ['排頭已過期', '0', '沒有遇到'] },
      { id: 'n-3', cells: ['沒人在等', 'SYS_CLOCK_MAX_WAIT − 已過格數', '所有節點處理完時：2147483647'], cls: 'hot' },
    ],
  })
  .conclude('next_timeout 回傳「排頭的 dticks 減掉已經過的格數」，串列空的時候回傳上限值。',
    { proof: 'GDB：B 排頭時傳 3；最後一個節點到期後傳 <code>2147483647</code>（<code>verify/ch11-expire.gdb</code>）' })

  .section('把 tick 換成倒數值寫進硬體', {
    goal: '看懂「3 個 tick」最後變成 SysTick 的 LOAD。',
    problem: 'SysTick 只認 cycle，而且上次中斷之後已經走掉一些 cycle。要定的不是「3 × 120000」，而是「到目標時刻還剩多少」。' })
  .code({
    file: CORE, fn: 'static void timer_core_arm(uint32_t ticks)',
    from: 'timer_core_ticks_t span = TIMER_CORE_MAX_SPAN_TICKS;', to: 'timer_driver_set_reload(rel);', toNear: 741,
    skip: [['/* Deadline already', '/* Deadline already'], ['/* Only needed', '*/'], ['if (rel < TIMER_CORE_ALARM_MIN_CYCLES) {', '}', undefined, 714]],
    title: 'timer_core_arm（節錄）',
    focus: {
      want: { has: 'timer_core_cycles_t want = timer_core_span_cycles(span);', refs: ['x-want'] },
      done: { has: 'timer_core_cycles_t done = timer_core_cycles_since(timer_core_last_cycle);', refs: ['x-done'] },
      rel: { has: 'timer_core_cycles_t rel = (want > done) ? (want - done) : 0;', refs: ['x-rel'] },
      cap: { has: 'rel = TIMER_CORE_MAX_ARM_CYCLES;', refs: ['x-cap'] },
      set: { has: 'timer_driver_set_reload(rel);', refs: ['x-rel'] },
    },
  })
  .p(`${r('x-want', '<code>want</code> 是「從上次中斷到目標時刻」的 cycle 數')}，${r('x-done', '<code>done</code> 是上次中斷到現在已經走掉的')}，${r('x-rel', '相減才是還要倒數的量')}。超過硬體或模擬器的上限就${r('x-cap', '截短')}，分好幾次走完。最後由驅動程式寫進暫存器：`)
  .fig({
    type: 'table', id: 'tm', title: '四個量（以啟動 B 為例）',
    cols: ['名稱', '意思', '啟動 B 時'],
    rows: [
      { id: 'x-want', cells: ['want', '上次中斷到目標時刻', '3 × 120000 = 360,000'] },
      { id: 'x-done', cells: ['done', '上次中斷到現在已經走掉的', '約 1,000'] },
      { id: 'x-rel', cells: ['rel', 'want − done，寫進 <code>LOAD</code> 的是 rel − 1', '約 359,000'] },
      { id: 'x-cap', cells: ['上限', 'rel 超過就截短（B12 在 QEMU 上是 1 秒）', '沒有超過'] },
    ],
  })
  .code({
    file: ST, fn: 'static void timer_driver_set_reload(uint32_t cycles)',
    from: 'last_load = cycles;', to: 'SysTick->VAL = 0U;',
    focus: {
      load: { has: 'SysTick->LOAD = cycles - 1U;', refs: ['x-rel'] },
      val: { has: 'SysTick->VAL = 0U;', refs: ['x-rel'] },
    },
  })
  .p('<code>LOAD</code> 寫新的長度，<code>VAL</code> 寫 0 讓倒數立刻從新值開始。')
  .fig({
    type: 'table', id: 'ld', title: 'B12 實際寫進 LOAD 的值',
    cols: ['時刻', 'LOAD（cycle）', '約幾個 tick', '對應的量'],
    rows: [
      { cells: ['啟動 A 之後', '599,284', '5', 'want = 5 × 120000'] },
      { cells: ['啟動 B 之後', '359,027', '3', 'want = 3 × 120000'] },
      { cells: ['啟動 C 之後', '359,027', '3', '沒有重設'] },
      { cells: ['main 睡 1 秒（第 1 回）', '約 1,200 萬', '100', '101 tick 被 1 秒上限截短'] },
    ],
    caption: '599,284 比 600,000 少一點：少掉的是 done，再加上寫入時減的 1。',
  })
  .aside('<code>timer_core_arm</code> 開頭還有一個捷徑：如果這次算出的目標 tick 和硬體裡的一樣，就不重寫。重寫會讓倒數歸零重來，太頻繁時中斷可能永遠到不了。另外，剩餘量小到硬體抓不住時，會改用一個最小值。', { kind: 'deep', title: '進階（可跳過）：兩個保護' })
  .conclude('硬體倒數值是「目標時刻減掉已經走掉的 cycle」，超過上限就分段；插入 B 後 LOAD 約等於 3 個 tick。',
    { proof: 'GDB 讀 app 記下的 <code>LOAD</code>：<code>A=599284 B=359027 C=359027</code>（<code>verify/ch11-load.gdb</code>）' })

  .verify('<p>三次啟動之後，硬體只記得一件事：大約 3 格（B）之後叫我。其他人的等待都在串列裡，硬體不知道。</p>', { fig: {
    type: 'table', id: 'vt', title: '啟動三個計時器之後',
    cols: ['位置', '內容'],
    rows: [
      { cells: ['timeout_list', 'B=3, A=2, C=5'] },
      { cells: ['SysTick LOAD', '約 3 個 tick（到 B 到期為止）'], cls: 'ok' },
    ],
  } })
  .next('倒數數完，SysTick 中斷進來。CPU 要怎麼知道過了多久、誰到期了？')
  .emit();
