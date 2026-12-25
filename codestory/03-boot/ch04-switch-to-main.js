// 第 4 回：第一個真正的執行緒怎麼誕生並接手 CPU？
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config',
                      flags: { K_HEAP_MEM_POOL_SIZE: 0 } });  // CMake 的 -DK_HEAP_MEM_POOL_SIZE=0
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const INIT = 'zephyr/kernel/init.c';
const TH = 'zephyr/kernel/thread.c';
const SCH = 'zephyr/kernel/sched.c';
const KT = 'zephyr/kernel/include/kthread.h';
const ATH = 'zephyr/arch/arm/core/cortex_m/thread.c';
const ENT = 'zephyr/kernel/sys/thread_entry.c';
const KS = 'zephyr/include/zephyr/kernel_structs.h';

// z_main_stack 頂端 64 B（低位址在左）
const mainTop = (o = {}) => [
  { id: 'k-below', label: '⋯ 往下長', sub: '空的', w: 4, cls: o.below || 'free' },
  { id: 'k-frame', label: '初始 frame', sub: '32 B', w: 5, cls: o.frame || 'meta' },
  { id: 'k-tls', label: 'TLS', sub: '16 B', w: 4, cls: 'info' },
];

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>z_cstart</code> 依 linker 排好的陣列，跑完 PRE_KERNEL_1 和 PRE_KERNEL_2 共 6 個初始化項目：三個 UART、UART 時脈、console 和 SysTick。' +
          '驅動已經可以用了，但 CPU 上還沒有任何可以排程的執行緒。')

  // ── 1 ────────────────────────────────────────────────
  .section('給核心一個暫時的「目前執行緒」', {
    goal: '讓核心在還沒有真執行緒時，也有一個「目前執行緒」可參考。',
    problem: '核心程式假設一定有 _current，開機到這裡卻還沒有任何執行緒。' })
  .p('核心的很多程式都假設「一定有一個目前執行緒」，例如建立新執行緒時，要從目前執行緒繼承一些設定。' +
     '但開機到這裡，還沒有任何執行緒。<code>z_cstart</code> 在 <code>arch_kernel_init</code> 之後，用一個替身來填這個位置：')
  .code({
    file: TH, fn: 'void z_dummy_thread_init(struct k_thread *dummy_thread)',
    focus: {
      state: { has: 'dummy_thread->base.thread_state = _THREAD_DUMMY;', refs: ['d-state'] },
      ess:   { has: 'dummy_thread->base.user_options = K_ESSENTIAL;', refs: ['d-opt'] },
      cur:   { has: 'z_current_thread_set(dummy_thread);', refs: ['d-cur'] },
    },
  })
  .p(`第一，把 ${r('d-state', '<code>thread_state</code>')} 設成 <code>_THREAD_DUMMY</code>。這是狀態 <b>bitmask</b>（位元遮罩：用一個整數裡的每一個二進位位元各自代表一個獨立開關）的第 0 位元。`)
  .p(`第二，${r('d-opt', '<code>K_ESSENTIAL</code>')}：標成必要的執行緒。這種執行緒如果意外結束，核心會當成嚴重錯誤（第 6 節）。` +
     `第三，${r('d-cur', '<code>z_current_thread_set</code>')} 把它設成目前 CPU 的 <code>current</code>。`)
  .aside('<code>z_dummy_thread_init</code> 中間那些 <code>#if</code> 在 <code>B1</code> 大多沒開，<code>Z_MUTEX_PI_ENABLED</code> 那段例外。<code>K_HEAP_MEM_POOL_SIZE</code> 是 CMake 給的巨集，不在 <code>.config</code> 裡；<code>B1</code> 是 0，所以走 <code>resource_pool = NULL</code>。', { kind: 'deep' })
  .fig({
    type: 'struct', id: 'dummy', name: '_thread_dummy',
    fields: [
      { id: 'd-state', name: 'base.thread_state', val: '0x01', note: '_THREAD_DUMMY = BIT(0)', cls: 'hot' },
      { id: 'd-opt', name: 'base.user_options', val: 'K_ESSENTIAL' },
      { id: 'd-cur', name: '_kernel.cpus[0].current', val: '&_thread_dummy', note: 'z_cstart 開頭是 0，現在指向 dummy', cls: 'meta' },
    ],
    caption: '這個「執行緒」沒有堆疊、沒有進 ready queue，它只是讓 _current 不是 NULL。',
  })
  .p('為什麼 <code>_THREAD_DUMMY</code> 讓它不會被排程？判斷執行緒能不能跑的函式，把 <code>_THREAD_DUMMY</code> 和 PENDING、SLEEPING、DEAD、SUSPENDED 放在同一組：' +
     '只要有其中一個位元，就<b>不算 ready</b>。',
     { cite: [KT, 'return (state & (_THREAD_PENDING | _THREAD_SLEEPING | _THREAD_DEAD |'] })
  .aside('在 <code>z_cstart</code> 第一行讀 <code>p/x _kernel.cpus[0].current</code> → <code>0x0</code>；' +
     '在 <code>prepare_multithreading</code> 第一行再讀 → <code>0x20000150</code>，<code>p &amp;_thread_dummy</code> 也是 <code>0x20000150</code>。' +
     '<code>p/x _thread_dummy.base.thread_state</code> → <code>0x1</code>。', { kind: 'note', title: 'GDB 實測' })
  .conclude('開機期間的 _current 是 _thread_dummy：一個狀態為 _THREAD_DUMMY、永遠不算 ready 的替身，讓核心程式有「目前執行緒」可以參考。',
    { proof: 'current：<code>0x0</code> → <code>0x20000150</code>（<code>&amp;_thread_dummy</code>），<code>thread_state</code>=<code>0x1</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('建立 main 執行緒', {
    goal: '建立 main 執行緒並放進 ready queue。',
    problem: '要有一個可以被排程的執行緒，才能把 CPU 交出去。' })
  .p('<code>z_cstart</code> 最後一行是 <code>switch_to_main_thread(prepare_multithreading())</code>。先看裡面那個：')
  .code({
    file: INIT, fn: 'static char *prepare_multithreading(void)',
    skip: [['* prime the cache with the main thread since:', 'to work as intended']],
    focus: {
      init:  { has: 'z_sched_init();', refs: ['m-rq'] },
      cache: { has: '_kernel.ready_q.cache = &z_main_thread;', refs: ['m-cache'] },
      setup: { has: 'stack_ptr = z_setup_new_thread(&z_main_thread, z_main_stack,', refs: ['m-thread'] },
      entry: { has: 'bg_thread_main,', refs: ['m-entry'] },
      prio:  { has: 'CONFIG_MAIN_THREAD_PRIORITY,', refs: ['m-prio'] },
      wake:  { has: 'z_mark_thread_as_not_sleeping(&z_main_thread);', near: 456 },
      ready: { has: 'z_ready_thread(&z_main_thread);', refs: ['m-rq'] },
      cpu:   { has: 'z_init_cpu(0);' },
    },
  })
  .p('一行一行看：')
  .p(`第一，<code>z_sched_init()</code> 初始化 ${r('m-rq', 'ready queue')}。<code>B1</code> 用 MULTIQ（每個優先級各有一條串列的 ready queue 實作，Ch5 細看），所以是把每個優先級的串列都清空。`)
  .p(`第二，${r('m-cache', '<code>_kernel.ready_q.cache</code>')} 直接填 <code>&amp;z_main_thread</code>。註解列了理由：cache 不能是 NULL，main 一定是第一個跑的，而其他執行緒還沒初始化。`)
  .p(`第三，${r('m-thread', '<code>z_setup_new_thread</code>')} 用 <b><code>z_main_stack</code></b> 當堆疊，入口是 ${r('m-entry', '<code>bg_thread_main</code>')}，` +
     `優先級是 ${r('m-prio', '<code>CONFIG_MAIN_THREAD_PRIORITY</code>')}（<code>B1</code> 是 0），選項 <code>K_ESSENTIAL</code>。它回傳這個執行緒的初始堆疊指標。` +
     '這個 0 是<b>執行緒優先級</b>，由排程器比較，和第 2 回的中斷優先級（NVIC 比較）是兩把不同的尺，0 和 0 不能互比。')
  .p('第四，新執行緒一出生是 SLEEPING 狀態，<code>z_mark_thread_as_not_sleeping</code> 把這個位元清掉，<code>z_ready_thread</code> 把它放進 ready queue。最後 <code>z_init_cpu(0)</code> 處理 idle，第 4 節再看。',
     { cite: [TH, 'z_init_thread_base(&new_thread->base, prio, _THREAD_SLEEPING, options);'] })
  .fig({
    type: 'struct', id: 'main', name: 'z_main_thread（GDB，在 arch_switch_to_main_thread 讀）',
    fields: [
      { id: 'm-thread', name: 'stack', val: 'z_main_stack', note: '1024 B', cls: 'data' },
      { id: 'm-entry', name: 'entry', val: 'bg_thread_main', note: '0xd05' },
      { id: 'm-prio', name: 'base.prio', val: '0', note: 'CONFIG_MAIN_THREAD_PRIORITY' },
      { id: 'm-rq', name: 'base.thread_state', val: '0x80', note: '_THREAD_QUEUED：已在 ready queue', cls: 'ok' },
      { id: 'm-cache', name: '_kernel.ready_q.cache', val: '&z_main_thread', cls: 'meta' },
    ],
    caption: 'z_main_stack 就是第 1 回裡向量表第 0 格指的那塊記憶體。開機最初的 MSP 堆疊，現在成了 main 執行緒的堆疊。',
  })
  .aside('還記得第 1 回最後的「想一想」嗎？最早的 MSP 指著 <code>z_main_stack</code> 頂端。第 2 回把 MSP 移走之後，這塊記憶體就空出來，現在交給 main 執行緒。' +
     '<code>.config</code> 沒開 <code>INIT_STACKS</code>，所以 <code>z_setup_new_thread</code> 不會先把它填成 0xaa。', { kind: 'think', title: '想一想' })
  .conclude('prepare_multithreading 用 z_main_stack 建立 z_main_thread（入口 bg_thread_main、優先級 0），清掉 SLEEPING 後放進 ready queue，並預先把 ready_q.cache 指向它。',
    { proof: '<code>p/x z_main_thread.base.thread_state</code> → <code>0x80</code>（QUEUED）；<code>_kernel.ready_q.cache</code> → <code>0x200000d0</code>（<code>&amp;z_main_thread</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓新執行緒有地方「開始」', {
    goal: '讓一個從沒跑過的執行緒，第一次被切進來時知道從哪裡開始。',
    problem: 'Cortex-M 切換靠例外返回，新執行緒沒有被中斷過，所以要在它的堆疊上偽造一個 frame。' })
  .p('一個從沒跑過的執行緒，第一次被切進來時要從哪裡開始？Cortex-M 的做法是在它的堆疊上<b>預先放一個例外 frame</b>，' +
     '假裝它曾經被中斷過。先看硬體怎麼處理一次例外，就知道為什麼這樣可行：')
  .fig({
    type: 'table', id: 'exc',
    cols: ['步驟', '誰做', '做什麼'],
    rows: [
      { cells: ['① 進入例外（存檔）', '硬體', '把 r0–r3、r12、lr、pc、xPSR 共 8 個字（32 B）推進目前的堆疊'] },
      { cells: ['② 處理', '軟體', '執行例外處理函式；切換執行緒時，在這裡把堆疊指標換成另一個執行緒的'] },
      { cells: ['③ 例外返回（讀檔）', '硬體', '從（換過的）堆疊彈出 8 個字，放回暫存器'], cls: 'hot' },
      { cells: ['④ 繼續執行', '硬體', '從彈出的 pc 繼續；r0–r3 剛好是 ARM 函式呼叫的前 4 個參數'] },
    ],
    caption: '偽造 frame = 事先替新執行緒寫好 ① 的存檔。③ 讀檔時，CPU 就像呼叫了 pc 指向的函式，參數是 r0–r3。',
  })
  .p('<code>z_setup_new_thread</code> 會呼叫 <code>arch_new_thread</code> 寫這份存檔：',
     { cite: ['zephyr/include/zephyr/arch/arm/cortex_m/cpu.h', '* When an exception is taken, the processor automatically pushes'] })
  .code({
    file: ATH, fn: 'void arch_new_thread(struct k_thread *thread, k_thread_stack_t *stack, char *stack_ptr,',
    from: 'void *entry_wrapper = z_thread_entry;',
    to: 'thread->arch.basepri = 0;',
    to: '#endif', toNear: 178,
    skip: [['thread->switch_handle = arm_m_new_stack', 'thread->arch.iciit_pc = 0;']],
    focus: {
      wrap:  { has: 'void *entry_wrapper = z_thread_entry;', refs: ['f-pc'] },
      frame: { has: 'struct __basic_sf *iframe = Z_STACK_PTR_TO_FRAME(struct __basic_sf, stack_ptr);', refs: ['k-frame'], state: 'stk:arch_new_thread 之後' },
      pc:    { has: 'iframe->pc = (uint32_t)entry_wrapper;', refs: ['f-pc'] },
      lsb:   { has: 'iframe->pc &= 0xfffffffe;', refs: ['f-pc'] },
      a1:    { has: 'iframe->a1 = (uint32_t)entry;', refs: ['f-a1'] },
      xpsr:  { has: 'iframe->xpsr = 0x01000000UL;', refs: ['f-xpsr'] },
      psp:   { has: 'thread->callee_saved.psp = (uint32_t)iframe;', refs: ['k-psp'], state: 'stk:arch_new_thread 之後' },
      bp:    { has: 'thread->arch.basepri = 0;' },
    },
  })
  .p('一行一行看：')
  .p(`第一，${r('k-frame', 'iframe')} 的位置是 <code>stack_ptr - sizeof(struct __basic_sf)</code>，也就是從堆疊頂端往下 32 位元組。` +
     '<code>__basic_sf</code> 是 Cortex-M 進例外時硬體自動推進堆疊的 8 個暫存器：r0–r3、r12、lr、pc、xPSR。',
     { cite: ['zephyr/include/zephyr/kernel/thread_stack.h', '(type *)((ptr) - sizeof(type))'] })
  .p(`第二，${r('f-pc', 'pc')} 填 <code>z_thread_entry</code>，${r('f-a1', 'r0（a1）')} 填真正的入口 <code>entry</code>，r1–r3 填三個參數。` +
     `${r('f-xpsr', 'xPSR')} 只設 Thumb 位元。所以這個執行緒被切進來時，就像呼叫了 <code>z_thread_entry(entry, p1, p2, p3)</code>。`)
  .p('<code>pc</code> 填完後還要 <code>&amp;= 0xfffffffe</code>。編譯器給的函式位址最低位元是 1（Thumb），但 frame 的 <code>pc</code> 欄位必須是真實的偶數位址。' +
     'Thumb 狀態改由 xPSR 的 T 位元決定。所以下圖的 r0 帶 +1，pc 沒有。',
     { cite: [ATH, '* with the lsb *not* set (instructions are always aligned on 16 bit'] })
  .p(`第三，${r('k-psp', '<code>callee_saved.psp</code>')} 記下 iframe 的位址。之後 PendSV 切換到這個執行緒時，會從這裡恢復 PSP。`)
  .fig({
    type: 'memory', id: 'stk', title: 'z_main_stack 頂端（低位址在左，寬度示意）',
    states: [
      { name: 'setup_thread_stack 之後', note: 'stack_ptr 指在 TLS 下緣。B1 開了 THREAD_LOCAL_STORAGE，最頂端 16 B 留給 TLS（執行緒區域儲存：每個執行緒各自一份的變數區）。',
        regions: mainTop({ frame: 'free' }),
        ptrs: [ { id: 'k-sp', label: 'stack_ptr', at: 'k-tls' } ] },
      { name: 'arch_new_thread 之後', note: 'iframe 緊接在 stack_ptr 下方，callee_saved.psp 指向它的開頭。',
        regions: mainTop({ frame: 'hot' }),
        ptrs: [ { id: 'k-psp', label: 'callee_saved.psp', at: 'k-frame' }, { id: 'k-sp', label: 'stack_ptr', at: 'k-tls' } ] },
    ],
    caption: '回傳給 prepare_multithreading 的是 stack_ptr，不是 iframe 的位址。下一節會看到這個差別。',
  })
  .fig({
    type: 'struct', id: 'frm', name: 'GDB：x/8wx 0x20001028（main 的 iframe）',
    fields: [
      { id: 'f-a1', name: 'r0 (a1)', val: '0x00000d05', note: 'bg_thread_main（+1 是 Thumb）', cls: 'data' },
      { id: 'f-r13', name: 'r1–r3', val: '0, 0, 0', note: 'p1–p3' },
      { id: 'f-r12', name: 'r12, lr', val: '0, 0' },
      { id: 'f-pc', name: 'pc', val: '0x0000015c', note: 'z_thread_entry（最低位元已清掉）', cls: 'hot' },
      { id: 'f-xpsr', name: 'xPSR', val: '0x01000000', note: 'Thumb 位元' },
    ],
    caption: '這 8 個 32 位元字（共 32 B）由 arch_new_thread 預先寫在堆疊頂端；注意 r0 的最低位元是 1，而 pc 的最低位元已清成 0。',
  })
  .p('讀到這裡已經看過三種「指令位址最低位元（LSB）要不要加 1」的情況，放在一起比就不會搞混：')
  .fig({
    type: 'table', id: 'lsb', title: 'Cortex-M Thumb 指令位址的三種寫法',
    cols: ['出現的地方', 'B1 實測值', '最低位元（bit 0）', '原因'],
    rows: [
      { cells: ['向量表格子（第 1 回 Reset）', '<code>0x000006cd</code>', '<b>必須是 1</b>', '硬體讀向量表跳轉時，靠 bit 0 = 1 進入 Thumb 狀態'] },
      { cells: ['C 函式指標 / <code>bx</code>、<code>blx</code> 暫存器（如上圖 <code>r0</code>）', '<code>0x00000d05</code>', '<b>必須是 1</b>', '<code>z_thread_entry</code> 最後用 <code>blx r5</code> 呼叫它，bit 0 為 0 會觸發 UsageFault'] },
      { cells: ['例外 stack frame 的 <code>pc</code>（上圖 <code>iframe-&gt;pc</code>）', '<code>0x0000015c</code>', '<b>必須是 0</b>', '存的是真實偶數指令位址；例外返回時硬體改讀同一份 frame 的 <code>xPSR</code> bit 24（<code>0x01000000</code>）決定 Thumb 狀態'], cls: 'hot' },
    ],
    caption: '口訣：跳轉指標（向量表、函式指標）用 bit 0 帶 Thumb 旗標；被中斷當下的 PC 暫存器存真實偶數位址，Thumb 旗標另外存在 xPSR。',
  })
  .p('<code>stack_ptr</code> 為什麼比堆疊頂端低 16 B？<code>reserve_stack_headroom</code> 在開了 <code>THREAD_LOCAL_STORAGE</code> 時，先在最頂端保留 TLS 區域。' +
     '<code>B1</code> 的 <code>.config</code> 有 <code>CONFIG_THREAD_LOCAL_STORAGE=y</code>，GDB 看到保留了 16 位元組。',
     { cite: [TH, 'delta += arch_tls_stack_setup(new_thread, stack_ptr);'] })
  .conclude('arch_new_thread 在 stack_ptr 下方偽造 32 B 的例外 frame：pc 是 z_thread_entry、r0 是真正的入口，並把 frame 位址記在 callee_saved.psp，讓 PendSV 之後能把它「恢復」成第一次執行。',
    { proof: '<code>x/8wx 0x20001028</code> → r0=<code>0x00000d05</code>（<code>bg_thread_main</code>）、pc=<code>0x0000015c</code>（<code>z_thread_entry</code>）、xPSR=<code>0x01000000</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('建立兜底的 idle 執行緒', {
    goal: '確保任何時候排程器都有東西可以選。',
    problem: '所有執行緒都在等時，CPU 不能沒事做，需要一個永遠可跑的 idle。' })
  .p('<code>prepare_multithreading</code> 的最後一步是 <code>z_init_cpu(0)</code>，它第一行就呼叫 <code>init_idle_thread</code>：')
  .code({
    file: INIT, fn: 'static void init_idle_thread(int i)',
    skip: [['#ifdef CONFIG_THREAD_NAME', '#endif /* CONFIG_THREAD_NAME */']],
    focus: {
      setup: { has: 'z_setup_new_thread(thread, stack,', refs: ['i-idle'] },
      prio:  { has: 'NULL, NULL, K_IDLE_PRIO, K_ESSENTIAL,', refs: ['i-idle'] },
      wake:  { has: 'z_mark_thread_as_not_sleeping(thread);', refs: ['i-idle'] },
    },
  })
  .p(`跟 main 比一比：idle 也用 <code>z_setup_new_thread</code> 建立，堆疊是 <code>z_idle_stacks[0]</code>，入口是 <code>idle</code>，優先級 <code>K_IDLE_PRIO</code>，也清掉了 SLEEPING。` +
     `但這裡<b>沒有 <code>z_ready_thread</code></b>。所以 ${r('i-idle', 'idle')} 的狀態是 0（ready），卻不在 ready queue 裡。`)
  .p('那排程器怎麼找到 idle？<code>z_init_cpu</code> 接著把它記在 <code>_kernel.cpus[0].idle_thread</code>。' +
     '排程器選下一個執行緒的 <code>next_up</code>，最後一行是：ready queue 裡選不到人，就回傳 <code>_current_cpu-&gt;idle_thread</code>。',
     { cite: [[INIT, '_kernel.cpus[id].idle_thread = &z_idle_threads[id];'], [SCH, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;']] })
  .fig({
    type: 'table', id: 'ths', title: '切到 main 之前，三個「執行緒」的狀態（GDB）',
    cols: ['執行緒', 'thread_state', '在 ready queue？', '怎麼被選到'],
    rows: [
      { id: 'i-dummy', cells: ['<code>_thread_dummy</code>', '0x01（DUMMY）', '否', '永遠不會'], cls: 'dim' },
      { id: 'i-main', cells: ['<code>z_main_thread</code>（prio 0）', '0x80（QUEUED）', '是：bitmask = 0x10000', '<code>ready_q.cache</code> 已經指向它'], cls: 'ok' },
      { id: 'i-idle', cells: ['<code>z_idle_threads[0]</code>（prio 15）', '0x00', '否', 'queue 空時由 <code>next_up</code> 兜底'], cls: 'meta' },
    ],
    caption: 'MULTIQ 的 bitmask 以「優先級 − K_HIGHEST_THREAD_PRIO」當位元。B1 的執行緒優先級從 −16 開始，所以優先級 0 是第 16 位元：0x10000。',
  })
  .aside('bitmask 的換算在 <code>priority_q.h</code>：<code>offset_prio = prio - K_HIGHEST_THREAD_PRIO</code>（出處見本節結果的引用）。<code>B1</code> 的 <code>NUM_COOP_PRIORITIES=16</code>，' +
     '最高優先級是 −16，所以 main 的 0 對應 offset 16。MULTIQ 怎麼用這個 bitmask 選人，留到 Ch5。', { kind: 'deep' })
  .aside('<code>p/x z_main_thread.base.thread_state</code> → <code>0x80</code>；<code>p/x z_idle_threads[0].base.thread_state</code> → <code>0x0</code>；' +
     '<code>p/x z_idle_threads[0].base.prio</code> → <code>0xf</code>；<code>p/x _kernel.ready_q.runq.bitmask</code> → <code>{0x10000}</code>（在 <code>prepare_multithreading</code> 開頭是 <code>{0x0}</code>）。' +
     '<br>idle 的 iframe：<code>x/8wx 0x20000c28</code> → r0=<code>0x1e0b</code>（<code>idle</code>）、r1=<code>0x2000021c</code>（<code>&amp;_kernel.cpus[0]</code>）、pc=<code>0x15c</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('idle 和 main 一樣被建立並清掉 SLEEPING，但不進 ready queue；它記在 cpus[0].idle_thread，ready queue 空時由 next_up 兜底選中。',
    { proof: 'idle <code>thread_state</code>=<code>0x0</code>；<code>bitmask</code>=<code>{0x10000}</code>，只有 main 那一位',
      cite: ['zephyr/kernel/include/priority_q.h', 'ret.offset_prio = old_prio - K_HIGHEST_THREAD_PRIO;'] })

  // ── 5 ────────────────────────────────────────────────
  .section('真正切進 main 執行緒', {
    goal: '把 CPU 從開機程式切到 main 執行緒，並打開中斷。',
    problem: '一般切換要經 PendSV 並保存舊上下文，但開機程式永遠不會回來，不需要保存。' })
  .p('一般的執行緒切換要經過 PendSV。但第一次切換很特別：開機程式不需要被保存，因為它永遠不會再回來。' +
     '<code>B1</code> 開了 <code>ARCH_HAS_CUSTOM_SWAP_TO_MAIN</code>，所以 <code>switch_to_main_thread</code> 呼叫架構自己的版本：')
  .code({
    file: ATH, fn: 'void arch_switch_to_main_thread(struct k_thread *main_thread, char *stack_ptr,',
    skip: [['#if defined(CONFIG_THREAD_LOCAL_STORAGE)', '*/', null, 635]],
    focus: {
      cur:  { has: 'z_current_thread_set(main_thread);' },
      r4:   { has: '__asm__ volatile("mov   r4,  %0\\n" /* force _main to be stored in a register */' },
      psp:  { has: '"msr   PSP, %1\\n" /* __set_PSP(stack_ptr) */', refs: ['z-psp'], state: 'fin:z_thread_entry 第一行' },
      key:  { has: '"movs  r0,  #0\\n" /* arch_irq_unlock(0) */' },
      blx:  { has: '"blx   r3\\n"' },
      args: { has: '"mov   r0, r4\\n" /* z_thread_entry(_main, NULL, NULL, NULL) */' },
      ent:  { has: '"ldr   r4, =z_thread_entry\\n"' },
      bx:   { has: '"bx    r4\\n"' },
    },
  })
  .p('一行一行看：')
  .p(`第一，<code>z_current_thread_set(main_thread)</code>：_current 從 dummy 換成 main。原始碼註解提醒：ready queue 的 cache 已經是 main。` +
     '<code>B1</code> 開了 <code>THREAD_LOCAL_STORAGE</code>，所以接著還會執行一行被省略的 <code>z_arm_tls_ptr = main_thread->tls;</code>：Cortex-M 用這個全域指標指向目前執行緒的 TLS 區。',
     { cite: [[ATH, '/* the ready queue cache already contains the main thread */'], [ATH, 'z_arm_tls_ptr = main_thread->tls;']] })
  .p(`第二，組語先把入口 <code>_main</code>（也就是 <code>bg_thread_main</code>）存進 r4，再 ${st('fin:z_thread_entry 第一行', '<code>msr PSP, stack_ptr</code>')}。` +
     `PSP 直接設成 ${r('z-psp', '<code>stack_ptr</code>')}，<b>不是</b> iframe 的位址。main 的 iframe 這次用不到。但 idle 和之後建立的每個執行緒，第一次被切進來時都靠這個 frame（Ch4 第 6 回會看到 idle 這樣被切進來）。`)
  .p(`第三，<code>r0 = 0</code> 再呼叫 <code>arch_irq_unlock_outlined</code>。在 ARMv7-M 上，它清掉 FAULTMASK 和 PRIMASK，再把 BASEPRI 設成 0。` +
     '<b>第 1 回架的門檻，這一刻才拿掉；從現在起，一般中斷進得來。</b>',
     { cite: [[ATH, '__enable_fault_irq(); /* alters FAULTMASK */'], ['zephyr/include/zephyr/arch/arm/asm_inline_gcc.h', '__set_BASEPRI(key);']] })
  .p(`第四，r0 = r4（<code>_main</code>）、r1–r3 = 0。接著 <code>ldr r4, =z_thread_entry</code> 把 r4 換成 <code>z_thread_entry</code> 的位址，<code>bx r4</code> 跳進 <code>z_thread_entry</code>。用 <code>bx</code> 不用 <code>bl</code>，因為不打算返回。`)
  .p('四步排成時間軸，看誰在哪一刻換人：')
  .fig({
    type: 'table', id: 'tl', title: '從開機程式到 main 執行緒：四樣東西各在哪一刻換',
    cols: ['執行完這一步', '_current', 'PSP 指在哪塊堆疊', '一般中斷', '正在跑的程式'],
    rows: [
      { cells: ['（進入 <code>arch_switch_to_main_thread</code>）', 'dummy', '<code>z_interrupt_stacks</code>', '擋住（BASEPRI=0x20）', '開機程式'], cls: 'dim' },
      { cells: ['① <code>z_current_thread_set</code>', '<b>main</b>', '<code>z_interrupt_stacks</code>', '擋住', '開機程式'] },
      { cells: ['② <code>msr PSP</code>', 'main', '<b><code>z_main_stack</code></b>', '擋住', '開機程式'] },
      { cells: ['③ <code>arch_irq_unlock_outlined</code>', 'main', '<code>z_main_stack</code>', '<b>放行（BASEPRI=0）</b>', '開機程式'] },
      { cells: ['④ <code>bx r4</code>', 'main', '<code>z_main_stack</code>', '放行', '<b>main 執行緒</b>（<code>z_thread_entry</code>）'], cls: 'ok' },
    ],
    caption: '每一步只換一樣。中斷最後才放行：那時 _current 和 PSP 都已經是 main 的，中斷進來也不會看到換到一半的狀態。',
  })
  .fig({
    type: 'memory', id: 'fin', title: 'B1 RAM 的三塊堆疊，最後的分工',
    states: [
      { name: '切換之前', note: '開機程式用 PSP，跑在 z_interrupt_stacks 裡面。MSP 登記在同一塊的頂端。',
        regions: [
          { id: 'z-isr', label: 'z_interrupt_stacks', sub: '2048 B', w: 8, cls: 'hot' },
          { id: 'z-idle', label: 'z_idle_stacks', sub: '256 B', w: 3, cls: 'meta' },
          { id: 'z-main', label: 'z_main_stack', sub: '1024 B', w: 5, cls: 'meta' } ],
        ptrs: [ { id: 'z-msp', label: 'MSP', at: 'z-isr:end' }, { id: 'z-psp', label: 'PSP（開機程式）', at: 'z-isr:end' } ] },
      { name: 'z_thread_entry 第一行', note: 'PSP 在 main 的堆疊，比頂端低 16 B（那 16 B 留給 TLS）。MSP 在中斷堆疊頂端，BASEPRI=0。',
        regions: [
          { id: 'z-isr', label: 'z_interrupt_stacks', sub: '只給 MSP 用', w: 8, cls: 'info' },
          { id: 'z-idle', label: 'z_idle_stacks', sub: 'idle 的 frame 等著', w: 3, cls: 'meta' },
          { id: 'z-main', label: 'z_main_stack', sub: 'main 執行緒', w: 5, cls: 'hot' } ],
        ptrs: [ { id: 'z-msp', label: 'MSP', at: 'z-isr:end' }, { id: 'z-psp', label: 'PSP', at: 'z-main:end' } ] },
    ],
    caption: '第 1 回的交叉在這裡解開：MSP 專門給中斷，PSP 給執行緒。z_interrupt_stacks 不再被一般程式借用。',
  })
  .aside('停在 <code>z_thread_entry</code> 第一行：<code>info registers psp msp basepri primask control</code> → ' +
     '<code>psp 0x20001048</code>、<code>msp 0x20000b58</code>、<code>basepri 0x0</code>、<code>primask 0x0</code>、<code>control 0x2</code>；' +
     '<code>p/x _kernel.cpus[0].current</code> → <code>0x200000d0</code>（<code>z_main_thread</code>）；<code>$r0</code> → <code>0xd05</code>（<code>bg_thread_main</code>）。' +
     '<br>在 <code>arch_switch_to_main_thread</code> 開頭，current 還是 <code>0x20000150</code>（dummy）。', { kind: 'note', title: 'GDB 實測' })
  .conclude('arch_switch_to_main_thread 把 _current 換成 main、PSP 直接設成 main 的 stack_ptr、BASEPRI 歸 0 打開中斷，再用 bx 跳進 z_thread_entry(bg_thread_main)，開機程式從此不再存在。',
    { proof: 'PSP=<code>0x20001048</code>、BASEPRI=<code>0x0</code>、current=<code>0x200000d0</code>（main）' })

  // ── 6 ────────────────────────────────────────────────
  .section('讓所有執行緒共用同一個入口', {
    goal: '搞懂切過去之後第一個跑的函式是什麼、為什麼。',
    problem: '執行緒的函式返回後該去哪？需要一層統一的包裝來處理。' })
  .p('無論是 main、idle，還是你用 <code>k_thread_create</code> 建立的執行緒，第一個執行的函式都是 <code>z_thread_entry</code>：')
  .code({
    file: ENT, fn: 'FUNC_NORETURN void z_thread_entry(k_thread_entry_t entry,',
    skip: [['#ifdef CONFIG_STACK_CANARIES_TLS', '#endif	/* CONFIG_STACK_CANARIES_TLS */']],
    focus: {
      tls:   { has: 'z_tls_current = k_sched_current_thread_query();' },
      call:  { has: 'entry(p1, p2, p3);', refs: ['t-call'] },
      abort: { has: 'k_thread_abort(k_current_get());', refs: ['t-abort'] },
    },
  })
  .p('<code>B1</code> 開了 <code>CONFIG_CURRENT_THREAD_USE_TLS=y</code>（所以 <code>#ifdef</code> 區段生效、沒有反灰），它依序做三件事。' +
     '第一，把目前執行緒存進 TLS 變數 <code>z_tls_current</code>。之後 <code>k_current_get()</code> 直接讀這個變數。',
     { cite: ['zephyr/include/zephyr/kernel.h', '/* Thread-local cache of current thread ID, set in z_thread_entry() */'] })
  .p('這個寫入落在 main 自己的 TLS 區。第 5 節的 <code>z_arm_tls_ptr = main_thread->tls;</code> 已經先指好，Cortex-M 的 <code>__aeabi_read_tp</code> 就是讀這個指標。',
     { cite: ['zephyr/arch/arm/core/cortex_m/__aeabi_read_tp.S', 'ldr r0, =z_arm_tls_ptr'] })
  .p(`第二，${r('t-call', '呼叫真正的入口')}。第三，入口返回後就 ${r('t-abort', '<code>k_thread_abort</code> 自己')}。` +
     '執行緒函式寫 <code>return</code> 就能結束，是因為有這一層包裝。')
  .aside('反組譯 <code>arm-zephyr-eabi-objdump -d --disassemble=z_thread_entry build/zephyr/zephyr.elf</code>：' +
     '<code>0x166</code> <code>bl z_impl_k_sched_current_thread_query</code>、<code>0x16c</code> <code>bl __aeabi_read_tp</code>、<code>0x178</code> <code>str.w r3, [r9, r0]</code>（寫入 <code>z_tls_current</code>），' +
     '然後 <code>0x180</code> <code>blx r5</code> 才呼叫 <code>entry</code>。', { kind: 'deep', title: '進階（可跳過）：反組譯對照' })
  .fig({
    type: 'chain', id: 'path', title: 'z_cstart 到 bg_thread_main 的呼叫鏈',
    items: [
      { id: 'c0', fn: 'z_cstart()', file: 'kernel/init.c', depth: 0 },
      { id: 'c1', fn: 'prepare_multithreading()', depth: 1, note: '建 main、idle，回傳 main 的堆疊指標' },
      { id: 'c2', fn: 'switch_to_main_thread()', depth: 1 },
      { id: 'c3', fn: 'arch_switch_to_main_thread()', file: 'arch/arm/core/cortex_m/thread.c', depth: 2, note: 'PSP、BASEPRI=0、bx' },
      { id: 't-call', fn: 'z_thread_entry(bg_thread_main, 0, 0, 0)', file: 'kernel/sys/thread_entry.c', depth: 3, cls: 'hot' },
      { id: 'c4', fn: 'bg_thread_main()', depth: 4, note: '下一回', cls: 'ok' },
      { id: 't-abort', fn: 'k_thread_abort(_current)', depth: 4, note: '入口返回後才會走到', cls: 'dim' },
    ],
    caption: '開機程式最後用 bx 單向跳進 z_thread_entry，由這層共用外殼呼叫 bg_thread_main；若入口函式返回，外殼負責呼叫 k_thread_abort 收尾。',
  })
  .p('<code>bg_thread_main</code> 最後呼叫 <code>main()</code>。<code>main()</code> 返回後，<code>bg_thread_main</code> 先把 main 執行緒的 <code>K_ESSENTIAL</code> 拿掉，再返回 <code>z_thread_entry</code>，' +
     '然後 main 執行緒被 abort。排程器在執行緒 abort 自己時會檢查：如果它還是 essential，就呼叫 <code>k_panic()</code>。',
     { cite: [[INIT, 'z_thread_essential_clear(&z_main_thread);'], [SCH, 'if (z_is_thread_essential(thread)) {']] })
  .conclude('z_thread_entry 是所有執行緒共用的入口：在 B1 先設定 TLS 的 z_tls_current，再呼叫真正的函式，函式返回就 abort 自己；main 執行緒也是經由它進入 bg_thread_main。',
    { proof: '停在 <code>z_thread_entry</code> 第一行：<code>pc 0x15c</code>、<code>r0 0xd05</code>（<code>entry=bg_thread_main</code>）' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>z_thread_entry</code> 第一行，執行 <code>info registers psp msp basepri control</code> 並讀核心狀態：</p><p><code>psp 0x20001048</code>、<code>msp 0x20000b58</code>、<code>basepri 0x0</code>、<code>control 0x2</code>；<code>p/x _kernel.cpus[0].current</code> → <code>0x200000d0</code>；<code>$r0</code> → <code>0xd05</code>。</p><p>對照本回的完成狀態：</p><ol><li>current 是 <code>z_main_thread</code>。</li><li>PSP 在 <code>z_main_stack</code>（<code>0x20000c58</code>–<code>0x20001058</code>）裡。</li><li>BASEPRI 是 0，中斷已打開。</li><li>即將執行的入口是 <code>bg_thread_main</code>。</li><li>idle 已建立：<code>z_idle_threads[0].base.thread_state</code> → <code>0x0</code>。</li></ol><p><b>CPU 已經在第一個真正的執行緒上。</b></p>')
  .next('CPU 終於在 main 執行緒上，中斷也打開了。但 <code>bg_thread_main</code> 還不能馬上呼叫 <code>main()</code>：' +
        'POST_KERNEL 和 APPLICATION 兩級還沒跑，開機 banner 也還沒印。下一回走完這最後一段，並把整條開機路徑從頭到尾串一次。')
  .emit();
