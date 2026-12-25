// 第 4 回：中斷發生時找到 ISR 和它的參數
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-isr/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TEST = 'zephyr/tests/arch/common/gen_isr_table/src/main.c';
const IU = 'zephyr/subsys/testsuite/include/zephyr/interrupt_util.h';
const WR = 'zephyr/arch/arm/core/cortex_m/isr_wrapper.c';
const EX = 'zephyr/arch/arm/core/cortex_m/exc_exit.c';

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>gen_isr_tables.py</code> 讀 <code>zephyr_pre0.elf</code> 的 <code>.intList</code>，產生 <code>isr_tables.c</code>；最後一次連結時位址不變。' +
          '現在 <code>B8</code> 的向量表第 55 格（IRQ 39）是 <code>_isr_wrapper</code>，<code>_sw_isr_table[39]</code> 是 {<code>0xca55e77e</code>, <code>isr4</code>}。這回讓 IRQ 39 真的發生一次，看 CPU 怎麼一路走到 <code>isr4(0xca55e77e)</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓 39 號中斷真的發生一次', {
    goal: '測試程式在執行途中被 IRQ 39 打斷，CPU 存好現場，跳到向量表第 55 格。',
    problem: 'QEMU 裡沒有真的硬體會送 IRQ 39。要測試，得用軟體讓 NVIC 以為 39 號「有事發生」。NVIC 對每一號中斷有一個 pending 位元（Ch4 說的「掛號」，寫的就是 PendSV 的這種位元），設成 1 就等於硬體送了信號；只要那一號已經打開、優先級夠，CPU 就會接手。' })
  .code({
    file: IU, fn: 'static inline void trigger_irq(int irq)', near: 60,
    focus: { pend: { has: 'NVIC_SetPendingIRQ(irq);', refs: ['t-pend'] } },
  })
  .p(`在 lm3s6965 的 QEMU 上，${r('t-pend', '<code>NVIC_SetPendingIRQ</code>')} 把 <code>ISPR</code>（Interrupt Set-Pending Register，寫 1 讓那一號中斷變成「待處理」）暫存器裡第 39 號的位元設 1（註解說 QEMU 不模擬另一種寫法 <code>STIR</code>）。測試程式在 <code>test_irq</code> 裡呼叫它，接著用兩道屏障指令等中斷生效（屏障指令讓 CPU 先把前面的寫入做完，再往下執行）：`)
  .code({
    file: TEST, fn: 'int test_irq(int offset)', from: 'trigger_irq(IRQ_LINE(offset));', to: '#endif',
    focus: { trig: { has: 'trigger_irq(IRQ_LINE(offset));', refs: ['t-pend'] }, dsb: { has: 'barrier_dsync_fence_full();', refs: ['t-frame'] } },
  })
  .p(`中斷在 <code>barrier_dsync_fence_full</code>（一條 <code>dsb</code> 指令）那裡生效。CPU 接手時，硬體自動做三件事（Ch3 第 4 回講過這個「存檔」，Ch4 第 5、6 回看過 EXC_RETURN）：把 8 個暫存器${r('t-frame', '推到目前執行緒的堆疊 PSP 上')}、改用 MSP 也就是中斷堆疊、把 LR 設成一個特殊值 <code>EXC_RETURN</code>。然後讀第 16 + 39 = 55 格，跳到 <code>_isr_wrapper</code>。`)
  .fig({
    type: 'struct', id: 'entry', name: '剛進 _isr_wrapper 時（GDB，IRQ 39）',
    fields: [
      { id: 't-pend', name: 'IPSR', val: '0x37 = 55', note: '目前在處理第 55 號例外', cls: 'hot' },
      { id: 't-lr', name: 'LR', val: '0xfffffffd', note: 'EXC_RETURN：返回時回到執行緒模式、用 PSP' },
      { id: 't-msp', name: 'MSP（現在用的 SP）', val: 'z_interrupt_stacks 的頂端', note: '中斷堆疊，2048 B' },
      { id: 't-frame', name: 'PSP 上的 8 個字', val: 'r0–r3、r12、lr、pc、xPSR', note: 'pc = test_irq+50，返回後從這裡繼續' },
    ],
    caption: '硬體自動把被中斷執行緒的 8 個暫存器存進 PSP，並切到 MSP 跑 _isr_wrapper，LR 則換成返回暗號 0xfffffffd。',
  })
  .conclude('NVIC 的 pending 位元被設起後，CPU 存好 8 個暫存器、改用中斷堆疊，跳到第 55 格的 _isr_wrapper，此時 IPSR = 55。',
    { proof: '<code>_isr_wrapper</code> 斷點，停第二次時（第一次是 IRQ 40 的 <code>isr3</code>，IPSR = <code>0x38</code>）：<code>p/x $xpsr &amp; 0x1ff</code> → <code>0x37</code>；<code>$lr</code> = <code>0xfffffffd</code>；<code>$msp</code> = <code>0x200012d0</code>（<code>z_interrupt_stacks</code> 從 <code>0x20000ad0</code> 起 2048 B）；<code>x/8wx $psp</code> → <code>0xa 0x80 0xe000e100 0x41 0x11d9 0x358d 0x272 0x01000000</code>，第 7 個字 <code>0x272</code> → <code>test_irq + 50</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('從沒有參數的入口算出自己是第幾號', {
    goal: '_isr_wrapper 一進來就知道這次是 IRQ 39。',
    problem: '<code>_isr_wrapper</code> 是 41 個中斷共用的入口，CPU 跳過來時沒有傳任何參數。它要查 <code>_sw_isr_table</code>，就得先知道「這次是第幾號」。' +
      '線索在 CPU 自己身上：第 1 回說過例外號碼 = 16 + IRQ 號碼，而 CPU 把目前處理中的例外號碼放在一個特殊暫存器裡。' })
  .code({
    file: WR, fn: 'void _isr_wrapper(void)', from: '#if defined(CONFIG_ARM_CUSTOM_INTERRUPT_CONTROLLER)', to: 'irq_number -= 16;',
    skip: [['/* _sw_isr_table does not map the core system exceptions,', '*/']],
    focus: {
      ipsr: { has: 'int32_t irq_number = __get_IPSR();', refs: ['d-mrs'] },
      sub:  { has: 'irq_number -= 16;', refs: ['d-sub'] },
    },
  })
  .p(`那個特殊暫存器叫 <b>IPSR</b>（Interrupt Program Status Register）：執行緒模式時是 0，處理例外時是那個例外的號碼。${r('d-mrs', '<code>__get_IPSR()</code>')} 是 CMSIS 的函式，展開成一條 <code>mrs</code> 指令把它讀出來；${r('d-sub', '減 16')} 就是 IRQ 號碼。` +
     '上面那個 <code>#if</code> 是給使用自訂中斷控制器的晶片的；<code>B8</code> 的 <code>autoconf.h</code> 沒有定義這個符號，所以這一行不會被編譯，頁面上是灰色。')
  .fig({
    type: 'table', id: 'dis', title: '_isr_wrapper 整個函式只有 10 條指令（objdump，B8）',
    cols: ['位址', '指令', '做什麼'],
    rows: [
      { cells: ['<code>10dc</code>', '<code>push {r3, lr}</code>', '存 LR（裡面是 EXC_RETURN）'] },
      { id: 'd-mrs', cells: ['<code>10de</code>', '<code>mrs r3, IPSR</code>', 'r3 = 55'], cls: 'hot' },
      { id: 'd-base', cells: ['<code>10e2</code>', '<code>ldr r2, [pc, #24]</code>', 'r2 = <code>_sw_isr_table</code> 的位址'] },
      { id: 'd-sub', cells: ['<code>10e4</code>', '<code>subs r3, #16</code>', 'r3 = 39'], cls: 'hot' },
      { id: 'd-addr', cells: ['<code>10e6</code>', '<code>add.w r1, r2, r3, lsl #3</code>', 'r1 = 表頭 + 39 × 8，第 39 格的位址'] },
      { id: 'd-arg', cells: ['<code>10ea</code>', '<code>ldr.w r0, [r2, r3, lsl #3]</code>', 'r0 = 第 39 格的 <code>arg</code>'] },
      { id: 'd-isr', cells: ['<code>10ee</code>', '<code>ldr r1, [r1, #4]</code>', 'r1 = 第 39 格的 <code>isr</code>'] },
      { id: 'd-call', cells: ['<code>10f0</code>', '<code>blx r1</code>', '呼叫 <code>isr4(r0)</code>'], cls: 'hot' },
      { cells: ['<code>10f2</code>', '<code>ldmia.w sp!, {r3, lr}</code>', '取回 LR'] },
      { id: 'd-exit', cells: ['<code>10f6</code>', '<code>b.w z_arm_exc_exit</code>', '直接跳去收尾'] },
    ],
    caption: '從 10dc 到 10f6 共 10 條指令：先由 IPSR 減 16 算出第幾格，左移 3 位（×8）取出 arg 與 isr 呼叫，最後尾端跳轉到 z_arm_exc_exit。',
  })
  .conclude('_isr_wrapper 用一條 mrs 讀出 IPSR，減 16 得到 IRQ 號碼；B8 觸發 IRQ 39 時讀到 55，減 16 是 39。',
    { proof: '接著單步到 <code>0x10e4</code>（<code>subs</code> 之前）：<code>p/x $r3</code> → <code>0x37</code>；之後 r0、r1 取到的正是第 39 格的內容（下一節）' })

  // ── 3 ────────────────────────────────────────────────
  .section('查表，帶著參數呼叫真正的 ISR', {
    goal: 'isr4 被呼叫時，第一個參數就是 0xca55e77e。',
    problem: '有了號碼 39，就能找到 <code>_sw_isr_table[39]</code>。ARM 的呼叫慣例是第一個參數放在 r0，所以要把那一格的 <code>arg</code> 放進 r0，再跳到那一格的 <code>isr</code>。' })
  .code({
    file: WR, fn: 'void _isr_wrapper(void)', from: '#if defined(CONFIG_GEN_SW_ISR_TABLE_ARRAY)', to: '#endif /* CONFIG_GEN_SW_ISR_TABLE_ARRAY */',
    focus: {
      ent:  { has: 'const struct _isr_table_entry *entry = &_sw_isr_table[irq_number];', refs: ['k-r1'] },
      call: { has: '(entry->isr)(entry->arg);', near: 81, refs: ['k-arg', 'k-isr'] },
    },
  })
  .p(`${r('k-r1', '<code>&amp;_sw_isr_table[irq_number]</code>')} 是第 39 格的位址：每格 8 B，所以是表頭加 39 × 8，編譯器用一條「左移 3 位再相加」的指令算出來。` +
     `${r('k-isr', '<code>(entry-&gt;isr)(entry-&gt;arg)</code>')} 先${r('k-arg', '把 <code>arg</code> 讀進 r0')}、${r('k-isr', '把 <code>isr</code> 讀進 r1')}，再 <code>blx r1</code>。` +
     '中間那段 <code>#elif</code>（用 switch 取代陣列）<code>B8</code> 沒開。')
  .fig({
    type: 'memory', id: 'look', title: '查第 39 格（B8，RAM 中的 _sw_isr_table）',
    regions: [
      { id: 'k-0', label: '[0]–[38]', sub: '表頭', w: 10, cls: 'dim' },
      { id: 'k-arg', label: '[39].arg', sub: '0xca55e77e', w: 5, cls: 'hot' },
      { id: 'k-isr', label: '[39].isr', sub: '0x125', w: 5, cls: 'hot' },
      { id: 'k-40', label: '[40]–[42]', sub: '', w: 6, cls: 'dim' },
    ],
    ptrs: [
      { id: 'k-base', label: 'r2 = 表頭', at: 'k-0' },
      { id: 'k-r1', label: 'r1 = r2 + 39 × 8', at: 'k-arg' },
    ],
    caption: '每格 8 B（arg 在 +0、isr 在 +4），所以第 39 格起點就是表頭加上 39 × 8 = 312 B。',
  })
  .conclude('_isr_wrapper 把 _sw_isr_table[39] 的 arg 放進 r0、isr 放進 r1 再 blx r1；isr4 收到的參數是 0xca55e77e。',
    { proof: '再單步到 <code>blx r1</code> 前：<code>$r0</code> = <code>0xca55e77e</code>、<code>$r1</code> = <code>0x125</code>（<code>isr4 + 1</code>）；表頭在 <code>0x2000003c</code>，第 39 格在 <code>0x20000174</code>；<code>isr4</code> 斷點 <code>bt</code>：<code>#1 0x000010f2 in _isr_wrapper () at isr_wrapper.c:81</code>，<code>#2 &lt;signal handler called&gt;</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('結束前決定要不要換執行緒', {
    goal: 'ISR 做完後，如果它讓某個更重要的執行緒變成能跑，返回時就換成那個執行緒；否則回到被打斷的地方。',
    problem: 'ISR 可能叫醒一個等待中的執行緒（例如對 semaphore 做 give）。如果那個執行緒比被打斷的更重要，就該換它跑。' +
      '但現在 ISR 還沒返回：底下可能還壓著別的 ISR（巢狀中斷），被打斷執行緒的 r4–r11 也要等 ISR 返回才確定還原，不能在這裡直接換。Ch4 用過的辦法是：設 PendSV，讓換人這件事等所有 ISR 都結束後才發生。' })
  .code({
    file: EX, fn: 'Z_GENERIC_SECTION(.text._HandlerModeExit) void z_arm_exc_exit(void)',
    skip: [['/* PENDSVSET is write-one-to-set and writing zero to the', '*/']],
    focus: {
      cmp: { has: 'if (_kernel.ready_q.cache != _kernel.cpus->current) {', refs: ['x-cache', 'x-cur'] },
      set: { has: 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;', refs: ['x-icsr'] },
    },
  })
  .p(`Ch5 講過，每次有執行緒變成能跑，排程器都會把「下一個該跑的人」寫進 ${r('x-cache', '<code>_kernel.ready_q.cache</code>')}。這裡只比一件事：它是不是${r('x-cur', '目前的執行緒')}。不同，就把 ${r('x-icsr', '<code>ICSR</code> 的 PENDSVSET 位元')}設 1；PendSV 的中斷優先級最低，所以它會等目前和所有疊在下面的 ISR 都返回後才執行，在那裡換人。` +
     '<code>_isr_wrapper</code> 用 <code>b.w</code> 跳過來，不是 <code>bl</code>：<code>z_arm_exc_exit</code> 結束時的 <code>bx lr</code> 直接用 EXC_RETURN 返回執行緒。',
     { cite: [WR, 'z_arm_exc_exit();'] })
  .fig({
    type: 'struct', id: 'exit', name: '進入 z_arm_exc_exit 時（GDB，IRQ 39）',
    fields: [
      { id: 'x-ipsr', name: 'IPSR', val: '0x37', note: '仍在處理 IRQ 39' },
      { id: 'x-cache', name: '_kernel.ready_q.cache', val: 'ztest_thread', note: '下一個該跑的還是它' },
      { id: 'x-cur', name: '_kernel.cpus[0].current', val: 'ztest_thread', note: '執行測試案例的執行緒，也就是被打斷的那一個' },
      { id: 'x-icsr', name: 'ICSR', val: '0x0400f837', note: '第 28 位 PENDSVSET = 0：不換人', cls: 'ok' },
      { id: 'x-lr', name: 'LR', val: '0xfffffffd', note: 'bx lr 時回到 test_irq + 50' },
    ],
    caption: '只要 ISR 沒有叫醒更重要的執行緒，ready_q.cache 就仍等於 current，PENDSVSET 維持 0，bx lr 直接回到被中斷的那一行。',
  })
  .aside('先停在 <code>isr4</code>，再設 <code>z_arm_exc_exit</code> 斷點。這樣第一次停下時，IPSR 是 15 而不是 55，呼叫者是 <code>sys_clock_isr</code>：<code>isr4</code> 正在 <code>printk</code> 時，SysTick 到期並打斷了它。SysTick 的優先級位元組比 IRQ 39 的 <code>0x40</code> 小，比較重要，所以可以插隊，這就是巢狀中斷。' +
    '這也是 <code>z_arm_exc_exit</code> 只設 PendSV、不直接換人的原因：SysTick 的那一次收尾時，底下還壓著 <code>isr4</code>。什麼時候被插隊和執行速度有關，你跑的時候不一定會遇到。',
    { kind: 'deep', title: '進階（可跳過）：GDB 看到的巢狀中斷' })
  .conclude('z_arm_exc_exit 只在 ready_q.cache 和 current 不同時設 PendSV；IRQ 39 結束時兩者都是 ztest_thread，不設 PendSV，返回 test_irq 繼續。',
    { proof: '<code>_isr_wrapper+0x16</code>（<code>0x10f2</code>）單步進 <code>z_arm_exc_exit</code>：IPSR <code>0x37</code>、<code>cache</code> = <code>current</code> = <code>0x20000250</code>、<code>ICSR</code> = <code>0x0400f837</code>（bit 28 = 0）' })

  .verify('從觸發到返回，IRQ 39 的每一站都在 GDB 量到：' +
    '<ol><li>進 <code>_isr_wrapper</code>：IPSR = 55、LR = <code>0xfffffffd</code>、MSP 在中斷堆疊頂端。</li>' +
    '<li>減 16 得 39，查 <code>_sw_isr_table[39]</code>：r0 = <code>0xca55e77e</code>、r1 = <code>isr4</code>+1。</li>' +
    '<li><code>isr4</code> 的呼叫堆疊經過 <code>_isr_wrapper</code>。</li>' +
    '<li>收尾：cache = current，不設 PendSV。</li></ol>',
    { fig: {
      type: 'chain', id: 'vfy', title: 'isr4 斷點的 bt（B8）',
      items: [
        { id: 'c4', fn: 'isr4(param=0xca55e77e)', file: 'main.c:200', depth: 0, cls: 'hot' },
        { id: 'c3', fn: '_isr_wrapper()', file: 'isr_wrapper.c:81', depth: 1 },
        { id: 'c2', fn: '<signal handler called>', depth: 2, note: 'GDB 用這行表示硬體例外的邊界' },
        { id: 'c1', fn: 'barrier_dsync_fence_full() ← test_irq()', file: 'main.c:238', depth: 3 },
      ],
    } })
  .next('IRQ 39 走的是「共用入口 + 查表」這條路，多了 10 條指令，其中兩次讀 <code>_sw_isr_table</code>（<code>arg</code> 和 <code>isr</code>）。第 41、42 號走的是另一條路：向量表直接指向 ISR。下回看 direct ISR 省掉了什麼、要自己補上什麼，以及不管哪一種 ISR，都絕對不能做的事。')
  .emit();
