// 第 2 回：把 IRQ_CONNECT 的參數留在 ELF 裡
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-isr/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TEST = 'zephyr/tests/arch/common/gen_isr_table/src/main.c';
const IRQH = 'zephyr/include/zephyr/irq.h';
const AIRQ = 'zephyr/include/zephyr/arch/arm/irq.h';
const SWT = 'zephyr/include/zephyr/sw_isr_table.h';
const ISRT = 'zephyr/arch/common/isr_tables.c';
const ILD = 'zephyr/include/zephyr/linker/intlist.ld';
const MGR = 'zephyr/arch/arm/core/cortex_m/irq_manage.c';
const EXC = 'zephyr/include/zephyr/arch/arm/cortex_m/exception.h';

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，Cortex-M 收到例外 n 時跳到向量表第 n 格；外部中斷 IRQ n 在第 16 + n 格。<code>B8</code> 的 43 格外部中斷大多指向共用入口 <code>_isr_wrapper</code>，它再查 <code>_sw_isr_table[n]</code> 的 {arg, isr}。' +
          '兩張表都是 build 時產生的 C 檔。這回追問：產生表格的工具，怎麼知道測試程式要把 <code>isr4</code> 和 <code>0xca55e77e</code> 放在第 39 格？')

  // ── 1 ────────────────────────────────────────────────
  .section('分清楚哪些事在編譯時做、哪些在執行時做', {
    goal: '知道 IRQ_CONNECT 展開後分成兩半：一半在編譯時留下紀錄，一半在執行時設定硬體。',
    problem: '測試程式在一個函式中間寫 <code>IRQ_CONNECT(39, 1, isr4, 0xca55e77e, 0)</code>，看起來像執行時才跑的一行程式。可是上回的表格在 <code>main</code> 之前就已經填好了。' +
      '所以 <code>IRQ_CONNECT</code> 不可能只是一個普通的函式呼叫：它必須有一部分在編譯時就把「39 號 → isr4、參數 0xca55e77e」記下來。' })
  .code({
    file: TEST, fn: 'ZTEST(gen_isr_table, test_build_time_interrupt)', from: 'IRQ_CONNECT(IRQ_LINE(ISR4_OFFSET), 1, isr4, ISR4_ARG, IRQ_FLAGS);', to: 'irq_enable(IRQ_LINE(ISR4_OFFSET));',
    focus: { conn: { has: 'IRQ_CONNECT(IRQ_LINE(ISR4_OFFSET), 1, isr4, ISR4_ARG, IRQ_FLAGS);', refs: ['h-decl', 'h-prio'] },
             en: { has: 'irq_enable(IRQ_LINE(ISR4_OFFSET));', refs: ['h-en'] } },
  })
  .p('這段程式在 <code>ZTEST</code> 裡；<code>ZTEST</code> 是 ztest 測試框架用來定義一個測試案例的巨集。<code>IRQ_LINE(ISR4_OFFSET)</code> 在 Cortex-M 是 <code>43 - (3 + 1)</code> = 39，<code>ISR4_ARG</code> 是 <code>0xca55e77e</code>，<code>IRQ_FLAGS</code> 是 0。<code>IRQ_CONNECT</code> 直接換成架構自己的 <code>ARCH_IRQ_CONNECT</code>：',
     { cite: [[TEST, '(TEST_NUM_IRQS - ((offset) + 1))'], [TEST, '0xca55e77e'], [IRQH, 'ARCH_IRQ_CONNECT(irq_p, priority_p, isr_p, isr_param_p, flags_p)']] })
  .code({
    file: AIRQ, fn: '#define ARCH_IRQ_CONNECT(irq_p, priority_p, isr_p, isr_param_p, flags_p)', end: '}',
    focus: {
      chk:  { has: '_CHECK_PRIO(priority_p, flags_p) \\', refs: ['h-chk'] },
      decl: { has: 'Z_ISR_DECLARE(irq_p, 0, isr_p, isr_param_p); \\', refs: ['h-decl'] },
      prio: { has: 'z_arm_irq_priority_set(irq_p, priority_p, flags_p); \\', refs: ['h-prio'] },
    },
  })
  .fig({
    type: 'table', id: 'halves', title: 'IRQ_CONNECT(39, 1, isr4, 0xca55e77e, 0) 加上 irq_enable(39) 做的事',
    cols: ['那一行', '什麼時候生效', '做什麼'],
    rows: [
      { id: 'h-chk', cells: ['<code>BUILD_ASSERT</code>、<code>_CHECK_PRIO</code>', '編譯時', '參數不合法（例如優先級太大）就讓編譯失敗'] },
      { id: 'h-decl', cells: ['<code>Z_ISR_DECLARE</code>', '編譯時', '在 ELF 裡留下一筆 {39, 0, isr4, 0xca55e77e} 的紀錄（本回 §2、§3）'], cls: 'hot' },
      { id: 'h-prio', cells: ['<code>z_arm_irq_priority_set</code>', '執行時', '把優先級寫進 NVIC（本回 §4）'] },
      { id: 'h-en', cells: ['<code>irq_enable</code>', '執行時', '在 NVIC 打開 39 號中斷（本回 §4）'] },
    ],
    caption: '同一個巨集把「填哪張表、帶什麼參數」留在編譯期的 ELF 紀錄裡，只把「寫硬體 NVIC 暫存器」留到執行期。',
  })
  .p(`${r('h-chk', '前兩行')}是編譯時的檢查，不產生任何指令。${r('h-decl', '<code>Z_ISR_DECLARE</code>')} 是這一回的主角，它也不產生指令，只產生資料。${r('h-prio', '設定優先級')}才是真的會在執行時跑的程式。`)
  .conclude('IRQ_CONNECT 展開後，Z_ISR_DECLARE 在編譯時留下紀錄、z_arm_irq_priority_set 在執行時設定 NVIC 優先級；開關中斷另由 irq_enable 負責。',
    { proof: 'GDB 停在 <code>main</code>（測試還沒跑）：<code>_sw_isr_table[39]</code> 已經是 <code>{0xca55e77e, 0x125}</code>，但 NVIC <code>ISER1</code>（<code>0xE000E104</code>）= 0、第 39 號的優先級位元組（<code>0xE000E427</code>）= <code>0x20</code>，還是開機的預設值' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓每次登記在 ELF 裡留下一筆紀錄', {
    goal: '原始碼裡每寫一行 IRQ_CONNECT，編譯器就在一個特殊的 section 裡放一筆 16 B 的 {irq, flags, func, param}。',
    problem: '我們要的是資料，不是程式：一筆「39 號 → isr4、參數 0xca55e77e」的紀錄，存在編譯出來的檔案裡，讓之後的工具讀。' +
      '它還必須滿足兩個條件：每寫一行登記就有一筆、沒有程式用到它也不能被編譯器丟掉。' })
  .code({
    file: SWT, fn: '#define Z_ISR_DECLARE(irq, flags, func, param) \\', near: 286, end: '{irq, flags, (void *)&func, (const void *)param}',
    focus: {
      st:  { has: 'static Z_DECL_ALIGN(struct _isr_list) Z_GENERIC_SECTION(.intList) \\', refs: ['l-sec'] },
      nm:  { has: '__used _MK_ISR_NAME(func, __COUNTER__) = \\', refs: ['l-name'] },
      val: { has: '{irq, flags, (void *)&func, (const void *)param}', refs: ['l-irq', 'l-flags', 'l-func', 'l-param'] },
    },
  })
  .p(`這一行宣告了一個 <code>static</code> 的 <code>struct _isr_list</code> 變數，並用初始值${r('l-irq', '把四個參數填進去')}。幾個關鍵字各有用處：`)
  .p(`<code>static</code> 變數就算寫在函式裡，也不是執行時才建立：它和全域變數一樣，在編譯時就有固定的存放位置和初始值，所以「記下來」這件事不需要跑任何程式。` +
     `${r('l-sec', '<code>Z_GENERIC_SECTION(.intList)</code>')} 把它放進名為 <code>.intList</code> 的 section，所有登記集中在一起。` +
     `${r('l-name', '<code>__COUNTER__</code>')} 是編譯器內建的計數器，每用一次加 1，所以每筆紀錄的變數名稱都不同，例如 <code>__isr_isr4_irq_3</code>。<code>__used</code> 告訴編譯器「就算沒人讀它，也要保留」。`,
     { cite: [SWT, '#define __MK_ISR_NAME(x, y) __isr_ ## x ## _irq_ ## y'] })
  .code({
    file: SWT, fn: 'struct _isr_list {',
    focus: {
      irq: { has: 'int32_t irq;', refs: ['l-irq'] },
      fl:  { has: 'int32_t flags;', refs: ['l-flags'] },
      fn:  { has: 'void *func;', refs: ['l-func'] },
      pa:  { has: 'const void *param;', refs: ['l-param'] },
    },
  })
  .fig({
    type: 'struct', id: 'rec', name: 'struct _isr_list（isr4 那一筆，16 B）',
    fields: [
      { id: 'l-irq', name: 'irq', type: 'int32_t', val: '39 (0x27)' },
      { id: 'l-flags', name: 'flags', type: 'int32_t', val: '0', note: '一般 ISR；direct 是 1（第 5 回）' },
      { id: 'l-func', name: 'func', type: 'void *', val: '0x125', note: 'isr4 的位址 0x124 + 1', cls: 'hot' },
      { id: 'l-param', name: 'param', type: 'const void *', val: '0xca55e77e', cls: 'hot' },
      { id: 'l-sec', name: '所在 section', val: '.intList', cls: 'info' },
      { id: 'l-name', name: '變數名稱', val: '__isr_isr4_irq_3', note: '3 是 __COUNTER__ 當下的值；nm 印出 __isr_isr4_irq_3.7，尾巴是 GCC 加的', cls: 'info' },
    ],
    caption: '最後兩列是編譯器給這個靜態變數的存放區段與唯一名稱，實際占用的 16 B 只有前四個欄位。',
  })
  .aside('<code>sw_isr_table.h</code> 裡有兩個版本的 <code>Z_ISR_DECLARE</code>。另一個版本給 <code>CONFIG_ISR_TABLES_LOCAL_DECLARATION=y</code> 用：紀錄裡改存「表格那一格要放進哪個 section 的名字」，由 linker 直接把 {arg, isr} 放到位。<code>B8</code> 沒開這個選項，所以用上面這個 4 欄的版本，<code>.config</code> 裡是 <code># CONFIG_ISR_TABLES_LOCAL_DECLARATION is not set</code>。',
    { kind: 'deep', title: '進階（可跳過）：另一種登記方式' })
  .conclude('Z_ISR_DECLARE 在 .intList section 放一個 static 的 struct _isr_list，存 {irq, flags, func, param}；isr4 那一筆是 {39, 0, 0x125, 0xca55e77e}。',
    { proof: '<code>objdump -s -j .intList zephyr_pre0.elf</code> 的第二筆：<code>27000000 00000000 25010000 7ee755ca</code>（小端序，也就是低位元組在前：39、0、<code>0x125</code>、<code>0xca55e77e</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓所有紀錄集中成一塊，前面加上表頭', {
    goal: '連結後，所有 .o 的紀錄排在一起，最前面有一個表頭寫著表格有幾格。',
    problem: '每個 <code>.c</code> 編譯成自己的 <code>.o</code>，每個 <code>.o</code> 裡都可能有幾筆 <code>.intList</code>。讀紀錄的工具需要一塊連續的資料，並且要知道表格總共幾格（<code>CONFIG_NUM_IRQS</code>）、IRQ 號碼從幾開始。' })
  .code({
    file: ISRT, fn: 'Z_GENERIC_SECTION(.irq_info) __used struct int_list_header _iheader = {',
    focus: {
      ts: { has: '.table_size = IRQ_TABLE_SIZE,', refs: ['m-hdr'] },
      of: { has: '.offset = CONFIG_GEN_IRQ_START_VECTOR,', refs: ['m-hdr'] },
    },
  })
  .p(`表頭 <code>_iheader</code> 放在另一個 section <code>.irq_info</code>，內容是${r('m-hdr', '表格大小 43 和起始號碼 0')}（<code>IRQ_TABLE_SIZE</code> = <code>CONFIG_NUM_IRQS - CONFIG_GEN_IRQ_START_VECTOR</code>）。接著 linker script 把兩個 section 依序收在一起：`,
     { cite: [SWT, '#define IRQ_TABLE_SIZE (CONFIG_NUM_IRQS - CONFIG_GEN_IRQ_START_VECTOR)'] })
  .code({
    file: ILD, fn: '#ifndef LINKER_ZEPHYR_FINAL', end: '#endif',
    focus: {
      hd: { has: 'KEEP(*(.irq_info*))', near: 37, refs: ['m-hdr'] },
      li: { has: 'KEEP(*(.intList*))', near: 38, refs: ['m-r39', 'm-r40', 'm-r41', 'm-r42'] },
      dis: { has: '/DISCARD/ :', refs: ['m-sec'] },
    },
  })
  .p(`先放 ${r('m-hdr', '<code>.irq_info</code>')}，再放所有 ${r('m-r39', '<code>.intList</code>')}，合成輸出的 <code>.intList</code> section。` +
     `它被放進一塊叫 <code>IDT_LIST</code> 的記憶體區，section 的起點是 <code>0xffff8000</code>。這個位址不在 lm3s6965 的 flash 或 RAM 範圍內，只是讓資料以固定位置留在 <code>zephyr_pre0.elf</code> 裡給工具讀；燒錄用的是最後一次連結的產物。` +
     `注意 ${r('m-sec', '<code>#else</code> 那一半')}：最後一次連結（<code>LINKER_ZEPHYR_FINAL</code>）時，這兩個 section 被丟掉，最終的 <code>zephyr.elf</code> 沒有這些紀錄。為什麼要分兩次連結，是下一回的主題。`)
  .fig({
    type: 'memory', id: 'il', title: 'B8 的 zephyr_pre0.elf 的 .intList（72 B，objdump 實測）',
    regions: [
      { id: 'm-hdr', label: '表頭', sub: '43, 0', w: 4, cls: 'info' },
      { id: 'm-r39', label: '39 · 0', sub: 'isr4 · 0xca55e77e', w: 7, cls: 'data' },
      { id: 'm-r40', label: '40 · 0', sub: 'isr3 · 0xb01dface', w: 7, cls: 'data' },
      { id: 'm-r41', label: '41 · 1', sub: 'isr2 · 0', w: 7, cls: 'meta' },
      { id: 'm-r42', label: '42 · 1', sub: 'isr1 · 0', w: 7, cls: 'meta' },
    ],
    ptrs: [{ id: 'm-sec', label: '0xffff8000', at: 'm-hdr' }],
    spans: [{ id: 'm-recs', label: '4 筆 × 16 B', from: 'm-r39', to: 'm-r42', side: 'bottom' }],
    caption: '每筆標示 irq · flags，下方是 func · param。flags 為 1 的兩筆是 IRQ_DIRECT_CONNECT 登記的（第 5 回）。',
  })
  .conclude('linker 把表頭 .irq_info 和所有 .intList 紀錄收成一個 .intList section；B8 是 8 B 表頭 {43, 0} 加 4 筆紀錄，只存在 zephyr_pre0.elf。',
    { proof: '<code>objdump -h zephyr_pre0.elf</code>：<code>.intList</code> 大小 <code>0x48</code>、VMA（linker 給這個 section 排的位址）<code>0xffff8000</code>；內容 <code>2b000000 00000000</code>（43、0）後接 4 筆；<code>objdump -h zephyr.elf</code> 沒有 <code>.intList</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('在執行時把優先級和開關寫進 NVIC', {
    goal: '測試程式跑到 IRQ_CONNECT 和 irq_enable 時，NVIC 裡 39 號中斷的優先級位元組寫成 IRQ_CONNECT 給的 1 級對應的值，並且這一號被打開。',
    problem: '表格只告訴 CPU「中斷來了跳去哪」。中斷能不能進來、和其他中斷誰先，是 NVIC 的設定，存在 NVIC 的暫存器裡。NVIC 暫存器是 CPU 內的硬體暫存器，不是 flash 裡的資料：復位時回到預設值，只能由 CPU 執行指令寫入。所以這一半只能在執行時做。' })
  .code({
    file: MGR, fn: 'void arm_irq_priority_set(unsigned int irq, unsigned int prio, uint32_t flags)',
    skip: [['/* The kernel may reserve some of the highest priority levels.', '*/'], ['/* If we have zero latency interrupts, those interrupts will', '*/'], ['/* The last priority level is also used by PendSV exception, but', '*/']],
    focus: {
      off: { has: 'prio += _IRQ_PRIO_OFFSET;', refs: ['n-ipr39'] },
      set: { has: 'NVIC_SetPriority((IRQn_Type)irq, prio);', refs: ['n-ipr39'] },
    },
  })
  .p(`<code>z_arm_irq_priority_set</code> 在沒有多層中斷控制器時就是 <code>arm_irq_priority_set</code>。它先把使用者給的優先級${r('n-ipr39', '加上 <code>_IRQ_PRIO_OFFSET</code>')}，再交給 CMSIS（ARM 給所有 Cortex-M 晶片的標準標頭檔與函式）的 <code>NVIC_SetPriority</code> 寫進那一號中斷的優先級位元組。` +
     '加這個位移，是因為最重要的優先級 0 保留給 fault 和 SVC（註解說明），一般中斷最重要也只能是 1。<code>irq_enable</code> 則是 <code>NVIC_EnableIRQ</code>，把 <code>ISER</code>（Interrupt Set-Enable Register，每一位元代表一號中斷是否打開）裡那一號的位元設 1。',
     { cite: [[AIRQ, '#define z_arm_irq_priority_set(irq, prio, flags) arm_irq_priority_set(irq, prio, flags)'], [EXC, '#define _IRQ_PRIO_OFFSET            (_EXCEPTION_RESERVED_PRIO + _EXC_SVC_PRIO)'], [MGR, 'NVIC_EnableIRQ((IRQn_Type)irq);']] })
  .fig({
    type: 'table', id: 'nvic', title: 'NVIC 的變化（B8，GDB）',
    cols: ['暫存器', 'main（測試前）', 'isr1 執行時（direct 測試）', 'isr4 執行時（IRQ_CONNECT 測試）'],
    rows: [
      { id: 'n-ser', cells: ['<code>ISER1</code>（IRQ 32–63 的開關）', '<code>0x0</code>', '<code>0x400</code>（第 42 號）', '<code>0x780</code>（第 39–42 號）'], cls: 'hot' },
      { id: 'n-ipr39', cells: ['IRQ 39、40 的優先級位元組', '<code>0x20</code>', '<code>0x20</code>', '<code>0x40</code>'], cls: 'hot' },
      { id: 'n-ipr41', cells: ['IRQ 41、42 的優先級位元組', '<code>0x20</code>', '<code>0x20</code>', '<code>0x20</code>'] },
    ],
    caption: '優先級位元組的值是「優先級 × 0x20」：lm3s6965 的 NVIC 只用每個位元組的高 3 位。IRQ_CONNECT 給 1，加位移 1 變 2，寫成 0x40；IRQ_DIRECT_CONNECT 給 0，加 1 變 1，寫成 0x20。',
  })
  .p(`${r('n-ser', '<code>ISER1</code>')} 的第 n − 32 位對應 IRQ n，<code>0x780</code> 是第 7–10 位，也就是 IRQ 39–42。開機時所有中斷的優先級位元組已經是 <code>0x20</code>（Ch3 第 2 回看過 <code>z_arm_interrupt_init</code> 把它們都設成預設值）。`)
  .aside('<code>_EXCEPTION_RESERVED_PRIO</code> 在 <code>CONFIG_CPU_CORTEX_M_HAS_PROGRAMMABLE_FAULT_PRIOS=y</code> 時是 1；<code>_EXC_SVC_PRIO</code> 在沒開 zero-latency IRQ（零延遲中斷：優先級高過一般 <code>irq_lock</code> 遮罩、連臨界區都不會擋住它的緊急中斷）時是 0。所以 <code>B8</code> 的 <code>_IRQ_PRIO_OFFSET</code> = 1。lm3s6965 的 devicetree 寫 <code>arm,num-irq-priority-bits = &lt;3&gt;</code>，CMSIS 的 <code>NVIC_SetPriority</code> 把值左移 8 − 3 = 5 位再寫進位元組，所以 2 寫成 <code>0x40</code>。',
    { kind: 'deep', title: '進階（可跳過）：位移 1 和 0x40 怎麼算' })
  .conclude('IRQ_CONNECT 的優先級和 irq_enable 的開關都在執行時寫進 NVIC：IRQ 39 的優先級位元組從 0x20 變 0x40，ISER1 的第 7 位變 1。',
    { proof: '<code>isr4</code> 斷點：<code>x/4bx 0xE000E427</code> → <code>0x40 0x40 0x20 0x20</code>（IRQ 39–42）；<code>x/wx 0xE000E104</code> → <code>0x00000780</code>' })

  .verify('兩種證據對照本回的完成狀態：' +
    '<ol><li>編譯時的紀錄：<code>zephyr_pre0.elf</code> 的 <code>.intList</code> 有 8 B 表頭 {43, 0} 和 4 筆 16 B 紀錄，最終 <code>zephyr.elf</code> 沒有這個 section。</li>' +
    '<li>執行時的設定：<code>main</code> 時 NVIC 還沒設；<code>isr4</code> 執行時，IRQ 39 的優先級是 <code>0x40</code>、<code>ISER1</code> 是 <code>0x780</code>。</li></ol>',
    { fig: {
      type: 'table', id: 'vfy', title: 'objdump -s -j .intList build-isr/zephyr/zephyr_pre0.elf',
      cols: ['位址', '內容（小端序）', '解讀'],
      rows: [
        { cells: ['<code>ffff8000</code>', '<code>2b000000 00000000</code>', '表頭：43 格、起始 0'] },
        { cells: ['<code>ffff8008</code>', '<code>27000000 00000000 25010000 7ee755ca</code>', 'IRQ 39、一般、<code>isr4</code>、<code>0xca55e77e</code>'] },
        { cells: ['<code>ffff8018</code>', '<code>28000000 00000000 01010000 cefa1db0</code>', 'IRQ 40、一般、<code>isr3</code>、<code>0xb01dface</code>'] },
        { cells: ['<code>ffff8028</code>', '<code>29000000 01000000 ed010000 00000000</code>', 'IRQ 41、direct、<code>isr2</code>'] },
        { cells: ['<code>ffff8038</code>', '<code>2a000000 01000000 19020000 00000000</code>', 'IRQ 42、direct、<code>isr1</code>'] },
      ],
    } })
  .next('紀錄有了，但它們只存在第一次連結的產物 <code>zephyr_pre0.elf</code> 裡，而且裡面的 <code>isr4</code> 已經是一個位址。下一回看 <code>gen_isr_tables.py</code> 怎麼讀這些紀錄、寫出上回看到的 <code>isr_tables.c</code>，以及第二次連結怎麼保證位址不會因此改變。')
  .emit();
