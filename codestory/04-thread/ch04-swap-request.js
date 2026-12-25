// 第 4 回：決定換人，並把換人工作交給 PendSV
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const ENT = 'zephyr/kernel/sys/thread_entry.c';
const TAB = 'zephyr/arch/arm/core/cortex_m/thread_abort.c';
const TH = 'zephyr/kernel/thread.c';
const SCH = 'zephyr/kernel/sched.c';
const KT = 'zephyr/kernel/include/kthread.h';
const KSW = 'zephyr/kernel/include/kswap.h';
const KAF = 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h';
const EXIT = 'zephyr/arch/arm/core/cortex_m/exc_exit.c';
const SVC = 'zephyr/arch/arm/core/cortex_m/svc.S';
const SWH = 'zephyr/arch/arm/core/cortex_m/swap_helper.S';
const MK = 'zephyr/arch/arm/core/cortex_m/Kconfig';
const SWI = 'zephyr/include/zephyr/arch/arm/arm-m-switch.h';

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，main 和 idle 的堆疊在連結期就配好：main 1024 B、idle 256 B，頂端各放一塊 TLS，<code>B1</code> 沒有任何溢位保護。' +
          '到這裡，一個執行緒的身分（<code>struct k_thread</code>）、狀態（<code>thread_state</code>）、堆疊都齊了。現在讓它們動起來：看 <code>B1</code> 唯一的一次換人。')

  // ── 1 ────────────────────────────────────────────────
  .section('找出 B1 唯一的一次換人', {
    goal: '知道 B1 在哪一行程式、因為什麼原因第一次把 CPU 從一個執行緒換給另一個。',
    problem: '<code>B1</code> 只有 main 和 idle。main 不睡覺、不等東西，印完 Hello World 就返回。那 CPU 什麼時候會離開 main？' +
      '答案藏在 Ch3 看過的共用入口 <code>z_thread_entry</code>：它呼叫完執行緒的函式之後，還有一行。' })
  .code({
    file: ENT, fn: 'FUNC_NORETURN void z_thread_entry(', from: 'entry(p1, p2, p3);', to: 'k_thread_abort(k_current_get());',
    focus: {
      call:  { has: 'entry(p1, p2, p3);', refs: ['c-entry'] },
      abort: { has: 'k_thread_abort(k_current_get());', refs: ['c-abort'] },
    },
  })
  .p(`${r('c-entry', '<code>entry</code>')} 對 main 執行緒來說就是 <code>bg_thread_main</code>，它呼叫 <code>main()</code>。<code>main()</code> 返回、<code>bg_thread_main</code> 也返回之後，` +
     `${r('c-abort', '<code>k_thread_abort(k_current_get())</code>')} 讓執行緒<b>結束自己</b>。一個結束的執行緒當然不能再佔著 CPU，所以這裡一定要換人。`)
  .p('我們在 GDB 停在 <code>z_thread_halt</code>，用 <code>bt</code> 看呼叫鏈：')
  .fig({
    type: 'chain', id: 'bt', title: 'GDB bt：停在 z_thread_halt 時',
    items: [
      { id: 'c-entry', fn: 'z_thread_entry(entry=bg_thread_main)', file: 'kernel/sys/thread_entry.c', depth: 0, note: 'main 執行緒的共用入口' },
      { id: 'c-abort', fn: 'k_thread_abort(k_current_get())', depth: 1, note: 'bg_thread_main 已返回' },
      { id: 'c-impl', fn: 'z_impl_k_thread_abort()', file: 'arch/arm/core/cortex_m/thread_abort.c', depth: 2, note: 'Cortex-M 自己的版本' },
      { id: 'c-ab', fn: 'z_thread_abort()', file: 'kernel/thread.c', depth: 3 },
      { id: 'c-halt', fn: 'z_thread_halt(thread=&z_main_thread, terminate=true)', file: 'kernel/sched.c', depth: 4, cls: 'hot' },
    ],
    caption: '由上往下是呼叫順序（與 GDB bt 由下往上的編號相反）：從共用外殼 z_thread_entry 出發，第 5 層進入排程器的 z_thread_halt。',
  })
  .p('中間的 <code>z_impl_k_thread_abort</code> 是 Cortex-M 自己提供的版本（<code>B1</code> 有 <code>CONFIG_ARCH_HAS_THREAD_ABORT=y</code>）。它只多處理「在中斷裡 abort 目前執行緒」的情況；main 不在中斷裡，所以直接呼叫通用的 <code>z_thread_abort</code>。',
     { cite: [TAB, 'z_thread_abort(thread);'] })
  .conclude('B1 唯一的一次換人發生在 main() 返回之後：z_thread_entry 呼叫 k_thread_abort 結束 main 執行緒，一路走到 z_thread_halt。',
    { proof: '停在 <code>z_thread_halt</code>：<code>bt</code> 顯示 <code>#4 z_thread_entry (entry=0xd05 &lt;bg_thread_main&gt;)</code>；<code>thread=0x200000d0</code>（<code>z_main_thread</code>）、<code>terminate=true</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('先決定下一個是誰', {
    goal: '真正換人之前，下一個要跑的執行緒已經寫在一個固定的位置。',
    problem: '換人分兩件事：決定換給誰，以及實際搬暫存器。搬暫存器的程式在 PendSV 裡，用組語寫，越短越好。' +
      '如果讓組語自己去 ready queue 挑人，它就得懂排程規則。比較好的分工是：C 程式先挑好，<b>寫在一個固定的位置</b>，組語只要讀那一格。' })
  .p('第 2 回看過 <code>halt_thread</code> 把 main 標成 DEAD 並移出佇列。它接著呼叫 <code>update_cache(1)</code>：',
     { cite: [SCH, 'update_cache(1);', 672] })
  .code({
    file: SCH, fn: 'static ALWAYS_INLINE void update_cache(int preempt_ok)', near: 76,
    skip: [['There is no ready queue cache on SMP', 'z_smp_swap_ok_set(preempt_ok);']],
    focus: {
      next:  { has: 'struct k_thread *thread = next_up();', refs: ['q-cache'] },
      ok:    { has: 'if (should_preempt(thread, preempt_ok)) {' },
      set:   { has: '_kernel.ready_q.cache = thread;', refs: ['q-cache'] },
      keep:  { has: '_kernel.ready_q.cache = _current;' },
    },
  })
  .p(`<code>next_up()</code> 從 ready queue 挑最好的（<code>B1</code> 單核，沒有開 <code>CONFIG_SMP</code>，所以走這段 <code>#else</code>）；main 剛被移出，佇列空了，所以它回傳 idle（第 2 回第 5 節）。` +
     `<code>should_preempt</code> 的第一個判斷是「<code>preempt_ok</code> 不是 0 就換」，這裡傳的是 1，所以 ${r('q-cache', '<code>_kernel.ready_q.cache</code>')} 被改成 idle。`,
     { cite: [KT, 'if (preempt_ok != 0) {'] })
  .p('這一格 <code>ready_q.cache</code> 就是 C 和組語之間的約定：第 6 回會看到，PendSV 只讀它，不碰 ready queue。')
  .fig({
    type: 'struct', id: 'kern', name: '_kernel（0x2000021c）裡的兩格',
    fields: [
      { id: 'q-cur', name: 'cpus[0].current', type: 'struct k_thread *', val: '0x200000d0', note: 'offset 8 · 還是 main' },
      { id: 'q-cache', name: 'ready_q.cache', type: 'struct k_thread *', val: '0x200000d0 → 0x20000050', note: 'offset 20 · main → idle', cls: 'hot' },
    ],
    caption: 'current 是「現在在跑的」，cache 是「下一個該跑的」。兩者不同，就表示要換人。offset 來自 PendSV 的組語（ldr [r1, #8]、ldr [r1, #20]）。',
  })
  .conclude('update_cache 把下一個要跑的執行緒寫進 _kernel.ready_q.cache；main 結束時，它從 main 變成 idle，current 仍是 main。',
    { proof: '停在 <code>main</code>：<code>p/x _kernel.ready_q.cache</code> → <code>0x200000d0</code>；到 <code>arch_swap</code> 時 → <code>0x20000050</code>（idle），<code>current</code> 仍是 <code>0x200000d0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('只在目前執行緒自己讓出時才同步換人', {
    goal: '從 C 程式走到 Cortex-M 專屬的換人函式，中間每一層只做必要的判斷。',
    problem: '<code>z_thread_halt</code> 可以停掉任何執行緒，不一定是自己。停掉別人時不必換人；停掉自己而且不在中斷裡時，才必須馬上換。' +
      '另外，Zephyr 有兩套換人機制（<code>USE_SWITCH</code> 和舊的 <code>arch_swap</code>），要看 <code>B1</code> 走哪一套。' })
  .code({
    file: SCH, fn: 'void z_thread_halt(struct k_thread *thread, k_spinlock_key_t key,',
    title: 'z_thread_halt（節錄）',
    from: 'halt_thread(thread, terminate ? _THREAD_DEAD : _THREAD_SUSPENDED, &key);', to: '__ASSERT(!terminate, "aborted _current back from dead");',
    focus: {
      halt: { has: 'halt_thread(thread, terminate ? _THREAD_DEAD : _THREAD_SUSPENDED, &key);' },
      me:   { has: 'if ((thread == _current) && !arch_is_in_isr()) {' },
      ess:  { has: 'if (z_is_thread_essential(thread)) {', refs: ['k-ess'] },
      pan:  { has: 'k_panic();', near: 188, refs: ['k-ess'] },
      swap: { has: 'z_swap_locked(key);', refs: ['k-swap'] },
    },
  })
  .p(`main 停掉的是自己，也不在中斷裡，所以進入 <code>if</code>。先檢查 ${r('k-ess', '<code>K_ESSENTIAL</code>')}：必要的執行緒不准結束，否則 <code>k_panic()</code>。` +
     'main 建立時帶著 <code>K_ESSENTIAL</code>，但 <code>bg_thread_main</code> 在 <code>main()</code> 返回後已把它清掉，所以這裡過關。接著 <code>z_swap_locked</code>。',
     { cite: ['zephyr/kernel/init.c', 'z_thread_essential_clear(&z_main_thread);'] })
  .p('<code>z_swap_locked</code> 呼叫 <code>z_swap</code>。<code>kswap.h</code> 裡 <code>z_swap</code> 有兩個版本，看 <code>CONFIG_USE_SWITCH</code>：')
  .code({
    file: KSW, fn: 'static ALWAYS_INLINE int z_swap(struct k_spinlock *lock, k_spinlock_key_t key)', near: 106,
    focus: {
      rel: { has: 'k_spin_release(lock);' },
      irq: { has: 'return z_swap_irqlock(key.key);', refs: ['k-swap'] },
    },
  })
  .p(`<code>B1</code> 沒開 <code>USE_SWITCH</code>，用的是這個版本：放掉保護排程器的鎖（spinlock，Ch7 第 2 回細講；<code>B1</code> 單核，這一步沒有作用），再呼叫 ${r('k-swap', '<code>z_swap_irqlock</code>')}，它最後呼叫 <code>arch_swap(key)</code>。` +
     '<code>key</code> 是鎖中斷之前的 BASEPRI 值，下一節會用到。',
     { cite: [[KSW, 'The k_spin_release() call is just for validation'], [KSW, 'ret = arch_swap(key);']] })
  .fig({
    type: 'chain', id: 'down', title: '從 z_thread_halt 到 arch_swap（B1）',
    items: [
      { id: 'k-halt', fn: 'z_thread_halt()', file: 'kernel/sched.c', depth: 0 },
      { id: 'k-ess', fn: 'z_is_thread_essential() → false', depth: 1, note: 'K_ESSENTIAL 已清掉', cls: 'ok' },
      { id: 'k-swap', fn: 'z_swap_locked() → z_swap() → z_swap_irqlock()', file: 'kernel/include/kswap.h', depth: 1 },
      { id: 'k-arch', fn: 'arch_swap(key=0)', file: 'arch/arm/include/cortex_m/kernel_arch_func.h', depth: 2, cls: 'hot' },
    ],
    caption: '確認不是 K_ESSENTIAL 之後，三層薄包裝把中斷鎖 key 一路傳進 Cortex-M 的 arch_swap。',
  })
  .aside('一般資料說 Cortex-M 用 PendSV 換人，這在 <code>B1</code> 成立；但 Cortex-M 其實也支援 <code>USE_SWITCH</code>（<code>arch/arm/core/cortex_m/Kconfig</code>），那時換人走 <code>arm-m-switch.c</code>，<code>z_swap</code> 改走 <code>do_swap</code> → <code>z_swap_switch</code>。<code>B1</code> 只有 <code>USE_SWITCH_SUPPORTED=y</code>，沒有 <code>USE_SWITCH=y</code>。',
     { kind: 'warn', title: '和一般說法不同' })
  .conclude('main 停掉的是自己，所以 z_thread_halt 檢查 K_ESSENTIAL 後呼叫 z_swap_locked；B1 沒開 USE_SWITCH，一路走到 arch_swap(key)。',
    { proof: 'objdump：<code>z_thread_halt</code> <code>0x12c4</code> <code>bl z_swap_irqlock</code>；GDB 停在 <code>0xfc6</code> 顯示 <code>arch_swap (key=key@entry=0)</code>；<code>z_main_thread.base.user_options</code> → <code>0x0</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把搬暫存器的工作交給 PendSV', {
    goal: 'main 留下兩個值，然後請求 PendSV 例外，讓它來搬暫存器。',
    problem: '換人要存 r4–r11 和 PSP，再載入另一組。如果在 C 函式裡直接改 PSP，函式自己的堆疊就會被換掉，接下來的指令會出錯。' +
      'Cortex-M 有一個專門的例外 PendSV：軟體寫一個位元就能「掛號」，等目前沒有更重要的事時，它才進來。進入例外時，硬體會先自動存一半暫存器。' +
      '所以 C 程式只要記下兩個值、掛號 PendSV、打開中斷就好。' })
  .code({
    file: KAF, fn: 'static ALWAYS_INLINE int arch_swap(unsigned int key)',
    focus: {
      key:  { has: '_current->arch.basepri = key;', refs: ['a-bp'] },
      ret:  { has: '_current->arch.swap_return_value = -EAGAIN;', refs: ['a-ret'] },
      pend: { has: 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;', refs: ['a-icsr'] },
      un:   { has: 'irq_unlock(0);', refs: ['a-base'] },
      isb:  { has: '__ISB();' },
      back: { has: 'return _current->arch.swap_return_value;', refs: ['a-ret'] },
    },
  })
  .p(`一行一行看。第一，把 ${r('a-bp', '<code>key</code>')} 存進 main 的 <code>arch.basepri</code>：記住 main「被換下前，中斷原本是開還是關」。main 在 <code>z_thread_abort</code> 上鎖之前 BASEPRI 是 0，這個 <code>key</code> 一路傳進來，所以存 0。`,
     { cite: [TH, 'z_thread_halt(thread, key, true);'] })
  .p(`第二，先把 ${r('a-ret', '<code>swap_return_value</code>')} 設成 <code>-EAGAIN</code>。這是預設的回傳值；如果之後有人把它叫醒並給了結果，會改寫這一格（第 6 回）。`)
  .p(`第三，寫 ${r('a-icsr', 'ICSR 的 PENDSVSET 位元')}：掛號 PendSV。ICSR 是 SCB 裡的中斷控制暫存器，這個位元只能寫 1，寫 0 的其他位元不受影響。` +
     `但此刻 ${r('a-base', 'BASEPRI 是 0x20')}，而 Ch3 第 2 回把 PendSV 設成最低優先級，所以 PendSV 被擋著，<b>只掛號、還沒進來</b>。`)
  .p(`第四，<code>irq_unlock(0)</code> 把 ${r('a-base', 'BASEPRI 寫成 0')}，擋板拿掉，PendSV 馬上進來。<code>__ISB()</code> 的註解說明了原因：確保 PendSV 在這裡就被處理，而不是晚幾條指令，否則最後一行會讀到過期的 <code>-EAGAIN</code>。`)
  .fig({
    type: 'struct', id: 'swap', name: 'arch_swap 執行中的值（GDB）',
    fields: [
      { id: 'a-bp', name: 'z_main_thread.arch.basepri', val: '0x0', note: '寫入 key' },
      { id: 'a-ret', name: 'z_main_thread.arch.swap_return_value', val: '-11', note: '-EAGAIN' },
      { id: 'a-icsr', name: 'ICSR（0xE000ED04）', val: '0x800 → 0x1000e800 → 0x80e', note: '寫入前 → 寫入後 → 進入 PendSV 時', cls: 'hot' },
      { id: 'a-base', name: 'BASEPRI', val: '0x20 → 0x0', note: 'irq_unlock(0) 之後 PendSV 才進得來' },
    ],
    caption: 'ICSR 的低 9 位是 VECTACTIVE：目前正在處理的例外編號。14 就是 PendSV。',
  })
  .p('把這幾條指令排成時間軸，就看得出「掛號」和「進來」是兩件事。位址來自 objdump：')
  .fig({
    type: 'table', id: 'tl', title: '從掛號到進來：每條指令執行完之後的狀態（B1）',
    cols: ['剛執行完', 'BASEPRI', 'PENDSVSET', '正在跑', 'PSP'],
    rows: [
      { cells: ['寫 ICSR 之前（停在 <code>0xfc6</code>）', '<code>0x20</code>', '0', 'main', '<code>0x20001018</code>'] },
      { cells: ['<code>0xfc6</code> 寫 ICSR：掛號', '<code>0x20</code>', '1', 'main（PendSV 被擋著）', '<code>0x20001018</code>'] },
      { cells: ['<code>0xfca</code> 寫 BASEPRI：拿掉擋板', '<code>0x0</code>', '1', 'main，下一條是 <code>0xfce</code> <code>isb</code>', '<code>0x20001018</code>'] },
      { cells: ['硬體進入例外（停在 <code>0x808</code>）', '<code>0x0</code>', '0', 'PendSV', '<code>0x20000ff8</code>'], cls: 'hot' },
    ],
    caption: '掛號發生在第 2 列，進來發生在第 4 列。第 3 列沒有停下來量，是由指令和前後兩列推得的。',
  })
  .p('接下來要用到一個名詞。Cortex-M 有兩種執行模式：跑一般程式時是<b>執行緒模式</b>（thread mode），處理例外和中斷時是 <b>handler 模式</b>。main 在執行緒模式，PendSV 在 handler 模式。',
     { cite: ['zephyr/arch/arm/include/cortex_m/exception.h', '#define EXC_RETURN_MODE_HANDLER'] })
  .p(`ICSR 的 3 個值可以一個欄位一個欄位拆開看。寫入前 <code>0x800</code> 只有 bit 11（RETTOBASE），它只在 handler 模式有意義，這裡可以忽略。` +
     `寫入後 <code>0x1000e800</code>：bit 28（PENDSVSET）變 1，VECTPENDING（bit 12–20）= 14，表示 PendSV 在排隊，但 BASEPRI 還擋著。` +
     `進入 PendSV 時 <code>0x80e</code>：VECTACTIVE = 14，bit 28 回到 0。<b>掛號位元是硬體在進入例外時清掉的</b>，第 6 回會再用到這一點。`,
     { cite: [['modules/hal/cmsis_6/CMSIS/Core/Include/core_cm3.h', '#define SCB_ICSR_PENDSVSET_Pos             28U'], ['modules/hal/cmsis_6/CMSIS/Core/Include/core_cm3.h', '#define SCB_ICSR_VECTPENDING_Pos           12U']] })
  .p('PendSV 真的在 <code>__ISB()</code> 那裡進來的嗎？進入 PendSV 時，硬體把被打斷的位址存在 main 堆疊上的 frame 裡，我們讀出來是 <code>0xfce</code>，正是 <code>z_swap_irqlock</code> 裡 <code>isb</code> 那條指令。')
  .aside('objdump <code>z_swap_irqlock</code>：<code>0xfc6</code> <code>str r1, [r2, #4]</code>（寫 ICSR）、<code>0xfca</code> <code>msr BASEPRI, r2</code>（r2=0）、<code>0xfce</code> <code>isb sy</code>、<code>0xfd2</code> 之後讀 <code>swap_return_value</code>。' +
     '<code>arch_swap</code> 和 <code>z_swap_irqlock</code> 都被內聯成這一個函式。', { kind: 'deep' })
  .aside('用 <code>west build -t debugserver</code> 停在 <code>0xfca</code> 再繼續，會先進 SysTick（<code>sys_clock_isr</code>），PendSV 才接著進來。中途不停、直接跑到 PendSV 入口，則 PendSV 先進來。這是 QEMU 的時鐘設定造成的，不是核心的行為。' +
     '<br><code>west</code> 啟動 QEMU 時帶了 <code>-icount shift=6,align=off,sleep=off</code>。用這組參數停在 <code>0xfca</code>，SysTick 的計數值已經剩不到 2，馬上到期。改成 <code>sleep=on</code> 或拿掉 <code>-icount</code>，計數值還很大，繼續之後是 PendSV 先進來。' +
     '<br>停住的期間時間沒有在走：三種設定都停 2 秒再讀，計數值都沒變。所以時間是在停下來之前就跳到計時器到期點。未確認 QEMU 內部在哪一步跳；確認方法是讀 QEMU 原始碼處理 <code>sleep=off</code> 的部分。量測在 <code>verify/ch04-icount.gdb</code>、<code>ch04-icount-on.gdb</code>、<code>ch04-noicount.gdb</code>。', { kind: 'note', title: '用 GDB 量的時候' })
  .conclude('arch_swap 存下 BASEPRI key 和 -EAGAIN，寫 ICSR 掛號 PendSV，BASEPRI 一歸 0，PendSV 就在 isb 那條指令進來。',
    { proof: '<code>0xfc6</code> 時 <code>arch.basepri</code>=<code>0x0</code>、<code>swap_return_value</code>=-11、BASEPRI=<code>0x20</code>；進入 <code>z_arm_pendsv</code> 時 ICSR=<code>0x80e</code>，main 堆疊上 frame 的 pc=<code>0xfce</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('分清楚 PendSV 和 SVC 各管什麼', {
    goal: '知道在 B1 裡，還有誰會掛號 PendSV，而 SVC 例外又用在哪裡。',
    problem: '上一節是執行緒<b>自己</b>讓出 CPU。但更常見的是被搶：一個中斷叫醒了更高優先級的執行緒，中斷結束時就該換人。' +
      '中斷處理函式不適合當場搬暫存器。它是一般 C 函式，執行到一半時，可能已經把被打斷執行緒的 r4–r11 推進自己的堆疊、拿這幾個暫存器做別的事，要等它返回才確定還原；它底下還可能壓著別的中斷處理函式。所以它也只掛號，讓 PendSV 之後再搬。另外，很多 RTOS 用 SVC 例外切換到第一個執行緒，Zephyr 呢？' })
  .p('中斷結束時，核心在 <code>z_arm_exc_exit</code> 做同樣的檢查：')
  .code({
    file: EXIT, fn: 'Z_GENERIC_SECTION(.text._HandlerModeExit) void z_arm_exc_exit(void)',
    focus: {
      cmp:  { has: 'if (_kernel.ready_q.cache != _kernel.cpus->current) {', refs: ['v-isr'] },
      pend: { has: 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;', refs: ['v-isr'] },
    },
  })
  .p(`它比較第 2 節那兩格：${r('v-isr', '<code>cache</code> 和 <code>current</code> 不同，就掛號 PendSV')}。中斷返回後，若沒有其他中斷要處理，PendSV 就接著進來換人。` +
     '所以 PendSV 是<b>唯一</b>搬暫存器的地方，不論換人是執行緒自己讓出，還是被中斷搶走。<code>swap_helper.S</code> 開頭的註解也這樣說。',
     { cite: [SWH, 'The PendSV exception is the only execution context in the system that can'] })
  .p('「等中斷處理函式返回，r4–r11 才確定還原」這個限制，原始碼的註解也有寫。那段註解屬於另一套換人機制 <code>USE_SWITCH</code> 的函式，<code>B1</code> 不會呼叫它，但限制相同。',
     { cite: [SWI, 'arm_m_exc_exit().  By running after the ISR return, it'] })
  .p('被中斷搶走時，暫存器分別在哪裡？和 main 這次比，只有開頭不同：')
  .fig({
    type: 'table', id: 'pre', title: '自己讓出 vs 被中斷搶走',
    cols: ['時間點', '自己讓出（main 這次）', '被中斷搶走'],
    rows: [
      { cells: ['誰掛號', '<code>arch_swap</code>，在執行緒模式', '<code>z_arm_exc_exit</code>，在 handler 模式'] },
      { cells: ['硬體什麼時候推 8 格到執行緒的堆疊', '進入 PendSV 時', '中斷進來時就推了；PendSV 接著進來，用的是同一份'], cls: 'hot' },
      { cells: ['frame 裡的 pc', '<code>arch_swap</code> 的 <code>isb</code>', '被打斷的位置，可能是任何一條指令'] },
      { cells: ['PendSV 進來時的 r4–r11', '還在 CPU 裡', '一樣還在 CPU 裡：中斷處理函式返回前已還原'] },
    ],
    caption: '後面 PendSV 的存和載完全相同。右欄是依原始碼和 ARMv7-M 的例外規則推得，B1 這次沒有發生。',
  })
  .p('SVC 呢？<code>svc.S</code> 的註解列出它的三種用途：<code>irq_offload</code>（測試框架把一個函式丟進軟體觸發的中斷環境裡執行的機制）、核心執行期例外（<code>k_panic</code>、<code>k_oops</code>）、userspace 的系統呼叫。換人不在其中。',
     { cite: [SVC, '* The service call (svc) is used in the following occasions:'] })
  .fig({
    type: 'table', id: 'cmp', title: 'B1 裡 PendSV 與 SVC 的分工',
    cols: ['', '誰觸發', 'B1 有沒有發生'],
    rows: [
      { id: 'v-self', cells: ['PendSV：自己讓出', '<code>arch_swap</code> 寫 ICSR', '有：main 結束時一次'], cls: 'hot' },
      { id: 'v-isr', cells: ['PendSV：被中斷搶', '<code>z_arm_exc_exit</code> 寫 ICSR', '這次執行沒有（只有 main 和 idle）'] },
      { id: 'v-svc', cells: ['SVC #2：panic / oops', '<code>k_panic()</code> 編譯成 <code>svc 2</code>', '沒有（沒有 panic）'], cls: 'dim' },
      { id: 'v-svc3', cells: ['SVC #1 / #3', 'irq_offload / 系統呼叫', '不存在：<code>B1</code> 沒開 <code>IRQ_OFFLOAD</code>、<code>USERSPACE</code>'], cls: 'dim' },
    ],
    caption: '第一個執行緒（main）也不是用 SVC 啟動的：Ch3 第 4 回看過，arch_switch_to_main_thread 直接設 PSP，再用 bx 跳進去。',
  })
  .aside('上一節 <code>z_thread_halt</code> 裡的 <code>k_panic()</code> 就是一個例子。objdump 顯示它被編譯成內聯的 <code>0x12b6</code> <code>svc 2</code>：<code>svc</code> 指令的低位元組就是服務編號，<code>z_arm_svc</code> 從被打斷的 pc 往前 2 B 讀出它。',
     { kind: 'deep' })
  .conclude('B1 只有 PendSV 會搬暫存器：執行緒自己讓出時由 arch_swap 掛號，被中斷搶時由 z_arm_exc_exit 掛號；SVC 在 B1 只用於 k_panic、k_oops。',
    { proof: '<code>B1</code> 的 <code>.config</code> 沒有 <code>IRQ_OFFLOAD</code>、<code>USERSPACE</code>；objdump：<code>z_thread_halt</code> <code>0x12b6</code> <code>svc 2</code>；從開機到 idle 開始執行，<code>z_arm_pendsv</code> 的中斷點只觸發 1 次' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>arch_swap</code> 寫 ICSR 前（<code>0xfc6</code>）和 <code>z_arm_pendsv</code> 第一行，對照本回的完成狀態：</p>' +
    '<ol><li><code>p/x z_main_thread.base.thread_state</code> → <code>0x8</code>（DEAD）。</li>' +
    '<li><code>p/x _kernel.ready_q.cache</code> → <code>0x20000050</code>（idle），<code>_kernel.cpus[0].current</code> 仍是 <code>0x200000d0</code>（main）。</li>' +
    '<li><code>z_main_thread.arch.basepri</code> → <code>0x0</code>，<code>swap_return_value</code> → -11。</li>' +
    '<li>進入 <code>z_arm_pendsv</code>：ICSR=<code>0x80e</code>（正在處理 PendSV），BASEPRI=<code>0x0</code>。</li>' +
    '<li>main 堆疊上的 frame 記錄被打斷在 <code>pc=0xfce</code>（<code>isb</code>）。</li></ol>' +
    '<p><b>C 程式選好了 idle、請求了 PendSV；PendSV 已經進來了。</b></p>')
  .next('PendSV 進來的那一刻，main 的暫存器正處在一半被存、一半還在 CPU 上的狀態：硬體已經推了 8 個到 main 的堆疊，r4–r11 還在 CPU 裡。' +
        '下一回逐條看 <code>z_arm_pendsv</code> 的前半段，看這些暫存器分別落在哪裡。')
  .emit();
