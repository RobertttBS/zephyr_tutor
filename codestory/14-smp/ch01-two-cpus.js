// 第 1 回：兩個 CPU，各記各的帳
const { P, r, APP, KS, SMP, INIT, INL, PREP, ASMP } = require('./lib');

P.chapter({ series: __dirname + '/series.json', n: 1 })
  // ── 1 ────────────────────────────────────────────────
  .section('確認兩個 CPU 真的同時在跑', {
    goal: '看到同一個程式裡，兩個執行緒分別由兩個 CPU 執行。',
    problem: '前面各章的板子只有一個 CPU，任何時刻只有一個執行緒在跑。<b>SMP</b>（symmetric multiprocessing，對稱多處理）是指幾個相同的 CPU 共用同一份記憶體、跑同一個核心。先確認手上的 build 真的有兩個 CPU 在工作，後面的問題才有意義。' })
  .p('Zephyr 內建的 <code>samples/synchronization</code> 有兩個執行緒輪流印招呼。用雙核的板子名稱建置（<code>qemu_cortex_a53/qemu_cortex_a53/smp</code>，本教材叫 <code>B4</code>），輸出多了「哪個 CPU」：')
  .fig({
    type: 'table', id: 'out', title: 'B4 在 QEMU 上的序列埠輸出（前幾行）',
    cols: ['輸出', '說明'],
    rows: [
      { id: 'o1', cells: ['<code>Secondary CPU core 1 (MPID:0x1) is up</code>', 'CPU1 開機完成'] },
      { id: 'o2', cells: ['<code>thread_a: Hello World from cpu 0 on qemu_cortex_a53!</code>', '<code>thread_a</code> 這次在 CPU0'], cls: 'hot' },
      { id: 'o3', cells: ['<code>thread_b: Hello World from cpu 1 on qemu_cortex_a53!</code>', '<code>thread_b</code> 這次在 CPU1'], cls: 'hot' },
    ],
    caption: '多核的執行順序每次可能不同。這裡列的是一次實際輸出，不保證每次都是這個配對。',
  })
  .p('CPU 的編號從 0 開始。開機一定從 CPU0 開始，其他 CPU 稱為 secondary CPU，由 CPU0 叫起來（第 4 節）。這個版本的 build 設定是 <code>CONFIG_SMP=y</code>、<code>CONFIG_MP_MAX_NUM_CPUS=2</code>。')
  .conclude('雙核 build 裡，兩個執行緒可以分別在 cpu 0 和 cpu 1 上執行。',
    { proof: '<code>west build -d build-smp -t run</code> 印出 <code>thread_a: Hello World from cpu 0</code> 和 <code>thread_b: Hello World from cpu 1</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('把屬於單一 CPU 的資料分開放', {
    goal: '知道核心在哪裡記住「CPU0 正在跑誰」和「CPU1 正在跑誰」。',
    problem: '單核時，核心只要一個「目前的執行緒」變數。兩個 CPU 各跑各的執行緒，同一個變數裝不下兩個答案。中斷的巢狀層數、中斷用的堆疊、沒事做時跑的 idle 執行緒，也都是一個 CPU 一份。' })
  .p('核心把這些欄位包成一個 <code>struct _cpu</code>，每個 CPU 一個：')
  .code({
    file: KS, fn: 'struct _cpu {', title: 'struct _cpu（節錄）',
    to: 'uint8_t swap_ok;',
    skip: [['#ifdef CONFIG_SCHED_CPU_MASK_PIN_ONLY', '#endif'], ['#if (CONFIG_NUM_METAIRQ_PRIORITIES > 0)', '#endif'], ['#if defined(CONFIG_FPU_SHARING)', '#endif']],
    focus: {
      nested: { has: 'uint32_t nested;', refs: ['c-nest0', 'c-nest1'] },
      stack: { has: 'char *irq_stack;', refs: ['c-stk0', 'c-stk1'] },
      cur: { has: 'struct k_thread *current;', refs: ['c-cur0', 'c-cur1'] },
      idle: { has: 'struct k_thread *idle_thread;', refs: ['c-idle0', 'c-idle1'] },
      id: { has: 'uint8_t id;', refs: ['c-id0', 'c-id1'] },
      swap: { has: 'uint8_t swap_ok;', refs: ['c-swap0', 'c-swap1'] },
    },
  })
  .p(`${r('c-cur0', '<code>current</code>')} 就是「這個 CPU 正在跑誰」。${r('c-swap0', '<code>swap_ok</code>')} 是「下一次挑人時，允不允許把目前的執行緒換下」，第 5 回會用到。所有 CPU 的格子排成一個陣列，放在全域的 <code>_kernel</code> 裡：`)
  .code({
    file: KS, fn: 'struct z_kernel {', title: 'struct z_kernel 的開頭',
    to: 'struct _ready_q ready_q;',
    skip: [['#ifdef CONFIG_PM', '#endif'], ['/*', '*/']],
    focus: { cpus: { has: 'struct _cpu cpus[CONFIG_MP_MAX_NUM_CPUS];', refs: ['c-cur0', 'c-cur1'] } },
  })
  .fig({
    type: 'struct', id: 'cpus', structs: [
      { name: '_kernel.cpus[0]', fields: [
        { id: 'c-nest0', name: 'nested', val: '0' }, { id: 'c-stk0', name: 'irq_stack', val: 'CPU0 的中斷堆疊' },
        { id: 'c-cur0', name: 'current', val: 'low', cls: 'hot' }, { id: 'c-idle0', name: 'idle_thread', val: 'idle 00' },
        { id: 'c-id0', name: 'id', val: '0' }, { id: 'c-swap0', name: 'swap_ok', val: '第 5 回用到' }] },
      { name: '_kernel.cpus[1]', fields: [
        { id: 'c-nest1', name: 'nested', val: '0' }, { id: 'c-stk1', name: 'irq_stack', val: 'CPU1 的中斷堆疊' },
        { id: 'c-cur1', name: 'current', val: 'waker', cls: 'hot' }, { id: 'c-idle1', name: 'idle_thread', val: 'idle 01' },
        { id: 'c-id1', name: 'id', val: '1' }, { id: 'c-swap1', name: 'swap_ok', val: '第 5 回用到' }] },
    ],
    caption: 'nested、current、idle_thread、id 是 waker 正要叫醒別人那一刻的 GDB 實測值。兩格的 current 不同。',
  })
  .p('每一格在 B17 佔 128 B。結構後面的 <code>Z_DCACHE_ALIGN_SMP_CPU</code> 讓它對齊快取線，原始碼註解說明這個填充是為了避免 false sharing：兩個 CPU 改不同的資料，卻因為落在同一條快取線而互相拖慢。',
    { cite: [KS, '/* CPU records in coherent memory do not need padding to avoid false sharing. */'] })
  .conclude('每個 CPU 在 _kernel.cpus[] 有自己的一格，裡面的 current、idle_thread、nested 互不相干。',
    { proof: 'GDB：<code>cpus[0].current=low</code>、<code>cpus[1].current=waker</code>，idle 分別是 <code>idle 00</code>、<code>idle 01</code>，兩格相距 128 B（<code>verify/ch14-percpu.gdb64</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓程式找到自己那一格', {
    goal: '知道一段兩個 CPU 共用的程式，怎麼分辨自己正在哪個 CPU 上跑。',
    problem: 'CPU0 和 CPU1 執行的是同一份機器碼。程式裡不能寫死「讀 <code>cpus[0]</code>」。需要一個「問了就知道我是誰」的東西，而且要快，因為每次中斷都會問。' })
  .p('AArch64 的每個 CPU 有一組自己的<b>系統暫存器</b>（不是一般的 x0–x30，要用 <code>mrs</code> 指令讀、<code>msr</code> 指令寫）。其中 <code>tpidrro_el0</code> 本身沒有固定用途，讓作業系統放自己想放的值。Zephyr 在 CPU0 開機時放入 <code>cpus[0]</code> 的位址：')
  .code({
    file: PREP, fn: 'FUNC_NORETURN void z_prep_c(void)', from: 'soc_prep_hook();', to: 'arch_bss_zero();',
    focus: { w: { has: 'write_tpidrro_el0((uintptr_t)&_kernel.cpus[0]);', refs: ['t-0'] } },
  })
  .p('CPU1 走自己的入口 <code>arch_secondary_cpu_init</code>，做同樣的事，只是放的是 <code>cpus[1]</code>：')
  .code({
    file: ASMP, fn: 'FUNC_NORETURN void arch_secondary_cpu_init(void)', from: 'int cpu_num = arm64_cpu_boot_params.cpu_num;', to: 'write_tpidrro_el0((uintptr_t)&_kernel.cpus[cpu_num]);',
    focus: { w: { has: 'write_tpidrro_el0((uintptr_t)&_kernel.cpus[cpu_num]);', refs: ['t-1'] } },
  })
  .p('之後「我是誰」只要讀這個暫存器：')
  .code({
    file: INL, fn: 'static ALWAYS_INLINE _cpu_t *arch_curr_cpu(void)',
    focus: { rd: { has: 'return (_cpu_t *)(read_tpidrro_el0() & TPIDRROEL0_CURR_CPU);', refs: ['t-0', 't-1'] } },
    note: '<code>&amp;</code> 是把暫存器裡同時存放的其他小欄位濾掉，只留位址。',
  })
  .fig({
    type: 'flow', id: 'tp', nodes: [
      { id: 't-c0', label: 'CPU0', sub: 'tpidrro_el0', kind: 'hw', col: 0, row: 0 },
      { id: 't-c1', label: 'CPU1', sub: 'tpidrro_el0', kind: 'hw', col: 1, row: 0 },
      { id: 't-0', label: 'cpus[0]', sub: '_kernel', kind: 'mem', col: 0, row: 1 },
      { id: 't-1', label: 'cpus[1]', sub: '_kernel', kind: 'mem', col: 1, row: 1 },
    ],
    edges: [{ from: 't-c0', to: 't-0', kind: 'data' }, { from: 't-c1', to: 't-1', kind: 'data' }],
    caption: '兩顆 CPU 執行同一條 mrs 指令，各自讀到自己那一格的位址。',
  })
  .aside('核心裡常寫的 <code>_current_cpu</code> 是 <code>arch_curr_cpu()</code> 加一個檢查：呼叫端必須處在「不會被搬到別的 CPU」的狀態（例如中斷關著）。否則剛讀到位址就被換到另一個 CPU，拿到的是別人的格子。', { kind: 'deep', title: '進階（可跳過）：_current_cpu 為什麼要求關中斷' })
  .conclude('每個 CPU 的 tpidrro_el0 指向自己的 _kernel.cpus[] 格子，arch_curr_cpu() 讀它就知道自己是誰。',
    { proof: 'GDB 分別在 CPU0、CPU1 上讀 <code>$TPIDRRO_EL0</code>，位址部分等於 <code>&amp;_kernel.cpus[0]</code>、<code>&amp;_kernel.cpus[1]</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把第二個 CPU 叫起來', {
    goal: '知道 CPU1 什麼時候開始參與排程。',
    problem: '開機時只有 CPU0 在執行。CPU1 需要自己的堆疊、自己的 idle 執行緒和 <code>cpus[1]</code> 這一格，這些都準備好之前，不能讓它挑執行緒來跑。' })
  .p('CPU0 在呼叫 <code>main</code> 之前執行 <code>z_smp_init</code>：')
  .code({
    file: SMP, fn: 'void z_smp_init(void)',
    skip: [['/*', '*/'], ['/* Let loose', '*/']],
    focus: {
      clr: { has: '(void)atomic_clear(&cpu_start_flag);', refs: ['b-wait'] },
      init: { has: 'z_init_cpu(i);', refs: ['b-init'] },
      start: { has: 'start_cpu(i, NULL);', refs: ['b-on'] },
      go: { has: '(void)atomic_set(&cpu_start_flag, 1);', refs: ['b-go'] },
    },
  })
  .p(`${r('b-init', '<code>z_init_cpu(1)</code>')} 建好 CPU1 的 idle 執行緒和中斷堆疊；${r('b-on', '<code>start_cpu</code>')} 透過韌體介面 <b>PSCI</b>（ARM 規定的開關 CPU 的呼叫方式）讓 CPU1 上電。CPU1 上電後先停在 <code>cpu_start_flag</code> 前面打轉，等所有 CPU 都到齊，${r('b-go', 'CPU0 把旗標設成 1')} 才一起開始排程。`,
    { cite: [[ASMP, 'if (pm_cpu_on(cpu_mpid, (uint64_t)&__start)) {'], [SMP, 'wait_for_start_signal(&cpu_start_flag);']] })
  .fig({
    type: 'chain', id: 'boot', items: [
      { id: 'b-wait', fn: 'atomic_clear(&cpu_start_flag)', depth: 0, note: 'CPU0：先把起跑旗標放下' },
      { id: 'b-init', fn: 'z_init_cpu(1)', depth: 0, note: 'CPU0：idle 執行緒、id、中斷堆疊' },
      { id: 'b-on', fn: 'arch_cpu_start()', depth: 0, note: 'CPU0：PSCI 上電，等 CPU1 回報' },
      { id: 'b-c1', fn: 'arch_secondary_cpu_init()', depth: 1, note: 'CPU1：寫 tpidrro_el0、開中斷控制器' },
      { id: 'b-go', fn: 'atomic_set(&cpu_start_flag, 1)', depth: 0, note: 'CPU0：起跑', cls: 'hot' },
      { id: 'b-sw', fn: 'z_swap_unlocked()', depth: 1, note: 'CPU1：第一次挑執行緒' },
    ],
  })
  .conclude('CPU0 在 main 之前把 CPU1 上電並建好 cpus[1]，兩邊用 cpu_start_flag 對齊後，CPU1 才開始挑執行緒。',
    { proof: '序列埠先印 <code>Secondary CPU core 1 (MPID:0x1) is up</code>，之後才有 <code>main</code> 的輸出', cite: [INIT, 'z_smp_init();'] })

  // ── 5 ────────────────────────────────────────────────
  .section('看出 ready queue 只有一份', {
    goal: '分清楚哪些資料是每個 CPU 一份，哪些是大家共用。',
    problem: '上面把「目前的執行緒」分成兩份。那「可以跑的執行緒」清單（ready queue，Ch5）要不要也分成兩份？這會決定第 4、5 回的叫醒方式。' })
  .p('在 B17，答案是不分。<code>struct z_kernel</code> 裡的 <code>ready_q</code> 只有一個，放在 <code>cpus[]</code> 外面。兩個 CPU 從同一份清單挑人。')
  .p('共用清單帶來一個單核沒有的問題：CPU0 正在跑的執行緒如果還留在清單裡，CPU1 可能把它也挑走，同一個執行緒就會在兩個 CPU 上同時跑。所以 SMP 的規則是：<b>正在跑的執行緒不放在清單裡</b>。')
  .code({
    file: 'zephyr/kernel/include/run_q.h', fn: 'static inline bool should_queue_thread(struct k_thread *thread)',
    focus: { q: { has: 'return !IS_ENABLED(CONFIG_SMP) || (thread != _current);', refs: ['q-run'] } },
    note: '原始碼註解：_current is never in the run queue until context switch on SMP configurations。',
  })
  .fig({
    type: 'table', id: 'own', title: 'B17 裡，資料屬於誰',
    cols: ['資料', '份數', '誰能改'],
    rows: [
      { cells: ['<code>cpus[i].current</code>、<code>idle_thread</code>、<code>nested</code>', '每個 CPU 一份', '主要是那個 CPU 自己'] },
      { id: 'q-run', cells: ['<code>_kernel.ready_q</code>', '全系統一份', '任何 CPU，改之前要拿 <code>_sched_spinlock</code>'], cls: 'hot' },
      { cells: ['執行緒本身（<code>struct k_thread</code>）、semaphore', '全系統一份', '任何 CPU，各有自己要拿的鎖'] },
    ],
  })
  .aside('<code>CONFIG_SCHED_CPU_MASK_PIN_ONLY</code> 開啟時，每個 CPU 會有自己的 ready queue。B17 沒開。', { kind: 'deep', title: '進階（可跳過）：有沒有每個 CPU 一份清單的設定' })
  .conclude('cpus[] 是每個 CPU 一份，ready_q 是全系統一份；正在跑的執行緒不在 ready_q 裡。',
    { proof: '原始碼：<code>should_queue_thread</code> 在 SMP 下只有 <code>thread != _current</code> 才放進清單；<code>ready_q</code> 是 <code>struct z_kernel</code> 的欄位' })

  .verify('<p>用 <code>B17</code> 和 GDB 對照本回的完成狀態（<code>verify/ch14-percpu.gdb64</code>，在 <code>waker</code> 呼叫 give 時停住；GDB 的 thread 1、2 就是 CPU0、CPU1）：</p>' +
    '<ol><li><code>cpus[0]</code>：<code>id=0 current=low idle=idle 00</code>。</li>' +
    '<li><code>cpus[1]</code>：<code>id=1 current=waker idle=idle 01</code>。</li>' +
    '<li>兩個 CPU 的 <code>tpidrro_el0</code> 各自指向自己那一格。</li></ol><p>重跑方法：<code>west build -b qemu_cortex_a53/qemu_cortex_a53/smp &lt;repo&gt;/apps/smp -d build-smp-app</code>（在 <code>~/zephyrproject</code>），再於 repo 根目錄執行 <code>verify/ch14-run.sh ch14-percpu</code>。</p>')
  .next('兩個 CPU 共用同一份記憶體。如果它們同時改同一個變數，關中斷還夠用嗎？下一回讓兩邊一起加同一個計數。')
  .emit();
