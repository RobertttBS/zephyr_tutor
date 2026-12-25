// 第 2 回：把裸機變成能跑 C 和接中斷的環境
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const PC = 'zephyr/arch/arm/core/cortex_m/prep_c.c';
const CI = 'zephyr/arch/common/init.c';
const XIP = 'zephyr/arch/common/xip.c';
const IRQ = 'zephyr/arch/arm/core/cortex_m/irq_init.c';
const INIT = 'zephyr/kernel/init.c';
const KAF = 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h';
const STK = 'zephyr/arch/arm/include/cortex_m/stack.h';
const EXH = 'zephyr/arch/arm/include/cortex_m/exception.h';
const EXC = 'zephyr/include/zephyr/arch/arm/cortex_m/exception.h';
const FLT = 'zephyr/arch/arm/core/cortex_m/fault.c';

// B1 的 RAM：.data | .bss | 三塊堆疊（GDB 讀出的位址）
const ram = (o = {}) => [
  { id: 'r-data', label: '.data', sub: '64 B', w: 4, cls: o.data || 'data' },
  { id: 'r-bss',  label: '.bss',  sub: '788 B', w: 5, cls: o.bss || 'meta' },
  { id: 'r-isr',  label: 'z_interrupt_stacks', sub: '2048 B', w: 7, cls: o.isr || 'info' },
  { id: 'r-idle', label: 'z_idle_stacks', sub: '256 B', w: 2, cls: 'dim' },
  { id: 'r-main', label: 'z_main_stack', sub: '1024 B', w: 4, cls: o.main || 'dim' },
];

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，CPU 從向量表拿到 MSP 和 <code>z_arm_reset</code>，用 BASEPRI=0x20 架好擋中斷的門檻，' +
          '再把 PSP 指到 <code>z_interrupt_stacks</code> 頂端，切換成用 PSP，然後 <code>bl z_prep_c</code>。' +
          '此刻 C 程式已經在跑，但全域變數還沒準備好，MSP 也還留在 <code>z_main_stack</code> 上。')

  // ── 1 ────────────────────────────────────────────────
  .section('列出 C 環境還缺的東西', {
    goal: '先看 <code>z_prep_c</code> 的全貌，知道它要補哪幾樣東西。',
    problem: '上一回我們只是讓 CPU 站在一個堆疊上，C 語言需要的其他前提（向量表、全域變數、中斷優先級）都還沒有。' })
  .p('<code>z_prep_c</code> 這個名字的意思就是「準備 C」。它的註解只有一句：準備並執行 C 程式碼。我們先看它整個長什麼樣：')
  .code({
    file: PC,
    fn: 'FUNC_NORETURN void z_prep_c(void)',
    focus: {
      hook:  { has: 'soc_prep_hook();', refs: ['c-hook'] },
      vtor:  { has: 'relocate_vector_table();', refs: ['c-vtor'] },
      bss:   { has: 'arch_bss_zero();', refs: ['c-bss'] },
      data:  { has: 'arch_data_copy();', refs: ['c-data'] },
      nvic:  { has: 'z_arm_interrupt_init();', refs: ['c-nvic'] },
      cst:   { has: 'z_cstart();', refs: ['c-cstart'] },
    },
  })
  .p(`標色的行之外，其他 <code>#if</code> 區塊在 <code>B1</code> 都沒有編譯進去。${r('c-hook', '<code>soc_prep_hook()</code>')} 在 <code>B1</code> 是空巨集，所以實際的工作依序是四件事：${r('c-vtor', '設 VTOR')}、${r('c-bss', '清零 <code>.bss</code>')}、${r('c-data', '複製 <code>.data</code>')}、${r('c-nvic', '改 NVIC 優先級')}，最後單向進入 ${r('c-cstart', '<code>z_cstart()</code>')}：`)
  .fig({
    type: 'chain', id: 'prep', title: 'z_prep_c 在 B1 實際做的事',
    items: [
      { id: 'c-prep',  fn: 'z_prep_c()', file: 'prep_c.c', depth: 0, cls: 'hot' },
      { id: 'c-hook',  fn: 'soc_prep_hook()', depth: 1, note: 'B1：空巨集', cls: 'dim' },
      { id: 'c-vtor',  fn: 'relocate_vector_table()', depth: 1, note: '告訴 CPU 向量表在哪' },
      { id: 'c-bss',   fn: 'arch_bss_zero()', depth: 1, note: '.bss 清零' },
      { id: 'c-data',  fn: 'arch_data_copy()', depth: 1, note: '.data 從 Flash 複製到 RAM' },
      { id: 'c-nvic',  fn: 'z_arm_interrupt_init()', depth: 1, note: '43 個 IRQ 的優先級' },
      { id: 'c-cstart', fn: 'z_cstart()', file: 'kernel/init.c', depth: 1, note: '進入與架構無關的核心，不再回來' },
    ],
    caption: '由上往下就是本回前四節的順序；走進最後一項 z_cstart() 後不會再返回。',
  })
  .p('注意最後的 <code>CODE_UNREACHABLE</code>。<code>z_prep_c</code> 和 <code>z_cstart</code> 都標了 <code>FUNC_NORETURN</code>，' +
     '它們一路往下走，<b>不會再回到 reset.S</b>。')
  .aside('那些 <code>#if</code> 在 <code>B1</code> 都沒有開：lm3s6965 沒有 FPU，沒有自訂中斷控制器，也沒有 cache。' +
     '<code>soc_prep_hook</code> 在 <code>platform/hooks.h</code> 裡：Kconfig 沒開時定義成 <code>do { } while (0)</code>。' +
     '<code>B1</code> 的 <code>.config</code> 裡搜不到 <code>SOC_PREP_HOOK</code>，所以它不產生任何指令。', { kind: 'deep' })
  .conclude('z_prep_c 在 B1 依序做四件事：設定 VTOR、清零 .bss、複製 .data、設定 NVIC 優先級，然後呼叫不返回的 z_cstart。',
    { proof: '停在 <code>z_cstart</code> 第一行：VTOR=<code>0x0</code>、<code>.bss</code> 788 B 全為 0、<code>.data</code> 與 Flash <code>0x2888</code> 相同、NVIC 前 8 個 IRQ 都是 <code>0x20</code>（各數值見後面四節）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓例外能找到向量表', {
    goal: '讓 CPU 之後發生例外時，一定去我們指定的向量表找入口。',
    problem: '復位時硬體固定讀位址 0，但之後的例外是讀 VTOR 指向的位置。VTOR 要由軟體明確設定。' })
  .p('上一回說硬體復位時從位址 0 讀向量表。但之後發生例外時，CPU 是到 <b>SCB</b>（System Control Block，系統控制區塊：Cortex-M 核心內建的一組控制暫存器）裡的 <b>VTOR（向量表偏移暫存器）</b>指的位置去找。' +
     '<code>relocate_vector_table</code> 有兩個版本，<code>B1</code> 有 <code>CONFIG_CPU_CORTEX_M_HAS_VTOR=y</code>，所以用第一個：')
  .code({
    file: PC,
    fn: 'void __weak relocate_vector_table(void)',
    near: 58,
    focus: {
      vtor: { has: 'SCB->VTOR = VECTOR_ADDRESS & VTOR_MASK;', refs: ['s-vtor'] },
      dsb:  { has: 'barrier_dsync_fence_full();', near: 67 },
    },
  })
  .p(`<code>B1</code> 的向量表不搬到 RAM，所以直接把 ${r('s-vstart', '<code>_vector_start</code>')} 寫進 ${r('s-vtor2', 'VTOR')}。` +
     '後面兩個 barrier 確保這次寫入生效之後，後面的指令才執行。',
     { cite: [PC, '#define VECTOR_ADDRESS ((uintptr_t)_vector_start)'] })
  .aside('向量表搬不搬到 RAM，由 <code>SRAM_VECTOR_TABLE</code> 決定，<code>B1</code> 沒開。' +
     '函式前面的 <code>__weak</code> 表示 SoC 可以提供自己的版本覆蓋它。', { kind: 'deep' })
  .fig({
    type: 'struct', id: 'vtor', name: 'SCB->VTOR',
    fields: [
      { id: 's-vstart', name: '_vector_start', val: '0', note: 'linker 符號，向量表在 Flash 開頭' },
      { id: 's-vtor', name: 'VTOR 寫入前', val: '0', note: '復位值' },
      { id: 's-vtor2', name: 'VTOR 寫入後', val: '0', note: '值沒變', cls: 'ok' },
    ],
    caption: '在 B1 上這一行寫進去的值剛好等於復位值，所以前後讀到的都是 0。',
  })
  .p('結果是「寫了等於沒寫」。但這行不能省：如果映像檔被 bootloader 載入在別的位址（<code>CONFIG_FLASH_BASE_ADDRESS</code> 不是 0），' +
     '向量表就不在位址 0，VTOR 一定要改。<code>B1</code> 的 <code>CONFIG_FLASH_BASE_ADDRESS=0x0</code>，剛好不需要。')
  .aside('<code>p/x &amp;_vector_start</code> → <code>0x0</code>。' +
     '停在 <code>z_prep_c</code> 和 <code>z_cstart</code> 各讀一次 <code>p/x *(unsigned int*)0xE000ED08</code>，兩次都是 <code>0x0</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('relocate_vector_table 把 _vector_start 寫進 SCB->VTOR；B1 的向量表本來就在 0，所以 VTOR 前後都是 0。',
    { proof: 'VTOR 前後都是 <code>0x0</code>，等於 <code>&amp;_vector_start</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓全域變數有正確的初始值', {
    goal: '讓 C 的全域變數一開始就是 C 語言保證的值。',
    problem: 'RAM 上電後是垃圾，沒有人會自動清零或填初始值，所以開機程式要在用到全域變數之前自己做。' })
  .p('C 語言保證兩件事：沒有初始值的全域變數一開始是 0，有初始值的全域變數一開始就是那個值。' +
     '但 RAM 斷電就沒了，沒有人會自動做這兩件事。<code>B1</code> 是 XIP（程式直接在 Flash 上執行），' +
     '所以初始值只能先存在 Flash，開機時再搬到 RAM。這就是下面兩個函式的工作：')
  .code({
    file: CI, fn: 'void arch_bss_zero(void)',
    to: 'arch_early_memset(__bss_start, 0, __bss_end - __bss_start);',
    focus: { bss: { has: 'arch_early_memset(__bss_start, 0, __bss_end - __bss_start);', refs: ['r-bss'], state: 'ram:清零與複製之後' } },
    title: 'arch/common/init.c：arch_bss_zero（開頭）',
  })
  .code({
    file: XIP, fn: 'void arch_data_copy(void)',
    to: '__data_region_end - __data_region_start);',
    focus: { data: { has: 'arch_early_memcpy(&__data_region_start, &__data_region_load_start,', refs: ['r-data', 'f-data'], state: 'ram:清零與複製之後' } },
    title: 'arch/common/xip.c：arch_data_copy（開頭）',
  })
  .p(`第一個函式把 ${r('r-bss', '<code>__bss_start</code> 到 <code>__bss_end</code>')} 整段填 0。` +
     '後面還有 5 段 <code>#if</code>（DTCM、OCM、CODE_DATA_RELOCATION、COVERAGE_GCOV、NOCACHE_MEMORY），<code>B1</code> 都沒有，所以只做這一段。')
  .p(`第二個函式從 ${r('f-data', 'Flash 上的 <code>__data_region_load_start</code>')} 複製到 ${r('r-data', 'RAM 上的 <code>__data_region_start</code>')}，` +
     '長度是 <code>__data_region_end - __data_region_start</code>。這三個符號都是 linker 算好的位址。')
  .fig({
    type: 'memory', id: 'ram', title: 'B1 的 RAM 開頭（0x20000000 起，寬度示意）',
    states: [
      { name: 'z_prep_c 剛進來', note: 'QEMU 把 RAM 初始化為 0，所以 .data 這時讀到的全是 0，不是正確的初始值。',
        regions: ram({ data: 'bad', bss: 'free', isr: 'hot' }),
        ptrs: [ { id: 'p-psp', label: 'PSP', at: 'r-isr:end' }, { id: 'p-msp', label: 'MSP', at: 'r-main:end' } ],
        spans: [ { id: 'f-data', label: '初始值在 Flash', from: 'r-data', to: 'r-data', side: 'bottom' } ] },
      { name: '清零與複製之後', note: '.data 不再是 0，內容和 Flash 上的初始值相同。',
        regions: ram({ data: 'ok', bss: 'ok', isr: 'hot' }),
        ptrs: [ { id: 'p-psp', label: 'PSP', at: 'r-isr:end' }, { id: 'p-msp', label: 'MSP', at: 'r-main:end' } ],
        spans: [ { id: 'f-data', label: '已從 Flash 複製', from: 'r-data', to: 'r-data', side: 'bottom' } ] },
    ],
    caption: '.data 和 .bss 在 B1 加起來不到 1 KB。三塊堆疊不在 .bss 裡，所以不會被清零。',
  })
  .p('GDB 看到的細節值得一提：在 QEMU 上，RAM 開機時本來就是 0，所以清零 <code>.bss</code> 前後讀到的值一樣，看不出差別。' +
     '<code>.data</code> 就不同了，複製前是 0，複製後才是正確的初始值。實體晶片的 RAM 上電內容沒有保證，清零才是必要的。')
  .aside('<code>p/x &amp;__data_region_start</code> → <code>0x20000000</code>，<code>&amp;__data_region_end</code> → <code>0x20000040</code>，' +
     '<code>&amp;__data_region_load_start</code> → <code>0x2888</code>，<code>&amp;__bss_start</code> → <code>0x20000040</code>，<code>&amp;__bss_end</code> → <code>0x20000354</code>。' +
     '<br>在 <code>z_prep_c</code> 讀 <code>x/4wx &amp;__data_region_start</code> → 全 0；在 <code>z_cstart</code> 再讀 → <code>0xffffffff 0xffffffff 0x00001ce5 0x00000000</code>，與 <code>x/4wx 0x2888</code> 相同。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('arch_bss_zero 把 .bss 填 0，arch_data_copy 把 .data 的初始值從 Flash 0x2888 複製到 RAM 0x20000000，C 的全域變數從此才有正確的值。',
    { proof: '<code>.data</code> 前 4 字與 Flash <code>0x2888</code> 相同；<code>.bss</code> 788 B 全為 0' })

  // ── 4 ────────────────────────────────────────────────
  .section('讓 BASEPRI 真的鎖得住中斷', {
    goal: '讓上一回的 BASEPRI=0x20 真的擋得住所有 IRQ。',
    problem: '上一回寫 BASEPRI=0x20 只是架好「門檻」，但 NVIC 復位後所有 IRQ 優先級都是 0（比 0x20 更優先），會直接穿過去。' })
  .p('上一回我們寫 <code>BASEPRI=0x20</code> 擋中斷，但規則是<b>數值越小越優先</b>，<code>BASEPRI</code> 只擋「優先級數值 ≥ 它」的中斷。' +
     'NVIC 復位後，每個 IRQ 的優先級都是 <b>0</b>，比 0x20 更優先，會直接穿過門檻。把它畫成一條數線（切換按鈕看前後）：')
  .fig({
    type: 'memory', id: 'prio', title: '中斷優先級的數線：越左邊數值越小、越優先（寬度示意）',
    states: [
      { name: '復位值', note: '可以設定的優先級，復位後全是 0。IRQ 都在門檻左邊，BASEPRI=0x20 擋不住它們。',
        regions: [
          { id: 'u-0', label: '0x00', sub: 'fault、SVC、全部 IRQ', w: 6, cls: 'bad' },
          { id: 'u-20', label: '0x20', sub: '空的', w: 4, cls: 'free' },
          { id: 'u-hi', label: '0x40 … 0xe0', sub: '空的', w: 5, cls: 'free' } ],
        ptrs: [ { id: 'u-bp', label: 'BASEPRI=0x20', at: 'u-20' } ],
        spans: [ { id: 'u-cut', label: '從門檻往右全部擋住', from: 'u-20', to: 'u-hi', side: 'bottom' } ] },
      { name: 'z_arm_interrupt_init 之後', note: '43 個 IRQ 移到 0x20，落在擋得住的範圍。fault 和 SVC 留在 0x00，仍然進得來。',
        regions: [
          { id: 'u-0', label: '0x00', sub: 'fault、SVC', w: 6, cls: 'info' },
          { id: 'u-20', label: '0x20', sub: '43 個 IRQ', w: 4, cls: 'ok' },
          { id: 'u-hi', label: '0x40 … 0xe0', sub: 'PendSV 會放在 0xe0（第 6 節）', w: 5, cls: 'free' } ],
        ptrs: [ { id: 'u-bp', label: 'BASEPRI=0x20', at: 'u-20' } ],
        spans: [ { id: 'u-cut', label: '從門檻往右全部擋住', from: 'u-20', to: 'u-hi', side: 'bottom' } ] },
    ],
    caption: '門檻沒有動，動的是 IRQ。lm3s6965 只有 3 個優先級位元，所以數值只有 0x00、0x20、0x40 … 0xe0 共 8 級。',
  })
  .p('<code>z_arm_interrupt_init</code> 就是把所有 IRQ 的優先級數值改成 0x20，移到門檻擋得住的範圍：')
  .code({
    file: IRQ, fn: 'void z_arm_interrupt_init(void)', title: 'z_arm_interrupt_init（節錄）',
    focus: {
      loop: { has: 'for (; irq < CONFIG_NUM_IRQS; irq++) {', refs: ['n-all'] },
      set:  { has: 'NVIC_SetPriority((IRQn_Type)irq, _IRQ_PRIO_OFFSET);', refs: ['n-after', 'u-20'], state: 'prio:z_arm_interrupt_init 之後' },
    },
  })
  .p(`迴圈從 0 跑到 <code>CONFIG_NUM_IRQS</code>，<code>B1</code> 是 ${r('n-all', '43 個')}。每個都設成 <code>_IRQ_PRIO_OFFSET</code>，也就是 1。` +
     `<code>NVIC_SetPriority</code> 會把 1 左移到高位，在只有 3 個優先級位元的 lm3s6965 上，暫存器裡就是 ${r('n-after', '<b>0x20</b>')}。`)
  .p('函式註解直接寫出原因：確保所有中斷的優先級是 <code>_EXC_IRQ_DEFAULT_PRIO</code> 而不是復位時的 0，這樣用 BASEPRI 鎖中斷才會照預期運作。',
     { cite: [IRQ, '* not 0, which they have it set to when coming out of reset. This ensures that'] })
  .fig({
    type: 'table', id: 'nvic', title: 'NVIC 優先級暫存器（每個 IRQ 一個位元組）',
    cols: ['時間點', '前 8 個 IRQ 的值', 'BASEPRI=0x20 擋得住嗎？'],
    rows: [
      { id: 'n-before', cells: ['z_prep_c 剛進來', '<code>00 00 00 00 …</code>', '擋不住：0 比 0x20 優先'], cls: 'bad' },
      { id: 'n-after', cells: ['z_cstart 剛進來', '<code>20 20 20 20 20 20 20 20</code>', '擋得住：0x20 ≥ 0x20'], cls: 'ok' },
      { id: 'n-all', cells: ['範圍', 'IRQ 0 … 42（共 43 個）', '<code>CONFIG_NUM_IRQS=43</code>'] },
    ],
    caption: 'BASEPRI 只擋「優先級數值大於或等於它」的例外。數值越小越優先，所以復位值 0 反而會穿過去。',
  })
  .p('你可能會問：此時 NVIC 根本還沒打開任何中斷（實測到切進 main 之前，負責開關中斷的 ISER 暫存器都是 0），現在不會觸發中斷，為什麼要急著改優先級？' +
     '因為這是在為接下來的兩件事鋪路：第一，後面驅動初始化打開某個 IRQ 的 ISER 時，系統還在開機鎖中斷期間，如果優先級仍停在 0，該中斷會立刻衝進來；' +
     '第二，系統跑起來之後，Zephyr 在 Cortex-M3 用 <code>__set_BASEPRI_MAX(_EXC_IRQ_DEFAULT_PRIO)</code> 實作 <code>irq_lock()</code>，所有 IRQ 的優先級數值必須先改成 0x20 以上，核心要保護一小段不能被打斷的程式（臨界區，Ch7 細講）時才鎖得住。',
     { cite: ['zephyr/include/zephyr/arch/arm/asm_inline_gcc.h', '__set_BASEPRI_MAX(_EXC_IRQ_DEFAULT_PRIO);'] })
  .aside('為什麼不直接把門檻設成 <code>BASEPRI=0</code>？因為 Cortex-M 硬體規定 <code>BASEPRI=0</code> 是「關閉遮罩（全部放行）」——第 4 回切進 main 時，就是把 0 寫進 BASEPRI 來打開中斷；最小能設的非零門檻就是 <code>0x20</code>。' +
     '同時 Zephyr 也刻意把優先級 0 留給 fault 與 SVC，所以解法是把所有一般 IRQ 改成 <code>0x20</code>，而不是去擋優先級 0。' +
     '上一回的 BASEPRI 和這一回的 NVIC 設定是同一套鎖的兩半：只架門檻、不改 IRQ 的優先級，鎖中斷就不成立。', { kind: 'think', title: '想一想' })
  .conclude('z_arm_interrupt_init 把 43 個 IRQ 的優先級從復位值 0 改成 1（暫存器值 0x20），讓 BASEPRI=0x20 真的能擋住它們。',
    { proof: '<code>x/8bx 0xE000E400</code>：<code>z_prep_c</code> 剛進來時全是 <code>0x00</code>，<code>z_cstart</code> 剛進來時全是 <code>0x20</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('把 MSP 交給中斷堆疊', {
    goal: '讓中斷有專屬的堆疊（MSP 指向 z_interrupt_stacks）。',
    problem: '上一回把 C 程式搬到 PSP，就是為了空出 MSP。現在要真的把 MSP 設好。' })
  .p('現在進入 <code>kernel/init.c</code>，這裡的程式與架構無關。<code>z_cstart</code> 的開頭只有兩件事跟本回有關：')
  .code({
    file: INIT, fn: 'FUNC_NORETURN void z_cstart(void)',
    to: 'arch_kernel_init();',
    title: 'z_cstart（前半）',
    focus: {
      early: { has: 'z_sys_init_run_level(INIT_LEVEL_EARLY);' },
      arch:  { has: 'arch_kernel_init();' },
    },
  })
  .p(`第一，<code>z_sys_init_run_level(INIT_LEVEL_EARLY)</code> 執行 EARLY 等級的初始化項目。` +
     '<code>B1</code> 在這一級<b>一個項目都沒有</b>：linker 產生的 <code>__init_EARLY_start</code> 和 <code>__init_PRE_KERNEL_1_start</code> 是同一個位址，迴圈一次都不跑。' +
     '這個機制下一回細看。')
  .p(`第二，<code>arch_kernel_init()</code> 是每個架構自己的初始化。Cortex-M 的版本是一個 inline 函式：`)
  .code({
    file: KAF, fn: 'static ALWAYS_INLINE void arch_kernel_init(void)',
    focus: {
      stk:  { has: 'z_arm_interrupt_stack_setup();', refs: ['r-isr'], state: 'msp:arch_kernel_init 之後' },
      exc:  { has: 'z_arm_exc_setup();' },
      flt:  { has: 'z_arm_fault_init();' },
      idle: { has: 'z_arm_cpu_idle_init();' },
      clr:  { has: 'z_arm_clear_faults();' },
    },
  })
  .aside('反灰的 <code>CONFIG_ARM_MPU</code> 那段設定記憶體保護單元（MPU）。Zephyr 的 lm3s6965 設定沒有宣告 MPU，所以 <code>B1</code> 沒有啟用，這段沒有編譯。', { kind: 'deep' })
  .p(`第一行 ${st('msp:arch_kernel_init 之後', '<code>z_arm_interrupt_stack_setup()</code>')} 就是第 1 回埋下的伏筆。它的內容很短：`)
  .code({
    file: STK, fn: 'static ALWAYS_INLINE void z_arm_interrupt_stack_setup(void)',
    to: '__set_MSP(msp);',
    title: 'z_arm_interrupt_stack_setup（前半）',
    focus: {
      calc: { has: 'uint32_t msp = (uint32_t)(K_KERNEL_STACK_BUFFER(z_interrupt_stacks[0])) +', refs: ['r-isr'] },
      set:  { has: '__set_MSP(msp);', refs: ['q-msp'], state: 'msp:arch_kernel_init 之後' },
    },
  })
  .p(`算出 <code>z_interrupt_stacks[0]</code> 的頂端，寫進 ${r('q-msp', 'MSP')}（這時開機 C 程式的 ${r('q-psp', 'PSP')} 也在同一塊堆疊裡）。註解說：在 Cortex-M 上，中斷堆疊就是登記在 MSP 裡，例外發生時硬體自動切過去。` +
     '從這一刻起，任何例外進來都會用 <code>z_interrupt_stacks</code>。',
     { cite: [STK, '* On Cortex-M, the interrupt stack is registered in the MSP (main stack'] })
  .fig({
    type: 'memory', id: 'msp', title: 'MSP 從 z_main_stack 搬到 z_interrupt_stacks',
    states: [
      { name: 'z_cstart 剛進來', note: 'PSP 在中斷堆疊裡，MSP 還在 z_main_stack 頂端。',
        regions: ram({ isr: 'hot', main: 'data' }),
        ptrs: [ { id: 'q-psp', label: 'PSP', at: 'r-isr:end' }, { id: 'q-msp', label: 'MSP', at: 'r-main:end' } ] },
      { name: 'arch_kernel_init 之後', note: 'MSP 搬到 z_interrupt_stacks 頂端，和 PSP 在同一塊堆疊。z_main_stack 沒人用了。',
        regions: ram({ isr: 'hot', main: 'free' }),
        ptrs: [ { id: 'q-psp', label: 'PSP', at: 'r-isr:end' }, { id: 'q-msp', label: 'MSP', at: 'r-isr:end' } ] },
    ],
    caption: '兩個指標指在同一個頂端看起來危險，但 BASEPRI 擋著中斷，MSP 只是「登記」在那裡，還沒有人真的用它。',
  })
  .aside('在 <code>z_cstart</code> 第一行：<code>info registers msp psp</code> → <code>msp 0x20001058</code>、<code>psp 0x20000b50</code>。' +
     '<br><code>arch_kernel_init</code> 是 <code>ALWAYS_INLINE</code>，沒有獨立的函式可以斷。改斷在它之後第一個被呼叫的函式 <code>z_dummy_thread_init</code>：<code>msp 0x20000b58</code>、<code>psp 0x20000b30</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('z_cstart 先跑空的 EARLY 等級，再由 arch_kernel_init 把 MSP 設成 z_interrupt_stacks 頂端，中斷從此有了自己的堆疊。',
    { proof: 'MSP：<code>0x20001058</code> → <code>0x20000b58</code>（<code>z_interrupt_stacks</code> 頂端）' })

  // ── 6 ────────────────────────────────────────────────
  .section('設好例外的優先級與開關', {
    goal: '設定例外的優先級，並打開 fault 偵測。',
    problem: 'MSP 好了，但各種系統例外（PendSV、SVC、fault）的優先級和開關還是復位值，之後的執行緒切換與錯誤處理都依賴它們。' })
  .p('MSP 之後，<code>arch_kernel_init</code> 還呼叫了 <code>z_arm_exc_setup</code> 和 <code>z_arm_fault_init</code>。先看第一個的前半段：')
  .code({
    file: EXH, fn: 'static ALWAYS_INLINE void z_arm_exc_setup(void)',
    to: '#endif /* CONFIG_CPU_CORTEX_M_HAS_PROGRAMMABLE_FAULT_PRIOS */',
    title: 'z_arm_exc_setup（前半）',
    skip: [['#if defined(CONFIG_CORTEX_M_DEBUG_MONITOR_HOOK)', '#endif /* CONFIG_ARM_SECURE_FIRMWARE */'],
           ['#if defined(CONFIG_ARM_SECURE_FIRMWARE)', '#endif /* CONFIG_ARM_SECURE_FIRMWARE */', 175, 180]],
    focus: {
      pendsv: { has: 'NVIC_SetPriority(PendSV_IRQn, _EXC_PENDSV_PRIO);', refs: ['x-pendsv'] },
      svc:    { has: 'NVIC_SetPriority(SVCall_IRQn, _EXC_SVC_PRIO);', refs: ['x-svc'] },
      mm:     { has: 'NVIC_SetPriority(MemoryManagement_IRQn, _EXC_FAULT_PRIO);', refs: ['x-fault'] },
      ena:    { has: 'SCB->SHCSR |=', refs: ['x-shcsr'] },
    },
  })
  .p(`${r('x-pendsv', '<b>PendSV</b>')}（Pendable Service Call，可懸置的系統服務例外，Zephyr 用它做執行緒切換）設成 <code>_EXC_PENDSV_PRIO</code>（0xff），也就是最低優先級。註解說：不管用不用，PendSV 一律設成最低。` +
     `${r('x-svc', '<b>SVCall</b>')}（Supervisor Call，<code>svc</code> 指令觸發的系統呼叫例外）設成 <code>_EXC_SVC_PRIO</code>，在 <code>B1</code> 是 0。` +
     `三種 ${r('x-fault', 'fault')} 是 MemManage（存取了不允許的記憶體）、BusFault（讀寫匯流排時出錯，例如那個位址沒有東西）和 UsageFault（指令執行出錯，例如未定義的指令），都設成 <code>_EXC_FAULT_PRIO</code>，也是 0（這些系統例外的優先級存放在 SCB 的 <b>SHPR1–SHPR3</b> 暫存器）。`,
     { cite: [[EXC, '#define _EXC_PENDSV_PRIO      0xff'],
              ['modules/hal/cmsis_6/CMSIS/Core/Include/core_cm3.h', 'SCB->SHPR[(((uint32_t)IRQn) & 0xFUL)-4UL] = (uint8_t)((priority << (8U - __NVIC_PRIO_BITS)) & (uint32_t)0xFFUL);']] })
  .p(`最後一行把 SCB 的 <b>SHCSR</b>（系統處理常式控制與狀態暫存器）裡三個 enable 位元打開，註解寫的是「Enable Usage, Mem, &amp; Bus Faults」。GDB 看到 ${r('x-shcsr', 'SHCSR')} 的這三個位元從 0 變成 1。`)
  .p('接著 <code>z_arm_fault_init</code> 在 ARMv7-M 上設定 <code>SCB->CCR</code>（組態與控制暫存器）的 <code>DIV_0_TRP</code>，讓除以零觸發 UsageFault。',
     { cite: [FLT, 'SCB->CCR |= SCB_CCR_DIV_0_TRP_Msk;'] })
  .aside('SVCall 的優先級是 0，因為 <code>B1</code> 沒開 <code>ZERO_LATENCY_IRQS</code>。' +
     '<code>B1</code> 也沒開 <code>TRAP_UNALIGNED_ACCESS</code>，所以 <code>z_arm_fault_init</code> 清掉 <code>UNALIGN_TRP</code>。' +
     '<code>arch_kernel_init</code> 剩下的 <code>z_arm_cpu_idle_init</code> 和 <code>z_arm_clear_faults</code> 本回略過。',
     { kind: 'deep' })
  .fig({
    type: 'table', id: 'exc', title: 'GDB 讀到的 SCB 暫存器',
    cols: ['暫存器', 'z_cstart 剛進來', '切到 main 之前', '意思'],
    rows: [
      { id: 'x-fault', cells: ['SHPR1', '0', '0', 'MemManage / BusFault / UsageFault 優先級 0'] },
      { id: 'x-svc', cells: ['SHPR2', '0', '0', 'SVCall 優先級 0'] },
      { id: 'x-pendsv', cells: ['SHPR3', '0', '<b>0x20e00000</b>', 'PendSV 位元組 = 0xe0（0xff 左移 5 位，只留低 8 位）；SysTick = 0x20'], cls: 'hot' },
      { id: 'x-shcsr', cells: ['SHCSR', '0', '<b>0x00070000</b>', '位元 16–18：三種 fault 打開'], cls: 'hot' },
      { id: 'x-ccr', cells: ['CCR', '0x00000200', '<b>0x00000210</b>', '加上位元 4：DIV_0_TRP'], cls: 'hot' },
    ],
    caption: '第三欄（切到 main 之前）是在 arch_switch_to_main_thread 讀的，中間還跑過 PRE_KERNEL 的初始化。SysTick 的 0x20 是計時器驅動設的，不是 z_arm_exc_setup。',
  })
  .p('表裡的 SysTick 值要小心解讀。SysTick 是 Cortex-M 內建的計時器，時間到會送出中斷，Zephyr 在 <code>B1</code> 用它計時。<code>B1</code> 開了 <code>CORTEX_M_SYSTICK</code>，所以 <code>z_arm_exc_setup</code> 裡設定 SysTick 的那段 <code>#if</code> 不成立；' +
     'SHPR3 的 SysTick 位元組是 PRE_KERNEL_2 的 <code>sys_clock_driver_init</code> 設的。',
     { cite: ['zephyr/drivers/timer/cortex_m_systick.c', 'NVIC_SetPriority(SysTick_IRQn, SYSTICK_IRQ_PRIO);', 574] })
  .aside('PendSV 是 Zephyr 在 Cortex-M 上切換執行緒的地方（<code>B1</code> 沒開 <code>USE_SWITCH</code>）。' +
     '它被設成最低優先級；它和其他中斷的先後關係，細節在 Ch4。', { kind: 'note', title: '小提醒' })
  .conclude('arch_kernel_init 接著把 PendSV 設成最低優先級、SVC 與三種 fault 設成 0，並打開 MemManage、BusFault、UsageFault 與除零陷阱。',
    { proof: '切到 main 之前：SHPR3 <code>0x20e00000</code>、SHCSR <code>0x00070000</code>、CCR <code>0x00000210</code>（<code>z_cstart</code> 剛進來時分別是 0、0、<code>0x200</code>）。讀取位址：SHPR1 <code>0xE000ED18</code>、SHPR2 <code>0xE000ED1C</code>、SHPR3 <code>0xE000ED20</code>、SHCSR <code>0xE000ED24</code>、CCR <code>0xE000ED14</code>' })

  .verify('<p>在 QEMU 用 GDB 依序停在 <code>z_cstart</code> 和 <code>arch_switch_to_main_thread</code>，對照本回的完成狀態：</p><ol><li>VTOR：<code>p/x *(unsigned int*)0xE000ED08</code> → <code>0x0</code>，就是向量表的位址。</li><li><code>.bss</code>：788 B 逐字檢查，非 0 的字數是 0。</li><li><code>.data</code>：<code>x/4wx 0x20000000</code> 與 Flash <code>0x2888</code> 的 4 個字相同。</li><li>NVIC：<code>x/8bx 0xE000E400</code> → 全是 <code>0x20</code>。</li><li>MSP：<code>arch_kernel_init</code> 返回後是 <code>0x20000b58</code>，<code>z_interrupt_stacks</code> 頂端。</li><li>SHPR3 <code>0x20e00000</code>：<code>0xe0</code> 是本回設的 PendSV 最低優先級；高位的 <code>0x20</code> 是下一回 PRE_KERNEL_2 設的 SysTick。SHCSR <code>0x00070000</code>：三種 fault 打開。</li></ol><p><b>C 程式和中斷處理都有了能用的執行環境。</b></p>')
  .next('現在 CPU 有了正確的全域變數、VTOR、NVIC 優先級，MSP 也交給了中斷堆疊。<code>z_cstart</code> 接下來要初始化驅動：' +
        '<code>B1</code> 在 PRE_KERNEL_1 和 PRE_KERNEL_2 有 6 個項目。但它們是誰登記的？核心連一張註冊表都沒有，' +
        '怎麼知道該呼叫誰、按什麼順序？下一回揭曉。')
  .emit();
