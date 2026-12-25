// 第 4 回：睡下去，再照順序醒來
const { P, series, r, PM, IDLE, SOC } = require('./common.js');
const SYSTICK = 'zephyr/drivers/timer/cortex_m_systick.c';
const CPU = 'zephyr/arch/arm/core/cortex_m/cpu_idle.c';

P.chapter({ series, n: 4 })
  .recall('上回說到，PM 排除被禁止的狀態，policy 挑出最深的合格者，記在 <code>z_cpus_pm_state</code>。以下用 B 行（睡 50 ms，選到 runtime-idle）走完剩下的路。')
  // ── 1 ──
  .section('睡前告訴計時器，並鎖住排程器', {
    goal: '在停住 CPU 之前，讓時鐘知道要睡多久，並確保醒來時不會突然換人。',
    problem: '深的狀態需要時間才能醒來，最好提早叫醒。另外，醒來後 PM 還有收尾工作，做完之前不能切換到別的執行緒。' })
  .code({ file: PM, fn: 'bool pm_system_suspend(int32_t kernel_ticks)', from: 'exit_latency_ticks = EXIT_LATENCY_US_TO_TICKS', to: 'k_sched_lock();', toNear: 293,
    skip: [['* Nothing to wake up for', '*/'], ['* This function runs with interrupts locked', '*/']],
    focus: { s: { has: ': (uint32_t)MAX(0, (int64_t)ticks - (int64_t)exit_latency_ticks);', refs: ['e-sub'] },
             e: { has: 'sys_clock_idle_enter(idle_ticks);', refs: ['e-drv'] },
             l: { has: 'k_sched_lock();' } } })
  .p(`先${r('e-sub', '把醒來延遲從 tick 數扣掉')}，再${r('e-drv', '交給計時器驅動')}。<code>k_sched_lock</code> 讓排程器暫時不換人（Ch7）。交出去之後，驅動做什麼由驅動決定。這個 build 用 SysTick（Cortex-M 內建的倒數計時器），它的版本很短：`)
  .code({ file: SYSTICK, fn: 'void sys_clock_idle_enter(uint32_t ticks)', from: '#if defined(CONFIG_SYSTEM_TIMER_LPM_COMPANION_NONE)', to: 'last_load = TIMER_STOPPED;', title: 'sys_clock_idle_enter（節錄）',
    skip: [['/* Nothing to wake up for and', '*/']],
    focus: { r: { has: 'if (ticks != SYS_CLOCK_IDLE_FOREVER) {', refs: ['e-drv'] } } })
  .p('<code>LPM companion</code> 是睡眠時接手計時的另一顆計時器，這個 build 沒有。只要傳進來的不是「永遠不用醒」，驅動<b>什麼都不改</b>：原本排好的到期時間照舊。所以在這個 build，扣掉的醒來延遲沒有讓鬧鐘提早響。',
     { cite: [SYSTICK, '#if defined(CONFIG_SYSTEM_TIMER_LPM_COMPANION_NONE)'] })
  .fig({ type: 'table', id: 'enter', title: '交給驅動的 tick 數（GDB，B15）',
    cols: ['項目', 'B 行（runtime-idle）', 'C 行（suspend-to-idle）'],
    rows: [ { id: 'e-sub', cells: ['idle 給的 tick → 扣延遲後', '6 → 6（延遲 0）', '31 → 30（延遲 1 tick）'] },
            { id: 'e-drv', cells: ['SysTick 的 <code>LOAD</code> 暫存器', '沒有改', '沒有改'], cls: 'hot' } ],
 })
  .conclude('PM 把扣掉醒來延遲的 tick 交給計時器驅動，再鎖排程器；這個 build 的 SysTick 驅動不會因此改鬧鐘。',
    { proof: 'GDB：<code>idle_enter: ticks=6</code>、<code>LOAD unchanged since idle_enter=1</code>、<code>C: idle_enter ticks=30 … LOAD unchanged=1</code>（<code>verify/ch12-sleep.gdb</code>）。其他計時器驅動的行為未確認；確認方法：讀該驅動的 <code>sys_clock_idle_enter</code>' })

  // ── 2 ──
  .section('睡下去，但不讓中斷服務程式先跑', {
    goal: 'CPU 能被中斷叫醒，但 ISR 要等 PM 收尾完才執行。',
    problem: '<code>WFI</code> 需要中斷能叫醒它。但 idle 是用 <code>BASEPRI</code> 擋中斷的（Ch7），擋住的中斷叫不醒 CPU。直接打開又會讓 ISR 在系統還沒醒完時執行。' })
  .code({ file: PM, fn: 'bool pm_system_suspend(int32_t kernel_ticks)', from: 'pm_state_notify(true);', to: 'pm_state_set(state, z_cpus_pm_state[id]->substate_id);',
    skip: [['/* pm_system_resume() clears', '*/'], ['/* IRQ-locked PM resume', '*/']],
    title: '通知、立旗標、交給 SoC',
    focus: { n: { has: 'pm_state_notify(true);' }, f: { has: 'atomic_set_bit(z_post_ops_required, id);', refs: ['b-flag'] },
             z: { has: '_kernel.idle = 0;' }, s: { has: 'pm_state_set(state, z_cpus_pm_state[id]->substate_id);' } } })
  .p(`PM 先通知訂閱者「要睡了」，${r('b-flag', '立一個「醒來要收尾」的旗標')}，把 <code>_kernel.idle</code> 清 0（這樣 ISR 不會再呼叫一次收尾），然後呼叫 <code>pm_state_set</code>。這個函式由 SoC 提供，<b>這裡是教材自製的版本</b>：`)
  .code({ file: SOC, fn: 'void pm_state_set(enum pm_state state, uint8_t substate_id)', title: '教材自製的 pm_state_set（不代表真實晶片）',
    focus: { p: { has: 'unsigned int key = arch_pm_state_set_prepare();', refs: ['b-mask'] }, w: { has: '__WFI();', refs: ['b-wake'] }, f: { has: 'arch_pm_state_set_finish(key);' } } })
  .p('真實晶片會在 <code>WFI</code> 前設定時脈、穩壓器和睡眠模式，那些暫存器隨晶片而不同。前後兩個 <code>arch_pm_state_set_*</code> 是 Zephyr 原本的函式，解決上面的兩難：')
  .code({ file: CPU, fn: 'unsigned int arch_pm_state_set_prepare(void)', title: 'arch_pm_state_set_prepare（節錄）', skip: [['* The idle thread already holds', '*/']],
    focus: { d: { has: '__disable_irq();', refs: ['b-mask'] }, b: { has: '__set_BASEPRI(0);', refs: ['b-mask'] } } })
  .p('Cortex-M3 有兩個擋中斷的開關。<code>PRIMASK</code> 擋住 ISR 執行，但<b>不妨礙 <code>WFI</code> 被叫醒</b>；<code>BASEPRI</code> 擋住的中斷則叫不醒。所以先開 <code>PRIMASK</code>，再把 <code>BASEPRI</code> 放到 0。QEMU 沒有模擬「叫不醒」這一點：實測把 <code>BASEPRI</code> 留在 <code>0x20</code>，SysTick 在 QEMU 上照樣叫醒 CPU（重跑：<code>verify/run.sh ch12-basepri</code>，<code>WFI</code> 之後 <code>basepri=0x20 systick_pending=1</code>）。',
     { cite: [CPU, '* current BASEPRI value before clearing it. BASEPRI inhibits WFI from'] })
  .fig({ type: 'table', id: 'mask', title: '中斷開關的變化（GDB，B15）',
    cols: ['時間點', 'BASEPRI', 'PRIMASK', 'ISR 能執行嗎'],
    rows: [ { id: 'b-flag', cells: ['進入 <code>pm_state_set</code>', '<code>0x20</code>', '0', '不能'] },
            { id: 'b-mask', cells: ['<code>WFI</code> 前', '<code>0</code>', '1', '不能'], cls: 'hot' },
            { id: 'b-wake', cells: ['被 SysTick 叫醒', '<code>0</code>', '1', '不能，SysTick 掛號中'], cls: 'ok' } ] })
  .p('這裡叫得醒 CPU，前提是 SysTick 在睡眠中還在計時。<code>B15</code> 的三個狀態在 QEMU 上都只是 <code>WFI</code>，所以連 standby 也成立。<b>不要套用到真實晶片</b>：有些晶片在低功耗狀態下，系統計時器無法繼續計時，Zephyr 要改用另一顆低功耗計時器（<code>LPM companion</code>）接手。哪個狀態會停掉哪顆計時器，要查該晶片的手冊和它的 <code>pm_state_set</code>。',
     { cite: ['zephyr/drivers/timer/Kconfig.system_timer_lpm', 'system timer cannot keep time while the system is in a low-power state.'] })
  .conclude('pm_state_set 用 PRIMASK 取代 BASEPRI 擋中斷，所以 SysTick 叫得醒 CPU，ISR 卻還沒執行。',
    { proof: 'GDB 停在 <code>arch_pm_state_set_finish</code> 入口：<code>primask=1 basepri=0x0 systick_pending=1</code>（<code>verify/ch12-sleep.gdb</code>）' })

  // ── 3 ──
  .section('照固定順序收尾', {
    goal: '在任何 ISR 執行之前，把系統狀態還原成醒著。',
    problem: '醒來後有幾件事要做：SoC 還原硬體、通知訂閱者、時鐘補時間、把目前狀態清掉。ISR 如果夾在中間，可能看到「系統還在睡」。' })
  .code({ file: PM, fn: 'void pm_system_resume(void)', skip: [['* Complete PM resume bookkeeping', '*/'], ['if (IS_ENABLED(CONFIG_PM_EARLY_SYSTEM_TIMER_RESUME)) {', '#endif', 140, 154]],
    focus: { f: { has: 'if (atomic_test_and_clear_bit(z_post_ops_required, id)) {', refs: ['o-1'] },
             p: { has: 'pm_state_exit_post_ops(z_cpus_pm_state[id]->state,', near: 165, refs: ['o-2'] },
             n: { has: 'pm_state_notify(false);', refs: ['o-3'] },
             c: { has: 'sys_clock_idle_exit();', near: 171, refs: ['o-4'] },
             z: { has: 'z_cpus_pm_state[id] = NULL;', refs: ['o-5'] } },
    title: 'pm_system_resume（略過兩個沒打開的選項）（節錄）' })
  .p('旗標用「測試並清除」取出，所以收尾只做一次。略過的兩段是沒打開的功能：提早恢復計時器，以及由系統代管裝置暫停（<code>CONFIG_PM_DEVICE_SYSTEM_MANAGED</code>；裝置改由第 5 回的方式管理）。')
  .fig({ type: 'chain', id: 'order', items: [
    { id: 'o-1', fn: '清掉 z_post_ops_required', depth: 0 },
    { id: 'o-2', fn: 'pm_state_exit_post_ops()', depth: 0, note: 'SoC 還原硬體（範例是空函式）' },
    { id: 'o-3', fn: 'pm_state_notify(false)', depth: 0, note: '通知：醒了' },
    { id: 'o-4', fn: 'sys_clock_idle_exit()', depth: 0, note: '時鐘收尾' },
    { id: 'o-5', fn: 'z_cpus_pm_state = NULL', depth: 0, note: '回到 active' } ] })
  .conclude('pm_system_resume 依序做 post ops、通知、時鐘、清狀態；做完時中斷仍然被擋著。',
    { proof: 'GDB 依序停在 <code>pm_state_exit_post_ops</code>、<code>sys_clock_idle_exit</code>，兩處都是 <code>basepri=0x20</code>（<code>verify/ch12-sleep.gdb</code>）' })

  // ── 4 ──
  .section('最後才讓中斷進來', {
    goal: '看到叫醒 CPU 的那個中斷，在系統完全醒來後才執行。',
    problem: 'SysTick 從叫醒 CPU 那一刻就在掛號。現在收尾完了，誰負責放它進來？' })
  .code({ file: IDLE, fn: 'void idle(void *unused1, void *unused2, void *unused3)', from: 'if (system_suspended) {', to: 'arch_irq_unlock(key);', title: 'idle（回到起點）（節錄）',
    focus: { u: { has: 'arch_irq_unlock(key);', refs: ['w-isr'] } } })
  .p('<code>pm_system_suspend</code> 解開排程器鎖後回傳 <code>true</code>，idle 用第 1 回存下的 <code>key</code> 打開中斷。掛號中的 SysTick 立刻執行，處理到期的 timeout，喚醒 <code>main</code>。',
     { cite: [PM, 'k_sched_unlock();', 300] })
  .fig({ type: 'table', id: 'whole', title: '一次 runtime-idle 的完整順序（GDB，B15）',
    cols: ['順序', '誰', '中斷', 'z_cpus_pm_state'],
    rows: [ { cells: ['1', 'idle 算出 6 個 tick', '擋住', 'NULL'] },
            { cells: ['2', 'policy 選 runtime-idle', '擋住', '指向 nap'] },
            { cells: ['3', '<code>WFI</code>，SysTick 叫醒', 'PRIMASK 擋住', '指向 nap'] },
            { cells: ['4', '<code>pm_system_resume</code>', '擋住', '清成 NULL'] },
            { id: 'w-isr', cells: ['5', '<code>sys_clock_isr</code>', '<b>打開</b>', 'NULL'], cls: 'ok' } ] })
  .aside('<p>有些較舊的 SoC 實作在 <code>pm_state_set</code> 裡就打開中斷。它們要選 <code>CONFIG_PM_STATE_SET_IRQ_UNLOCKED</code>，這時 ISR 會走 <code>_arch_isr_direct_pm</code> 那類路徑呼叫 <code>pm_system_resume</code>。說明文字寫這是過渡用的選項。這個 build 沒有打開。</p>',
     { kind: 'deep', title: '進階（可跳過）：舊式的 SoC 實作' })
  .conclude('idle 打開中斷後 sys_clock_isr 才執行，這時電源狀態已經清成 NULL。',
    { proof: 'GDB：<code>sys_clock_isr basepri=0x0 state_ptr=0 idle=0</code>（<code>verify/ch12-sleep.gdb</code>）' })

  .verify('<p>把 B 行的一次睡眠從頭停到尾：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">ch12 idle_enter: ticks=6 state_ptr_set=1\nch12 pm_state_set: state=1 basepri=0x20 primask=0 idle=0 sched_locked=0xff post_ops=1\nch12 woke: primask=1 basepri=0x0 systick_pending=1 key=0x20\nch12 pm_system_resume: primask=0 basepri=0x20 post_ops=1\nch12 step: pm_state_exit_post_ops basepri=0x20\nch12 step: sys_clock_idle_exit basepri=0x20\nch12 step: sys_clock_isr basepri=0x0 state_ptr=0 idle=0</pre><p>QEMU 只能證明順序和暫存器的值。真實晶片的省電量和醒來時間未確認；確認方法：在實體板子上用電流表量各狀態，用邏輯分析儀量喚醒到 ISR 的時間。</p>')
  .next('整個系統睡覺的部分走完了。可是系統醒著的時候，沒在用的裝置也在耗電。下一回看單一裝置怎麼自己開關。')
  .emit();
