// 第 5 回：跳過查表：direct ISR 與 ISR 的限制
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-isr/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TEST = 'zephyr/tests/arch/common/gen_isr_table/src/main.c';
const AIRQ = 'zephyr/include/zephyr/arch/arm/irq.h';
const SWT = 'zephyr/include/zephyr/sw_isr_table.h';
const EXCH = 'zephyr/arch/arm/include/cortex_m/exception.h';
const SEM = 'zephyr/kernel/sem.c';
const SCHED = 'zephyr/kernel/sched.c';
const EX = 'zephyr/arch/arm/core/cortex_m/exc_exit.c';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，IRQ 39 發生時 CPU 跳到共用入口 <code>_isr_wrapper</code>：它讀 IPSR 減 16 得到 39，查 <code>_sw_isr_table[39]</code>，把 <code>arg</code> 放進 r0 再呼叫 <code>isr4</code>，最後跳到 <code>z_arm_exc_exit</code> 決定要不要設 PendSV。' +
          '這條路每次多 10 條指令，其中兩次讀 <code>_sw_isr_table</code>。這回看另一條路：向量表那一格直接放 ISR 的位址，CPU 一步就到。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓向量表那一格直接指向 ISR', {
    goal: '第 42 號中斷的向量表格子裡放的是 isr1 的位址，不是 _isr_wrapper。',
    problem: '第 2、3 回說過，<code>gen_isr_tables.py</code> 依照 <code>.intList</code> 裡每筆紀錄填兩張表。一般 ISR 要一個參數，所以填 <code>_sw_isr_table</code>，向量表那格留給 <code>_isr_wrapper</code>。' +
      '要讓 CPU 直接跳到 ISR，紀錄裡就得有一個記號告訴腳本：「這一筆填到向量表，不要經過 wrapper」。' })
  .code({
    file: TEST, fn: 'ZTEST(gen_isr_table, test_build_time_direct_interrupt)', from: 'IRQ_DIRECT_CONNECT(IRQ_LINE(ISR1_OFFSET), 0, isr1, IRQ_FLAGS);', to: '"check direct interrpt isr1 failed");',
    focus: { conn: { has: 'IRQ_DIRECT_CONNECT(IRQ_LINE(ISR1_OFFSET), 0, isr1, IRQ_FLAGS);', refs: ['a-42'] } },
  })
  .p(`測試用 ${r('a-42', '<code>IRQ_DIRECT_CONNECT</code>')} 登記 <code>isr1</code>。和 <code>IRQ_CONNECT</code> 比，它少了參數那一欄：direct ISR 沒有參數。在 ARM 上它展開成：`)
  .code({
    file: AIRQ, fn: '#define ARCH_IRQ_DIRECT_CONNECT(irq_p, priority_p, isr_p, flags_p) \\', end: '#ifdef CONFIG_PM', to: '}',
    focus: {
      decl: { has: 'Z_ISR_DECLARE_DIRECT(irq_p, ISR_FLAG_DIRECT, isr_p); \\', refs: ['a-flag'] },
    },
  })
  .code({
    file: SWT, fn: '#define Z_ISR_DECLARE_DIRECT(irq, flags, func) \\', near: 294, end: 'Z_ISR_DECLARE(irq, ISR_FLAG_DIRECT | (flags), func, NULL)',
    focus: { dir: { has: 'Z_ISR_DECLARE(irq, ISR_FLAG_DIRECT | (flags), func, NULL)', refs: ['a-flag'] } },
  })
  .p(`最後還是第 2 回的 <code>Z_ISR_DECLARE</code>：在 <code>.intList</code> 放一筆 <code>struct _isr_list</code>。差別只有兩欄：${r('a-flag', '<code>flags</code> 多了 <code>ISR_FLAG_DIRECT</code>（值為 1）')}，<code>param</code> 固定是 <code>NULL</code>。` +
     '腳本看到 flags 是 1，就把 <code>func</code> 的位址寫進向量表那一格，<code>_sw_isr_table</code> 那一格留給預設的 <code>z_irq_spurious</code>。優先級的設定和一般 ISR 一樣，執行時才寫進 NVIC。')
  .fig({
    type: 'table', id: 'il', title: 'zephyr_pre0.elf 的 .intList 的 3 筆，和最後向量表的對應格（B8）',
    cols: ['irq', 'flags', 'func', 'param', '向量表那一格（IRQ n 在第 16 + n 格）'],
    rows: [
      { cells: ['39', '0', '<code>0x125</code>（isr4）', '<code>0xca55e77e</code>', '第 55 格 = <code>0x10dd</code>（<code>_isr_wrapper</code>）'], cls: 'dim' },
      { id: 'a-flag', cells: ['41', '<b>1</b>', '<code>0x1ed</code>（isr2）', '<code>0</code>', '第 57 格 = <code>0x1ed</code>'] },
      { id: 'a-42', cells: ['42', '<b>1</b>', '<code>0x219</code>（isr1）', '<code>0</code>', '第 58 格 = <code>0x219</code>'], cls: 'hot' },
    ],
    caption: '比較 flags = 0 與 flags = 1：direct ISR 不經過 _isr_wrapper，函式位址直接寫進硬體向量表第 16 + n 格。',
  })
  .conclude('IRQ_DIRECT_CONNECT 在 .intList 留下 flags = 1、param = NULL 的紀錄；腳本據此把 isr1 的位址直接寫進向量表第 58 格。',
    { proof: '<code>objdump -s -j .intList zephyr_pre0.elf</code> 最後一筆 <code>{42, 1, 0x219, 0}</code>；最後的 <code>zephyr.elf</code> 裡 <code>_irq_vector_table[42]</code> = <code>0x219</code>，<code>[41]</code> = <code>0x1ed</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓 ISR 函式本身能被硬體直接呼叫', {
    goal: 'isr1 被 CPU 直接呼叫時，堆疊對齊和返回都正確，呼叫堆疊上沒有 _isr_wrapper。',
    problem: '<code>isr4</code> 是被 <code>_isr_wrapper</code> 這個 C 函式呼叫的；<code>isr1</code> 是被硬體直接呼叫的，兩者不一樣。ARM 的呼叫慣例要求呼叫函式時 SP 是 8 的倍數，所以普通 C 函式假設進來時 SP 已經對齊。' +
      '<code>isr1</code> 前面沒有呼叫它的 C 函式，GCC 不能直接用這個假設；它自己又要呼叫 <code>printk</code>。所以要告訴 GCC：這是一個中斷函式。另外，<code>_isr_wrapper</code> 收尾時會跳到 <code>z_arm_exc_exit</code>，direct ISR 沒有這一步，也要自己補（下一節）。' })
  .code({
    file: AIRQ, fn: '#define ARCH_ISR_DIRECT_DECLARE(name) \\', end: '#if defined(CONFIG_DYNAMIC_DIRECT_INTERRUPTS)', to: 'static inline int name##_body(void)', toNear: 252,
    focus: {
      attr: { has: '__attribute__ ((interrupt ("IRQ"))) void name(void) \\', refs: ['b-al'] },
      body: { has: 'check_reschedule = name##_body(); \\', refs: ['b-body'] },
      foot: { has: 'ISR_DIRECT_FOOTER(check_reschedule); \\', refs: ['b-ret'] },
      tail: { has: 'static inline int name##_body(void)', near: 252, refs: ['b-body'] },
    },
  })
  .p(`<code>ISR_DIRECT_DECLARE(isr1)</code> 展開後產生兩個函式。巨集的最後一行是 ${r('b-body', '<code>static inline int isr1_body(void)</code>')}，後面沒有分號，所以使用者接著寫的大括號就成了 <code>isr1_body</code> 的函式本體，回傳一個 int；真正放進向量表的 <code>isr1</code> 包在外面，前後是 header 和 footer。` +
     `${r('b-al', '<code>__attribute__((interrupt("IRQ")))</code>')} 告訴 GCC 這個函式會被硬體直接呼叫，GCC 會在開頭補上對齊 SP 的指令，等一下在機器碼裡看得到。測試裡的 <code>isr1</code>：`)
  .code({
    file: TEST, fn: 'ISR_DIRECT_DECLARE(isr1)', end: '}',
    focus: { r0: { has: 'return 0;', near: 175, refs: ['b-ret'] } },
  })
  .fig({
    type: 'table', id: 'dis1', title: 'isr1 的機器碼（objdump，B8，節錄）',
    cols: ['指令', '做什麼'],
    rows: [
      { id: 'b-al', cells: ['<code>mov r0, sp</code>；<code>bic.w r1, r0, #7</code>；<code>mov sp, r1</code>', '把 SP 的低 3 位清 0，對齊到 8 B'], cls: 'hot' },
      { cells: ['<code>push {r0, lr}</code>', '存原本的 SP 和 LR（EXC_RETURN）'] },
      { id: 'b-body', cells: ['<code>bl printk</code>；計數器加 1', '<code>isr1_body</code> 被內嵌在這裡'] },
      { id: 'b-ret', cells: ['<code>ldmia sp!, {r0, lr}</code>；<code>mov sp, r0</code>；<code>bx lr</code>', '回傳值是 0，footer 不呼叫任何東西；還原 SP，用 EXC_RETURN 返回'] },
    ],
    caption: 'isr1_body 回傳 0，編譯器展開時直接省掉 z_arm_int_exit 呼叫，跑完主體還原 SP 就立刻 bx lr 返回。',
  })
  .aside('在 <code>B8</code> 上，就算 GCC 不補這幾條指令，SP 也已經對齊了：硬體自己會做。<code>CCR</code>（Configuration and Control Register，CPU 的行為設定暫存器）裡有一個 <code>STKALIGN</code> 位元，設成 1 之後，硬體進入例外時會自動把堆疊對齊到 8 B。' +
    '<code>B8</code> 開了 <code>CONFIG_STACK_ALIGN_DOUBLE_WORD</code>，開機時 <code>z_arm_interrupt_stack_setup</code>（<code>arch/arm/include/cortex_m/stack.h</code>）就把這個位元設成 1。所以走 <code>_isr_wrapper</code> 的 ISR 不需要、也沒有另外做對齊。',
    { kind: 'deep', title: '進階（可跳過）：硬體自己也會對齊堆疊' })
  .conclude('ISR_DIRECT_DECLARE 用 interrupt 屬性讓 GCC 補上 SP 對齊，再把使用者的函式本體包在 header 和 footer 之間；CPU 直接跳進 isr1，IPSR = 58，呼叫堆疊上沒有 _isr_wrapper。',
    { proof: '<code>isr1</code> 斷點：<code>p/x $xpsr &amp; 0x1ff</code> → <code>0x3a</code>（58）、<code>$lr</code> = <code>0xfffffffd</code>；<code>bt</code>：<code>#0 isr1</code>、<code>#1 &lt;signal handler called&gt;</code>、<code>#2 test_irq</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('由 ISR 自己決定要不要檢查換人', {
    goal: 'isr2 回傳 1，結束前呼叫 z_arm_int_exit 檢查要不要換人；isr1 回傳 0，不檢查。',
    problem: '上回 <code>_isr_wrapper</code> 每次都跳到 <code>z_arm_exc_exit</code> 比較 <code>ready_q.cache</code> 和 <code>current</code>。direct ISR 沒有 wrapper，這一步誰來做？' +
      '如果 ISR 根本沒有叫醒任何執行緒，這一步就是白做。所以 Zephyr 把決定權交給 ISR：它最清楚自己有沒有叫醒別人。' })
  .code({
    file: AIRQ, fn: 'static inline void arch_isr_direct_footer(int maybe_swap)',
    note: '<code>B8</code> 沒開 <code>CONFIG_TRACING</code>，所以 <code>CONFIG_TRACING_ISR</code> 沒有定義，兩段 <code>sys_trace_isr_*</code> 都不編譯，上面顯示成灰色。',
    focus: {
      chk: { has: 'if (maybe_swap != 0) {', refs: ['c-ret'] },
      ex:  { has: 'z_arm_int_exit();', near: 226, refs: ['c-exit'] },
    },
  })
  .p(`footer 只看一件事：${r('c-ret', '<code>_body</code> 的回傳值')}。不是 0 就呼叫 ${r('c-exit', '<code>z_arm_int_exit</code>')}。它就是上回的 <code>z_arm_exc_exit</code>，同一個函式有兩個名字。<code>isr2</code> 是回傳 1 的例子：`,
     { cite: [EX, 'FUNC_ALIAS(z_arm_exc_exit, z_arm_int_exit, void);'] })
  .code({
    file: TEST, fn: 'ISR_DIRECT_DECLARE(isr2)', end: '#ifdef ISR3_OFFSET', to: '}',
    focus: { r1: { has: 'return 1;', refs: ['c-ret'] } },
  })
  .p('<code>isr2</code> 沒有叫醒任何執行緒，這裡回傳 1 只是為了測試這條路。對照兩個函式的機器碼，<code>isr2</code> 在還原 SP 之前多了一條 <code>bl z_arm_exc_exit</code>，<code>isr1</code> 沒有。' +
     'TRACING 沒開，所以 header 和 tracing 的那兩行都是空的。')
  .fig({
    type: 'struct', id: 'x2', name: 'isr2 呼叫的 z_arm_int_exit 停下時（GDB，IRQ 41）',
    fields: [
      { id: 'c-ret', name: 'isr2_body 的回傳值', val: '1', cls: 'hot' },
      { id: 'c-exit', name: 'IPSR', val: '0x39 = 57', note: '仍在處理 IRQ 41，由 isr2 呼叫' },
      { id: 'c-cache', name: '_kernel.ready_q.cache', val: 'ztest_thread' },
      { id: 'c-cur', name: '_kernel.cpus[0].current', val: 'ztest_thread' },
      { id: 'c-icsr', name: 'ICSR', val: '0x0400f839', note: 'bit 28 PENDSVSET = 0：不換人', cls: 'ok' },
    ],
    caption: 'isr2_body 回傳 1，結束前多走一趟 z_arm_int_exit；但因 cache 仍等於 current，檢查後同樣不發動 PendSV。',
  })
  .conclude('footer 只在 _body 回傳非 0 時呼叫 z_arm_int_exit；isr2 回傳 1，在 IPSR 57 時進入 z_arm_int_exit，但 cache = current，所以不設 PendSV。',
    { proof: '先停在 <code>isr2</code>，再設 <code>z_arm_exc_exit</code> 斷點，下一次停下時仍在 <code>isr2</code> 裡：IPSR <code>0x39</code>、<code>cache</code> = <code>current</code> = <code>0x20000250</code>、<code>ICSR</code> = <code>0x0400f839</code>；objdump：<code>isr1</code> 裡沒有 <code>bl z_arm_exc_exit</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('ISR 裡不能等待', {
    goal: '知道為什麼 ISR 不能用會阻塞的 API，以及 Zephyr 怎麼擋住它。',
    problem: 'ISR 不是執行緒。它借用被打斷的那個執行緒的時間，用的是中斷堆疊。這時候 <code>_current</code> 還是被打斷的執行緒（上一節量到是 <code>ztest_thread</code>）。' +
      '如果 ISR 呼叫 <code>k_sem_take(..., K_FOREVER)</code>，排程器會把 <code>_current</code> 放進等待佇列：睡著的是被打斷的無辜執行緒，ISR 自己還沒做完。' +
      '所以 kernel 需要一個方法知道「現在是不是在 ISR 裡」。' })
  .code({ file: EXCH, fn: 'static ALWAYS_INLINE bool arch_is_in_isr(void)',
    focus: { ip: { has: 'return (__get_IPSR()) ? (true) : (false);', refs: ['d-ipsr'] } } })
  .p(`判斷方法和上回 <code>_isr_wrapper</code> 算 IRQ 號碼用的是同一個暫存器：${r('d-ipsr', 'IPSR 不是 0 就是在處理例外')}。公開的 API <code>k_is_in_isr()</code> 直接回傳它。` +
     '這個判斷用在三個地方。第一，會等待的 API 一開頭就檢查：',
     { cite: ['zephyr/kernel/thread.c', 'return arch_is_in_isr();'] })
  .code({
    file: SEM, fn: 'int z_impl_k_sem_take(struct k_sem *sem, k_timeout_t timeout)', to: '}', toNear: 182,
    focus: {
      as: { has: 'K_TIMEOUT_EQ(timeout, K_NO_WAIT)), "");', refs: ['d-ast'] },
      eb: 'ret = -EBUSY;',
    },
  })
  .p(`${r('d-ast', '<code>__ASSERT</code>')} 的條件是「不在 ISR 裡，或者 timeout 是 <code>K_NO_WAIT</code>」。在 ISR 裡用 <code>K_NO_WAIT</code> 是可以的：拿得到就拿，拿不到就走 <code>K_NO_WAIT</code> 那一支，馬上回傳 <code>-EBUSY</code>，不會等。` +
     '<code>B8</code> 開了 <code>CONFIG_ASSERT</code>，違反時會停下來；沒開 ASSERT 的 build 這行是空的。所以第二道防線放在真正讓執行緒睡著的地方，不管有沒有開 ASSERT 都檢查：')
  .code({
    file: SCHED, fn: 'int z_pend_curr(struct k_spinlock *lock, k_spinlock_key_t key,', to: '}', toNear: 381,
    skip: [['/* A blocking pend from ISR context is a programming error with no', '*/'], ['/* We do a "lock swap"', '*/']],
    focus: { pn: { has: 'k_panic();', refs: ['d-pend'] } },
  })
  .p(`${r('d-pend', '<code>k_panic()</code>')} 直接讓系統進入致命錯誤，因為這種錯誤沒有安全的退路。第三個地方相反，它不是擋錯，而是讓 ISR 裡合法的 API 不要當場換人：`)
  .code({ file: SCHED, fn: 'static inline bool resched(uint32_t key)',
    focus: { rs: { has: 'return arch_irq_unlocked(key) && !arch_is_in_isr();' } } })
  .p(`<code>z_reschedule</code> 要三個條件都成立才呼叫 <code>z_swap</code> 當場換人：中斷沒鎖、不在 ISR 裡（這兩個就是 <code>resched</code>），而且 <code>cache</code> ≠ <code>current</code>（Ch5 第 2 回看過的比較）。所以 ISR 裡用 <code>k_sem_give</code> 叫醒了更重要的執行緒時，<code>resched</code> 回傳 false，不當場換人。` +
     '換人的事留給 ISR 結束時的 <code>z_arm_exc_exit</code>（或 direct ISR 回傳 1 時的 <code>z_arm_int_exit</code>）設 PendSV。這就是上一節回傳值的真正用途。',
     { cite: [[SCHED, 'if (resched(key.key) && need_swap()) {'], [SCHED, 'return new_thread != _current;']] })
  .fig({
    type: 'struct', id: 'in', name: '在 isr2 裡量到的狀態（GDB，IRQ 41）',
    fields: [
      { id: 'd-ipsr', name: 'IPSR', val: '0x39 = 57', note: '不是 0', cls: 'hot' },
      { id: 'd-ast', name: 'k_is_in_isr()', val: 'true', note: 'GDB 在 isr2 裡呼叫', cls: 'hot' },
      { id: 'd-pend', name: '_current', val: 'ztest_thread', note: '被打斷的執行緒，不是 ISR' },
      { id: 'd-stk', name: '使用中的堆疊', val: 'MSP（z_interrupt_stacks）', note: '上回在 _isr_wrapper 量到 MSP 在它的頂端' },
    ],
    caption: 'ISR 沒有自己的 k_thread：執行 isr2 時堆疊已換成 MSP，_current 卻仍指著被打斷的 ztest_thread，這就是 ISR 不能睡眠等待的根本原因。',
  })
  .conclude('arch_is_in_isr 用 IPSR 是否為 0 判斷是否在 ISR 裡；k_sem_take 只允許 ISR 用 K_NO_WAIT，z_pend_curr 在 ISR 裡直接 k_panic，resched 讓 ISR 裡不當場換人。在 isr2 裡 k_is_in_isr() 是 true，_current 仍是 ztest_thread。',
    { proof: '<code>isr2</code> 斷點：<code>p k_is_in_isr()</code> → <code>true</code>；<code>p/x $xpsr &amp; 0x1ff</code> → <code>0x39</code>；同一次中斷裡，<code>z_arm_int_exit</code> 斷點讀到 <code>_kernel.cpus[0].current</code> = <code>0x20000250</code>' })

  .verify('兩條路在 GDB 和 objdump 都量到了：',
    { fig: {
      type: 'table', id: 'cmp', title: '一般 ISR 與 direct ISR（B8）',
      cols: ['', 'isr4（IRQ_CONNECT）', 'isr1 / isr2（IRQ_DIRECT_CONNECT）'],
      rows: [
        { cells: ['.intList flags', '0', '1'] },
        { cells: ['向量表那一格', '<code>_isr_wrapper</code>（<code>0x10dd</code>）', 'ISR 本身（<code>0x219</code>、<code>0x1ed</code>）'] },
        { cells: ['參數', '從 <code>_sw_isr_table</code> 讀出放進 r0', '沒有'] },
        { cells: ['bt 上的 <code>_isr_wrapper</code>', '有', '沒有'], cls: 'hot' },
        { cells: ['結束時檢查換人', '每次（<code>z_arm_exc_exit</code>）', '只有回傳非 0 時（isr2 有、isr1 沒有）'], cls: 'hot' },
        { cells: ['ISR 裡能不能等待', '不能', '不能'] },
      ],
      caption: '兩條路只差在「誰幫你傳參數與收尾」；進入例外後同樣借用中斷堆疊、同樣受限於不能睡眠等待。',
    } })
  .next('到這裡，ISR 的兩條路都走完了，也知道 ISR 裡不能等待。可是真的驅動常常有「收到中斷後要做一大堆事，而且中間需要等待」的情況。下回看 Zephyr 的答案：ISR 只做最少的事，把剩下的工作交給一個執行緒。這是 <code>k_work</code> 和系統工作佇列。')
  .emit();
