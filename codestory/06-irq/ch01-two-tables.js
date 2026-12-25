// 第 1 回：讓 CPU 知道中斷來了要跳去哪
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-isr/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const VT = 'zephyr/arch/arm/core/cortex_m/vector_table.S';
const GEN = 'build-isr/zephyr/isr_tables.c';
const LCMD = 'build-isr/zephyr/linker.cmd';
const SWT = 'zephyr/include/zephyr/sw_isr_table.h';
const TAGS = 'zephyr/include/zephyr/linker/section_tags.h';
const SECT = 'zephyr/include/zephyr/linker/sections.h';
const TEST = 'zephyr/tests/arch/common/gen_isr_table/src/main.c';

// 0x0 起的整張向量表（GDB 在 main 讀到的值）
const VEC = [
  { id: 'v-msp', label: '0x00 MSP 初值', sub: '0x200017d0', w: 4, cls: 'info' },
  { id: 'v-rst', label: '0x04 復位', sub: 'z_arm_reset', w: 4, cls: 'meta' },
  { id: 'v-flt', label: '0x08–0x34', sub: 'fault · SVC（2–13）', w: 7, cls: 'meta' },
  { id: 'v-pend', label: '0x38 PendSV', sub: '第 14 格', w: 4, cls: 'meta' },
  { id: 'v-tick', label: '0x3c SysTick', sub: '第 15 格', w: 4, cls: 'meta' },
  { id: 'v-irq', label: '0x40–0xe0 IRQ 0–40', sub: '_isr_wrapper', w: 10, cls: 'data' },
  { id: 'v-41', label: '0xe4 IRQ 41', sub: 'isr2', w: 4, cls: 'hot' },
  { id: 'v-42', label: '0xe8 IRQ 42', sub: 'isr1', w: 4, cls: 'hot' },
];

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('讓 CPU 在例外發生時找到該跑的程式', {
    goal: 'CPU 收到第 n 號例外時，自己去向量表第 n 格拿一個位址，跳過去執行。',
    problem: '<b>中斷</b>是硬體送給 CPU 的「有事發生了」信號，例如計時器到期、UART 收到一個字元。CPU 必須立刻放下手上的程式，去跑處理這件事的函式，這個函式叫 <b>ISR</b>（interrupt service routine）。' +
      '可是硬體不認得 C 的函式名稱，它只知道「第幾號例外來了」。所以需要一張以號碼為索引、內容是函式位址的陣列，而且放在 CPU 找得到的地方。' })
  .p('Cortex-M 把所有會打斷程式的事件統稱為<b>例外</b>（exception），每一種有一個號碼：1 是復位、14 是 PendSV、15 是 SysTick，16 以後是外部中斷。Ch3 第 1 回看過這張表的前兩格；這裡把前 16 格一次看完（灰色的行在 <code>B8</code> 沒有編譯，不佔格子）：')
  .code({
    file: VT, fn: 'SECTION_SUBSEC_FUNC(exc_vector_table,_vector_table_section,_vector_table)', end: '#endif /* CONFIG_CPU_CORTEX_M_HAS_SYSTICK */',
    from: '.word z_main_stack + CONFIG_MAIN_STACK_SIZE',
    skip: [['#if defined(CONFIG_ARMV6_M_ARMV8_M_BASELINE)', '#elif defined(CONFIG_ARMV7_M_ARMV8_M_MAINLINE)'],
           ['#if defined(CONFIG_ARM_SECURE_FIRMWARE)', '#endif /* CONFIG_ARM_SECURE_FIRMWARE */'],
           ['#else', '#endif /* CONFIG_ARMV6_M_ARMV8_M_BASELINE */', 74],
           ['#if defined(CONFIG_PROFILING_PERF)', '#else', 86, 88], ['#endif /* CONFIG_PROFILING_PERF', '#endif /* CONFIG_PROFILING_PERF']],
    focus: {
      msp:  { has: '.word z_main_stack + CONFIG_MAIN_STACK_SIZE', refs: ['v-msp'] },
      rst:  { has: '.word z_arm_reset', refs: ['v-rst'] },
      pend: { has: '.word z_arm_pendsv', refs: ['v-pend'] },
      tick: { has: '.word sys_clock_isr', refs: ['v-tick'] },
    },
  })
  .p(`每一行 <code>.word</code> 在 flash 放一個 32 位元的值（Ch3 第 1 回講過：它是組譯器指令，不會被執行）。第 0 格是${r('v-msp', '堆疊初值')}，第 1 格是${r('v-rst', '復位')}，` +
     `第 14 格是 Ch4 用來換執行緒的 ${r('v-pend', '<code>z_arm_pendsv</code>')}，第 15 格是系統計時器的 ${r('v-tick', '<code>sys_clock_isr</code>')}。` +
     '例外 n 發生時，CPU 讀「表的起點 + 4 × n」那個位址裡的值，當成函式位址跳過去。表的起點由 <code>VTOR</code>（Vector Table Offset Register，記住向量表放在哪裡的暫存器）決定，<code>B8</code> 是 0。中間略過的是 <code>B8</code> 不編譯的分支：Cortex-M0 用的分支、ARMv8-M 安全擴充裡 <code>z_arm_secure_fault</code> 那一段、兩種架構都不是時的 <code>#error</code>，和 perf 計時器的分支。<code>B8</code> 的 <code>autoconf.h</code> 沒有定義 Cortex-M0 和安全擴充的符號，所以第 7 格是安全擴充那段 <code>#else</code> 底下的 <code>.word 0</code>。')
  .fig({
    type: 'memory', id: 'vt', title: 'B8 從位址 0x0 開始的向量表（GDB，main 時）',
    regions: VEC,
    spans: [
      { id: 's-exc', label: '_vector_table：16 格系統例外', from: 'v-msp', to: 'v-tick', side: 'bottom' },
      { id: 's-irq', label: '_irq_vector_table：43 格外部中斷', from: 'v-irq', to: 'v-42', side: 'bottom' },
    ],
    caption: '寬度只是示意。這一節只看左邊 16 格；右邊 43 格是下一節的主角。',
  })
  .aside('表裡的位址都是奇數，例如 <code>z_arm_reset</code> 在 <code>0xea4</code>，表裡寫 <code>0xea5</code>。最低位元是 1 表示「用 Thumb 指令集執行」，Cortex-M 只有 Thumb，所以這一位必須是 1；跳過去時 CPU 會把它去掉。',
    { kind: 'deep', title: '進階（可跳過）：為什麼位址都 +1' })
  .conclude('向量表第 n 格放例外 n 的處理函式位址；CPU 收到例外 n 時讀 VTOR + 4 × n，跳到那個位址。',
    { proof: '<code>x/16wx 0</code>：<code>0x200017d0 0x00000ea5 …</code>，第 14、15 格是 <code>0x00001071</code>（<code>z_arm_pendsv</code>+1）、<code>0x00001d71</code>（<code>sys_clock_isr</code>+1）；<code>VTOR</code>（<code>0xE000ED08</code>）= 0' })

  // ── 2 ────────────────────────────────────────────────
  .section('把外部中斷的格子接在系統例外後面', {
    goal: 'IRQ n 的處理函式位址放在第 16 + n 格，也就是位址 0x40 + 4 × n。',
    problem: '前 16 格是 Cortex-M 共通的，可以在 <code>vector_table.S</code> 寫死。外部中斷就不同了：有幾格由晶片決定（<code>lm3s6965</code> 是 43 個，<code>CONFIG_NUM_IRQS=43</code>），' +
      '每一格放什麼由應用程式和驅動決定。所以外部中斷那一段必須是另一個陣列，而且要剛好接在第 15 格後面。' })
  .p('這個陣列叫 <code>_irq_vector_table</code>。它不是手寫的，是 build 時產生的 C 檔（怎麼產生是第 3 回的主題）。<code>B8</code> 產生的結果長這樣：')
  .code({
    file: GEN, fn: 'const uintptr_t __irq_vector_table _irq_vector_table[43] = {', end: '((uintptr_t)&_isr_wrapper),',
    focus: {
      decl: { has: 'const uintptr_t __irq_vector_table _irq_vector_table[43] = {', refs: ['q-all'] },
      w0:   { has: '((uintptr_t)&_isr_wrapper),', refs: ['q-0'] },
    },
    title: 'build-isr/zephyr/isr_tables.c（gen_isr_tables.py 產生，只列開頭）',
    note: '後面還有 40 行一模一樣的 <code>((uintptr_t)&amp;_isr_wrapper),</code>，最後兩行是 <code>493,</code> 和 <code>537,</code>，再接 <code>};</code>。',
  })
  .fig({
    type: 'queue', id: 'irqvt', title: '_irq_vector_table 的 43 格（B8）',
    slots: [
      { id: 'q-0', label: 'wrapper', idx: 0 },
      { id: 'q-mid', label: '⋯', idx: '1–38', cls: 'dim' },
      { id: 'q-39', label: 'wrapper', idx: 39 },
      { id: 'q-40', label: 'wrapper', idx: 40 },
      { id: 'q-41', label: 'isr2', idx: 41, cls: 'hot' },
      { id: 'q-42', label: 'isr1', idx: 42, cls: 'hot' },
    ],
    ptrs: [{ id: 'q-all', label: '_irq_vector_table（0x40）', at: 0 }],
    caption: '索引是 IRQ 號碼；wrapper 是 _isr_wrapper 的縮寫。41、42 兩格存的是 isr2、isr1 的位址 +1（493、537）。',
  })
  .p(`43 格裡，前 41 格都是 ${r('q-0', '<code>_isr_wrapper</code>')}，最後兩格是兩個數字：${r('q-41', '493')}（<code>0x1ed</code>）和 ${r('q-42', '537')}（<code>0x219</code>），正好是 <code>isr2</code>、<code>isr1</code> 的位址 +1。` +
     `宣告裡的 ${r('q-all', '<code>__irq_vector_table</code>')} 是一個屬性巨集，把這個陣列放進名為 <code>.gnu.linkonce.irq_vector_table</code> 的 section。`,
     { cite: [[TAGS, '#define __irq_vector_table'], [SECT, '#define _IRQ_VECTOR_TABLE_SECTION_SYMS']] })
  .p('接著由 linker script（寫給連結器 linker 看的排列規則）決定位置。下面是 <code>B8</code> 實際用的 linker script：先放 <code>vector_table.S</code> 的 16 格，緊接著放這個 section。')
  .code({
    file: LCMD, fn: '_vector_start = .;', end: ' _vector_end = .;',
    focus: {
      exc: { has: 'KEEP(*(.exc_vector_table))' },
      irq: { has: 'KEEP(*(.gnu.linkonce.irq_vector_table*))' },
    },
    title: 'build-isr/zephyr/linker.cmd（由 linker script 模板產生）',
  })
  .p('<code>KEEP</code> 告訴 linker：就算沒有程式參照這些資料，也不要丟掉。16 格 × 4 B = <code>0x40</code>，所以 <code>_irq_vector_table</code> 從 <code>0x40</code> 開始。這樣，IRQ n 落在第 16 + n 格。')
  .fig({
    type: 'table', id: 'num', title: '三個號碼的換算（B8）',
    cols: ['IRQ 號碼 n', '例外號碼 16 + n', '向量表位址 4 × (16 + n)', '那一格的內容'],
    rows: [
      { id: 't-0', cells: ['0', '16', '<code>0x40</code>', '<code>_isr_wrapper</code>'] },
      { id: 't-39', cells: ['39', '55', '<code>0xdc</code>', '<code>_isr_wrapper</code>'] },
      { id: 't-40', cells: ['40', '56', '<code>0xe0</code>', '<code>_isr_wrapper</code>'] },
      { id: 't-41', cells: ['41', '57', '<code>0xe4</code>', '<code>isr2</code>（<code>0x1ed</code>）'], cls: 'hot' },
      { id: 't-42', cells: ['42', '58', '<code>0xe8</code>', '<code>isr1</code>（<code>0x219</code>）'], cls: 'hot' },
      { id: 't-sect', cells: ['—', '—', '<code>0x40</code>–<code>0xeb</code>', '整個 <code>_irq_vector_table</code>（<code>0xac</code> B）'], cls: 'info' },
    ],
    caption: 'Zephyr 的 API（例如 IRQ_CONNECT）用的是 IRQ 號碼 n；CPU 內部用的是例外號碼 16 + n。這個「差 16」在第 4 回會再出現。',
  })
  .conclude('_irq_vector_table 的 43 格由 linker 接在 16 格系統例外後面，從 0x40 開始；IRQ n 在第 16 + n 格。',
    { proof: '<code>nm</code>：<code>_irq_vector_table</code> = <code>0x40</code>、大小 <code>0xac</code>（43 × 4）；<code>x/43wx &amp;_irq_vector_table</code>：41 個 <code>0x000010dd</code>，最後是 <code>0x000001ed 0x00000219</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓共用的入口知道該呼叫誰、帶什麼參數', {
    goal: '每個 IRQ 號碼另有一格 {參數, 函式}，共用的入口查這格，就知道要呼叫哪個 ISR、傳什麼參數。',
    problem: '向量表一格只放一個位址，CPU 跳過去時不會帶任何參數。但很多 ISR 需要參數：同一個 UART 驅動管兩個 UART 時，兩個中斷都呼叫同一個函式，要靠參數分辨是哪一個裝置。' +
      '向量表做不到，所以要第二張表，每格多存一個參數。' })
  .code({
    file: SWT, fn: 'struct _isr_table_entry {',
    focus: {
      arg: { has: 'const void *arg;', refs: ['e-arg'] },
      isr: { has: 'void (*isr)(const void *);', refs: ['e-isr'] },
    },
  })
  .p(`每一格是 8 B：${r('e-arg', '參數 <code>arg</code>')} 和 ${r('e-isr', '函式指標 <code>isr</code>')}。這張表叫 <code>_sw_isr_table</code>（software ISR table），索引就是 IRQ 號碼 n，不加 16。<code>B8</code> 產生的內容：`)
  .code({
    file: GEN, fn: 'struct _isr_table_entry __sw_isr_table _sw_isr_table[43] = {',
    skip: [['/* 1 */', '/* 38 */']],
    focus: {
      s0:  { has: '/* 0 */', refs: ['e-sp'] },
      s39: { has: '/* 39 */', refs: ['e-arg', 'e-isr'] },
      s40: { has: '/* 40 */', refs: ['e-40a', 'e-40'] },
      s41: { has: '/* 41 */', refs: ['e-41', 'e-sp'] },
    },
    title: 'build-isr/zephyr/isr_tables.c（續）',
  })
  .fig({
    type: 'struct', id: 'swt', title: '_sw_isr_table 的幾格（GDB，main 時）',
    structs: [
      { name: '[39]', fields: [{ id: 'e-arg', name: 'arg', val: '0xca55e77e' }, { id: 'e-isr', name: 'isr', val: '0x125 → isr4', cls: 'hot' }] },
      { name: '[40]', fields: [{ id: 'e-40a', name: 'arg', val: '0xb01dface' }, { id: 'e-40', name: 'isr', val: '0x101 → isr3', cls: 'hot' }] },
      { name: '[41]、[42]、[0]–[38]', fields: [{ id: 'e-41', name: 'arg', val: '0x0' }, { id: 'e-sp', name: 'isr', val: '0x34e1 → z_irq_spurious', cls: 'dim' }] },
    ],
    caption: '索引就是外部中斷號碼（不加 16）；只有走 _isr_wrapper 的中斷才會讀這張表，direct ISR 的格子保留預設的 z_irq_spurious。',
  })
  .p(`第 ${r('e-isr', '39')}、${r('e-40', '40')} 格是測試程式用 <code>IRQ_CONNECT</code> 登記的 <code>isr4</code>、<code>isr3</code>，參數是測試程式選的兩個好認的數字。其他格子都是 ${r('e-sp', '<code>z_irq_spurious</code>')}（未預期中斷攔截函式：沒人登記的中斷如果誤觸發，它會印出錯誤並停機）。` +
     `注意第 ${r('e-41', '41、42 格')} 也是 spurious：這兩個中斷的向量直接指向 ISR，根本不會來查這張表。`,
     { cite: [SWT, 'void z_irq_spurious(const void *unused);'] })
  .aside('<code>B1</code> 的 <code>_sw_isr_table</code> 是 <code>const</code>，放在 flash（<code>nm</code> 標 <code>R</code>，<code>0x2140</code>）。<code>B8</code> 的測試程式開了 <code>CONFIG_DYNAMIC_INTERRUPTS</code>（執行期也能登記 ISR），它會 select <code>CONFIG_SRAM_SW_ISR_TABLE</code>，表就改放 RAM（<code>0x2000003c</code>），' +
    '開機時和其他 <code>.data</code> 一起從 flash 的 <code>0x56c4</code> 複製過來。所以在 <code>z_arm_reset</code> 讀這張表是全 0，到 <code>main</code> 才有內容。第 37、38 格就是 dynamic 測試在執行期填的，本章不追。',
    { kind: 'deep', title: '進階（可跳過）：為什麼 B8 的這張表在 RAM' })
  .conclude('_sw_isr_table 每格 8 B 的 {arg, isr}，以 IRQ 號碼為索引；B8 第 39、40 格是 isr4、isr3 和它們的參數，其他都是 z_irq_spurious。',
    { proof: '<code>p/x _sw_isr_table[39]</code> → <code>{arg = 0xca55e77e, isr = 0x125}</code>；<code>[40]</code> → <code>{0xb01dface, 0x101}</code>；<code>[41]</code> → <code>{0x0, 0x34e1}</code>；<code>sizeof(_sw_isr_table)</code> = 344 = 43 × 8' })

  // ── 4 ────────────────────────────────────────────────
  .section('看清楚一個中斷能走的兩條路', {
    goal: '知道一個外部中斷進來後，可能經過共用入口查第二張表，也可能直接跳進 ISR。',
    problem: '現在有兩張表，但它們怎麼配合？向量表的某一格如果是 <code>_isr_wrapper</code>，CPU 會先跳到它；如果是某個 ISR 的位址，CPU 就直接跳進那個 ISR。這兩種登記方式後面幾回會分開講，先把整張地圖畫出來。' })
  .fig({
    type: 'flow', id: 'paths', title: 'B8 的兩條路',
    nodes: [
      { id: 'hw', label: '外部中斷 n', sub: 'NVIC 送進 CPU', kind: 'hw', col: 0, row: 0 },
      { id: 'vec', label: '向量表第 16 + n 格', sub: '0x40 + 4n', kind: 'mem', col: 1, row: 0 },
      { id: 'wrap', label: '_isr_wrapper', sub: 'IRQ 0–40 的共用入口', kind: 'code', col: 2, row: 0 },
      { id: 'swt', label: '_sw_isr_table[n]', sub: '{arg, isr}', kind: 'mem', col: 3, row: 0 },
      { id: 'reg', label: 'isr4(0xca55e77e)', sub: 'IRQ 39 · IRQ_CONNECT', kind: 'ok', col: 3, row: 1 },
      { id: 'dir', label: 'isr1()', sub: 'IRQ 41、42 · direct', kind: 'ok', col: 2, row: 1 },
    ],
    edges: [
      { from: 'hw', to: 'vec', kind: 'data' },
      { from: 'vec', to: 'wrap', kind: 'call' },
      { from: 'wrap', to: 'swt', kind: 'data' },
      { from: 'swt', to: 'reg', kind: 'call' },
      { from: 'vec', to: 'dir', kind: 'redirect', route: 'vh' },
    ],
    caption: '上面那條路多跑一個共用入口和一次查表，換來每個 ISR 都能帶參數；下面那條路少了這些步驟，ISR 沒有參數（第 5 回）。',
  })
  .p(`<b>NVIC</b>（Nested Vectored Interrupt Controller）是 Cortex-M 內建的中斷控制器，負責記錄哪些${r('hw', '外部中斷')}開著、優先級多少、目前有沒有在等。它決定讓哪個中斷進 CPU；進來之後先讀${r('vec', '向量表第 16 + n 格')}，再分流走 ${r('wrap', '<code>_isr_wrapper</code>')} → ${r('swt', '<code>_sw_isr_table[n]</code>')} → ${r('reg', '帶參數的 ISR')}，或直接跳進 ${r('dir', 'direct ISR')}。`)
  .p('到這裡，同一個中斷有好幾個數字：IRQ 號碼、例外號碼、兩張表的格子。後面幾回會一直用到 <code>B8</code> 的這 4 個 ISR，先把它們排在一起。注意順序是反的：測試程式從最後一號往回分配，所以 <code>isr1</code> 拿到最大的 42 號，<code>isr2</code> 是 41 號，依此類推：',
     { cite: [TEST, '(TEST_NUM_IRQS - ((offset) + 1))'] })
  .fig({
    type: 'table', id: 'four', title: 'B8 的 4 個 ISR，各自的號碼和格子',
    cols: ['ISR', 'IRQ 號碼 n', '例外號碼 16 + n', '向量表第 16 + n 格', '<code>_sw_isr_table</code> 第 n 格'],
    rows: [
      { cells: ['<code>isr1</code>（direct）', '42', '58', '<code>isr1</code>', '<code>z_irq_spurious</code>，用不到'] },
      { cells: ['<code>isr2</code>（direct）', '41', '57', '<code>isr2</code>', '<code>z_irq_spurious</code>，用不到'] },
      { cells: ['<code>isr3</code>', '40', '56', '<code>_isr_wrapper</code>', '{<code>0xb01dface</code>, <code>isr3</code>}'], cls: 'hot' },
      { cells: ['<code>isr4</code>', '39', '55', '<code>_isr_wrapper</code>', '{<code>0xca55e77e</code>, <code>isr4</code>}'], cls: 'hot' },
    ],
    caption: '查向量表要加 16，查 _sw_isr_table 不加。看到 55 就想到 IRQ 39、isr4；看到 58 就想到 IRQ 42、isr1。',
  })
  .conclude('外部中斷有兩條路：向量指向 _isr_wrapper 的，查 _sw_isr_table 呼叫帶參數的 ISR；向量直接指向 ISR 的，跳過查表。B8 的 IRQ 39、40 走前者，41、42 走後者。',
    { proof: '<code>_irq_vector_table[39]</code> = <code>0x10dd</code>（<code>_isr_wrapper</code>+1）且 <code>_sw_isr_table[39].isr</code> = <code>isr4</code>+1；<code>_irq_vector_table[42]</code> = <code>0x219</code>（<code>isr1</code>+1）且 <code>_sw_isr_table[42]</code> = spurious' })

  .verify('在 <code>B8</code> 的 <code>main</code> 停下，用 GDB 讀兩張表，對照本回的完成狀態：' +
    '<ol><li>前 16 格系統例外在 <code>0x0</code>–<code>0x3f</code>，<code>VTOR</code> = 0。</li>' +
    '<li>43 格外部中斷從 <code>0x40</code> 開始，第 0–40 格是 <code>_isr_wrapper</code>，第 41、42 格是 <code>isr2</code>、<code>isr1</code>。</li>' +
    '<li><code>_sw_isr_table</code> 每格 8 B，第 39、40 格是 <code>isr4</code>、<code>isr3</code> 和參數，其餘是 <code>z_irq_spurious</code>。</li></ol>',
    { fig: {
      type: 'table', id: 'vfy', title: 'GDB 讀值（B8，停在 main）',
      cols: ['指令', '結果'],
      rows: [
        { cells: ['<code>x/16wx 0</code>', '<code>0x200017d0 0x00000ea5 0x000034d3 0x00000e91 …</code> 最後兩格 <code>0x00001071 0x00001d71</code>'] },
        { cells: ['<code>x/43wx &amp;_irq_vector_table</code>', '<code>0x40</code> 起，41 × <code>0x000010dd</code>，再 <code>0x000001ed 0x00000219</code>'] },
        { cells: ['<code>p/x _sw_isr_table[39]</code>', '<code>{arg = 0xca55e77e, isr = 0x125}</code>'] },
        { cells: ['<code>p/x _sw_isr_table[40]</code>', '<code>{arg = 0xb01dface, isr = 0x101}</code>'] },
        { cells: ['<code>p/x _sw_isr_table[41]</code>', '<code>{arg = 0x0, isr = 0x34e1}</code>'] },
        { cells: ['<code>p sizeof(struct _isr_table_entry)</code>', '8'] },
      ],
    } })
  .next('兩張表的內容是 build 時產生的 C 檔。可是 <code>isr4</code> 和 <code>0xca55e77e</code> 是寫在測試程式的 <code>IRQ_CONNECT</code> 裡，它在一個函式中間，看起來像是執行期才跑的程式。下一回看 <code>IRQ_CONNECT</code> 展開後到底做了什麼，讓這些參數在編譯時就被記下來。')
  .emit();
