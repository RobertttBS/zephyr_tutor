// 第 1 回：沒事的時候，就不要叫醒 CPU
const { P, r, APP, ST, CORE, TO } = require('./common.js');

P.chapter({ series: __dirname + '/series.json', n: 1 })

  .section('用固定大小的格子量時間', {
    goal: '知道核心說的「1 個 tick」是多長，以及它和硬體的計數有什麼關係。',
    problem: '程式寫的是「睡 1 秒」、「40 毫秒後叫我」。硬體不懂秒，它只會數自己的時脈，每數一下叫一個 cycle。核心需要一個介於兩者之間的單位，讓所有等待時間都用同一把尺。' })
  .code({
    file: APP, fn: '__noinline void lab_idle_second(void)',
    title: '本章的第一個實驗：睡 1 秒，量它睡了幾格',
    focus: {
      t0: { has: 'int64_t before = k_uptime_ticks();' },
      sl: { has: 'k_msleep(1000);', refs: ['u-s'] },
    },
  })
  .p('這把尺叫 <b>tick</b>。<code>k_uptime_ticks()</code> 回傳開機到現在經過幾個 tick。B12 的設定是每秒 100 個 tick，所以 <b>1 個 tick 是 10 ms</b>。硬體計時器每秒數 12,000,000 個 cycle，換算下來 1 個 tick 是 120,000 個 cycle。這兩個數字來自建置設定 <code>CONFIG_SYS_CLOCK_TICKS_PER_SEC=100</code> 和 <code>CONFIG_SYS_CLOCK_HW_CYCLES_PER_SEC=12000000</code>。')
  .fig({
    type: 'table', id: 'unit', title: '三種單位（B12）',
    cols: ['單位', '誰在用', '1 秒是多少'],
    rows: [
      { id: 'u-s', cells: ['毫秒', '你的程式：<code>K_MSEC(1000)</code>', '1000'] },
      { id: 'u-t', cells: ['tick', '核心的等待串列、<code>k_uptime_ticks()</code>', '100'], cls: 'hot' },
      { id: 'u-c', cells: ['cycle', '硬體計時器', '12,000,000'] },
    ],
  })
  .aside('實驗印出 <code>slept=101</code>，比 100 多 1。原因在下一回：相對時間會多加 1 個 tick，保證「至少」睡滿。', { kind: 'note', title: '為什麼是 101' })
  .conclude('tick 是核心量時間的單位；B12 的 1 tick 是 10 ms，也就是硬體的 120,000 個 cycle。',
    { proof: '<code>verify/serial.sh</code>：<code>idle_second: slept=101 ticks</code>（<code>k_msleep(1000)</code>）' })

  .section('讓硬體倒數，數完就打斷 CPU', {
    goal: '認識本章唯一的硬體：SysTick，以及開機時核心怎麼啟動它。',
    problem: 'CPU 正在跑你的程式，不能一直回頭看現在幾點。需要一個自己會數的硬體，數到指定的量就發出中斷（interrupt：硬體要 CPU 放下手邊的事，先跑一段指定的函式）。' })
  .code({
    file: ST, fn: 'static int sys_clock_driver_init(void)',
    title: '開機時啟動 SysTick',
    focus: {
      load: { has: 'SysTick->LOAD = last_load - 1;', refs: ['r-load'] },
      val:  { has: 'SysTick->VAL = 0; /* resets timer to last_load */', refs: ['r-val'] },
      ctrl: { has: 'SysTick->CTRL = ctrl_flags;', refs: ['r-ctrl'] },
      core: { has: 'timer_core_init();' },
    },
  })
  .p(`SysTick 是 Cortex-M 處理器內建的倒數計數器。「暫存器」是硬體裡可以讀寫的小格子，SysTick 用到三個：${r('r-load', '<code>LOAD</code> 放倒數的起點')}，${r('r-val', '<code>VAL</code> 是目前數到多少（寫任何值都會歸零重來）')}，${r('r-ctrl', '<code>CTRL</code> 開關它')}。開機時 <code>last_load</code> 先設成 1 個 tick 的量。`,
     { cite: [ST, 'last_load = TIMER_CORE_CYC_PER_TICK;', 576] })
  .fig({
    type: 'struct', id: 'reg', name: 'SysTick 的三個暫存器', fields: [
      { id: 'r-ctrl', name: 'CTRL', val: '0x7', note: '位元 0 啟動、位元 1 數完要中斷、位元 2 用處理器時脈' },
      { id: 'r-load', name: 'LOAD', type: '24 bit', note: '倒數起點；寫進去的是 cycle 數減 1' },
      { id: 'r-val', name: 'VAL', type: '24 bit', note: '目前的值，往下數' },
    ],
    caption: '數到 0 時發出 SysTick 中斷，然後自動從 LOAD 重新開始倒數。',
  })
  .p('中斷來了之後要執行的函式叫 <code>sys_clock_isr</code>（ISR 是 interrupt service routine，中斷服務函式）。它做什麼是第 4 回的事。')
  .conclude('開機時核心把 SysTick 設成倒數、數完發中斷；之後要多久中斷一次，就靠改 LOAD 決定。',
    { proof: 'GDB 讀 <code>SysTick-&gt;CTRL</code> 的低 3 位元是 <code>0x7</code>（<code>verify/ch11-idle.gdb</code>）' })

  .section('沒有事情到期，就不要中斷', {
    goal: '量出 tickless 核心在睡 1 秒期間到底進了幾次計時器中斷。',
    problem: '最直接的做法是每個 tick 中斷一次，中斷裡把時間加 1、看看有沒有人到期。這樣 1 秒要中斷 100 次，即使 99 次都沒事。如果核心知道「下一件事在 1 秒後」，能不能只叫一次？' })
  .p('可以。這種做法叫 <b>tickless</b>（不固定打點），B12 預設開啟（<code>CONFIG_TICKLESS_KERNEL=y</code>）。差別就在這個函式：核心每次想「改定下一次中斷」都會呼叫它。')
  .code({
    file: CORE, fn: 'void sys_clock_set_timeout(uint32_t ticks, bool idle)',
    focus: {
      tk: { has: 'if (!IS_ENABLED(CONFIG_TICKLESS_KERNEL)) {', refs: ['c-tick'] },
      arm: { has: 'timer_core_arm(ticks);', refs: ['c-less'] },
    },
  })
  .p(`關掉 tickless 時，${r('c-tick', '這裡直接返回')}，SysTick 照舊每個 tick 數完一次。開著的時候，${r('c-less', '<code>timer_core_arm</code> 把倒數值改成真正需要的長度')}。時間也不會因此算錯：讀現在時間時，核心會拿「上次中斷時的 tick 數」加上「硬體之後又數了多少」。`,
     { cite: [TO, 't = curr_tick + elapsed();'] })
  .fig({
    type: 'table', id: 'cmp', title: 'main 睡 1 秒（GDB，QEMU）',
    cols: ['設定', '中斷定在多遠', '進 sys_clock_isr 的次數', '量到睡了幾個 tick'],
    rows: [
      { id: 'c-tick', cells: ['關掉 tickless（對照組）', '每 1 tick', '101', '101'] },
      { id: 'c-less', cells: ['tickless（B12）', '先 100 tick，再 1 tick', '<b>2</b>', '101'], cls: 'ok' },
    ],
    caption: '兩次中斷時，串列裡 main 要等的量分別是 101 和剩下的 1。',
  })
  .aside('串列裡寫的是還要等 101 tick，為什麼只定 100？B12 在 QEMU 上有一條限制：一次最多定 1 秒（<code>TIMER_CORE_MAX_ARM_CYCLES</code>），避免模擬器的時鐘溢位。所以 101 tick 被切成 100 + 1。實體硬體沒有這條限制，但 <code>LOAD</code> 只有 24 位元，在 12 MHz 下一次最多約 1.39 秒。實體板上的次數未確認；量法是在板子上用同樣的 GDB 腳本數。', { kind: 'deep', title: '進階（可跳過）：為什麼是兩次，不是一次' })
  .conclude('tickless 核心只在有事到期（或硬體倒數的上限到了）時中斷；睡 1 秒只進 2 次，量到的時間和每 tick 中斷的版本相同。',
    { cite: [CORE, '#if defined(CONFIG_QEMU_ICOUNT) && !defined(CONFIG_QEMU_ICOUNT_SLEEP)'],
      proof: 'GDB 數 <code>sys_clock_isr</code>：tickless 2 次（<code>verify/ch11-idle</code>），<code>CONFIG_TICKLESS_KERNEL=n</code> 101 次（<code>verify/ch11-tick</code>）' })

  .verify('<p>同一個 <code>k_msleep(1000)</code>，兩種核心量到一樣的時間，中斷次數差很多：</p>', { fig: {
    type: 'table', id: 'vt', title: '睡 1 秒',
    cols: ['', 'tickless', '固定 tick'],
    rows: [
      { cells: ['中斷次數', '2', '101'], cls: 'ok' },
      { cells: ['睡了幾個 tick', '101', '101'] },
    ],
  } })
  .next('硬體只能倒數一個數字。如果同時有三個人在等，分別是 40、20、90 毫秒，核心要怎麼記住他們？')
  .emit();
