// 第 1 回：從上電第一條指令到切進 PSP
const S = require('/Users/robert/.claude/skills/code-story/scripts/story-lib.js');
const P = S.project({ root: '/Users/robert/zephyrproject',
                      config: '/Users/robert/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const VT = 'zephyr/arch/arm/core/cortex_m/vector_table.S';
const RS = 'zephyr/arch/arm/core/cortex_m/reset.S';
const INIT = 'zephyr/kernel/init.c';
const EXC = 'zephyr/include/zephyr/arch/arm/cortex_m/exception.h';

// B1 的 RAM 開頭三塊堆疊（GDB 讀出的位址，見各節 aside）
const ramRegions = (hot) => [
  { id: 'm-isr',  label: 'z_interrupt_stacks', sub: '0x20000358 · 2048 B', w: 8, cls: hot === 'isr' ? 'hot' : 'info' },
  { id: 'm-idle', label: 'z_idle_stacks',      sub: '0x20000b58 · 256 B',  w: 3, cls: 'dim' },
  { id: 'm-main', label: 'z_main_stack',       sub: '0x20000c58 · 1024 B', w: 5, cls: hot === 'main' ? 'hot' : 'data' },
];

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('CPU 剛上電，第一個堆疊和第一條指令從哪裡來？', { lead: 'Cortex-M 復位時只讀向量表的前兩個字' })
  .p('Cortex-M3 復位之後，還沒有任何軟體在跑。CPU 只做一件事：從向量表讀兩個 32 位元的字。' +
     '第一個字放進 <b>MSP（主堆疊指標）</b>，第二個字當成第一條指令的位址。' +
     '所以「開機從哪裡開始」這個問題，答案寫在 Zephyr 的向量表檔案裡。')
  .code({
    file: VT,
    fn: 'SECTION_SUBSEC_FUNC(exc_vector_table,_vector_table_section,_vector_table)',
    end: '.word z_arm_hard_fault',
    focus: {
      msp:   { has: '.word z_main_stack + CONFIG_MAIN_STACK_SIZE', refs: ['v-msp'] },
      reset: { has: '.word z_arm_reset', refs: ['v-reset'] },
    },
    title: 'vector_table.S：向量表的開頭',
  })
  .p('先看 <code>.word</code>：它是組譯器指令，不是 CPU 指令，不會被執行。意思是「在這個位置放一個 32 位元（4 bytes）的值」，' +
     '像 <code>z_arm_reset</code> 這種符號會由組譯器和 linker 換成真實位址。所以向量表只是一張<b>位址表</b>，不是程式。')
  .p('一行一行看：')
  .p(`第一，${r('v-msp', '<code>.word z_main_stack + CONFIG_MAIN_STACK_SIZE</code>')} 是第 0 格。` +
     '<code>z_main_stack</code> 是 <code>kernel/init.c</code> 定義的一塊陣列，加上它的大小就是<b>這塊陣列的頂端</b>。' +
     'ARM 的堆疊往低位址長，所以頂端就是空堆疊的起點。', { cite: [INIT, 'K_THREAD_STACK_DEFINE(z_main_stack, CONFIG_MAIN_STACK_SIZE);'] })
  .p(`第二，${r('v-reset', '<code>.word z_arm_reset</code>')} 是第 1 格，也就是 Reset 向量。CPU 讀完它就跳過去執行。` +
     '後面的格子是 NMI、HardFault、其他系統例外和各個 IRQ 的入口，要等例外發生才會用到。')
  .fig({
    type: 'memory', id: 'vt', title: 'Flash 位址 0x00000000 起的向量表（B1）',
    regions: [
      { id: 'v-msp',   label: '[0] 初始 MSP', sub: '0x20001058', w: 4, cls: 'meta' },
      { id: 'v-reset', label: '[1] Reset',    sub: '0x000006cd', w: 4, cls: 'hot' },
      { id: 'v-nmi',   label: '[2] NMI',      sub: 'z_arm_nmi', w: 3, cls: 'dim' },
      { id: 'v-hf',    label: '[3] HardFault', sub: 'z_arm_hard_fault', w: 3, cls: 'dim' },
      { id: 'v-rest',  label: '…',            sub: '其餘例外與 IRQ', w: 3, cls: 'dim' },
    ],
    ptrs: [ { id: 'v-base', label: '0x00000000', at: 'v-msp' } ],
    caption: 'Reset 格子的值是 0x6cd：最低位元 1 表示 Thumb 指令集，實際位址是 0x6cc（z_arm_reset）。',
  })
  .aside('在 QEMU 用 GDB 停在第一條指令（<code>west build -d build -t debugserver</code>，再 <code>target remote :1234</code>）：' +
     '<br><code>x/2wx 0</code> → <code>0x20001058 0x000006cd</code>' +
     '<br><code>info registers pc msp</code> → <code>pc 0x6cc &lt;z_arm_reset&gt;</code>、<code>msp 0x20001058</code>' +
     '<br><code>p/x &amp;z_main_stack</code> → <code>0x20000c58</code>，加 1024 正好是 <code>0x20001058</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('硬體從向量表第 0 格載入 MSP（指向 z_main_stack 頂端），從第 1 格取得 z_arm_reset 的位址並開始執行。')

  // ── 2 ────────────────────────────────────────────────
  .section('MSP 明明已經有值了，reset.S 為什麼又設一次？', { lead: 'B1 關掉的 #if 很多，真正執行的只有兩行' })
  .p('打開 <code>reset.S</code>，你會看到一大堆 <code>#if</code>。在 <code>B1</code> 的 <code>.config</code> 裡，' +
     '<code>INIT_ARCH_HW_AT_BOOT</code>、<code>SOC_EARLY_RESET_HOOK</code>、<code>PM_S2RAM</code> 都沒有開，所以這些區塊不會被編譯進去。' +
     '剩下最先執行的，就是重設 MSP 的兩行。')
  .code({
    file: RS,
    fn: 'SECTION_SUBSEC_FUNC(TEXT,_reset_section,z_arm_reset)',
    end: '* Note: Make sure that variables like z_sys_post_kernel',
    from: '#if defined(CONFIG_INIT_ARCH_HW_AT_BOOT)',
    skip: [['/* Reset CONTROL register */', '#endif /* CONFIG_INIT_ARCH_HW_AT_BOOT */'],
           ['* Temporarily set MSP to interrupt stack', 'bl arch_pm_s2ram_resume'],
           ['* MSP needs to be set to main stack for following scenarios:', '* Since these scenarios cover most of the cases, we set MSP to']],
    focus: {
      ldr: { has: 'ldr r0, =z_main_stack + CONFIG_MAIN_STACK_SIZE', refs: ['m-main'] },
      msr: { has: 'msr msp, r0', refs: ['p-msp'], near: 148 },
    },
    title: 'reset.S：z_arm_reset 的開頭',
  })
  .p(`第一行把 ${r('m-main', 'z_main_stack 頂端')} 的位址載入 <code>r0</code>，第二行把它寫進 ${r('p-msp', 'MSP')}。` +
     '值跟向量表第 0 格一模一樣。')
  .p('為什麼要重寫？原始碼註解列了三種情況：開了 <code>PM_S2RAM</code>、開了 <code>INIT_ARCH_HW_AT_BOOT</code>（被 bootloader 或除錯器載入時 MSP 可能是舊值），' +
     '或開了 <code>INIT_STACKS</code>。註解最後說，因為這些情況涵蓋大部分用途，所以一律設定。' +
     '<code>B1</code> 三個都沒開，所以這兩行在 <code>B1</code> 只是<b>把同一個值再寫一次</b>。',
     { cite: [RS, '* Since these scenarios cover most of the cases, we set MSP to'] })
  .fig({
    type: 'memory', id: 'ram1', title: 'B1 RAM 開頭的三塊堆疊（低位址在左）',
    regions: ramRegions('main'),
    ptrs: [ { id: 'p-msp', label: 'MSP', at: 'm-main:end' } ],
    caption: '三塊堆疊在 RAM 裡緊鄰。寬度只是示意。此刻只有 MSP 有意義，它指著 z_main_stack 的頂端。',
  })
  .p('另外，<code>z_arm_reset</code> 還有一個別名 <code>__start</code>。註解說明：有些 bootloader 不走 Reset 向量，' +
     '而是找 <code>z_arm_reset</code> 或 <code>__start</code> 符號直接跳過來。這種情況下，硬體不會幫你從向量表載入 MSP。',
     { cite: [RS, '* The entry point is located at the z_arm_reset symbol, which'] })
  .conclude('在 B1 上 reset.S 第一件事是把 MSP 重設為 z_main_stack 頂端；這個值與向量表相同，重設是為了 3 種情況：省電喚醒（PM_S2RAM）、chain-load 或 debugger 載入（INIT_ARCH_HW_AT_BOOT）、INIT_STACKS。')

  // ── 3 ────────────────────────────────────────────────
  .section('開機還沒準備好，怎麼擋住中斷？', { lead: 'B1 是 ARMv7-M，用 BASEPRI，不用 cpsid i' })
  .p('核心還沒準備好處理中斷，所以要先把中斷擋住。很多資料說開機用 <code>cpsid i</code>。' +
     '但 <code>reset.S</code> 依架構分兩條路：')
  .code({
    file: RS,
    fn: 'SECTION_SUBSEC_FUNC(TEXT,_reset_section,z_arm_reset)',
    end: 'bl z_prep_c',
    from: '/* lock interrupts: will get unlocked when switch to main task */',
    to: '#error Unknown ARM architecture',
    focus: {
      cpsid: { has: 'cpsid i', refs: ['t-v6'] },
      prio:  { has: 'movs.n r0, #_EXC_IRQ_DEFAULT_PRIO', refs: ['t-v7'] },
      bp:    { has: 'msr BASEPRI, r0', refs: ['t-v7'] },
    },
    title: 'reset.S：鎖中斷',
  })
  .p(`${r('t-v6', 'ARMv6-M / ARMv8-M Baseline')} 沒有 BASEPRI 暫存器，只能用 <code>cpsid i</code> 把 PRIMASK 設成 1，擋掉所有可設定優先級的中斷。` +
     `${r('t-v7', 'ARMv7-M / ARMv8-M Mainline')} 走另一條路：把 <code>_EXC_IRQ_DEFAULT_PRIO</code> 寫進 <b>BASEPRI</b>。` +
     '<code>B1</code> 是 Cortex-M3，<code>.config</code> 裡是 <code>CONFIG_ARMV7_M_ARMV8_M_MAINLINE=y</code>，所以走 BASEPRI。')
  .p('BASEPRI 的意思是「優先級數值大於或等於這個值的例外，全部擋住」。那 <code>_EXC_IRQ_DEFAULT_PRIO</code> 是多少？' +
     '它等於 <code>Z_EXC_PRIO(_IRQ_PRIO_OFFSET)</code>。<code>B1</code> 有可程式化的 fault 優先級，所以 <code>_IRQ_PRIO_OFFSET</code> = 1。' +
     'lm3s6965 的 NVIC 只有 3 個優先級位元，所以 <code>Z_EXC_PRIO(1)</code> = <code>1 &lt;&lt; (8-3)</code> = <b>0x20</b>。',
     { cite: [[EXC, '#define Z_EXC_PRIO(pri) (((pri) << (8 - NUM_IRQ_PRIO_BITS)) & 0xff)'],
              [EXC, '#define _EXCEPTION_RESERVED_PRIO 1'],
              ['zephyr/dts/arm/ti/lm3s6965.dtsi', 'arm,num-irq-priority-bits = <3>;']] })
  .fig({
    type: 'table', id: 'lock', title: '兩種鎖中斷的方式',
    cols: ['架構', '指令', '擋住什麼', 'B1'],
    rows: [
      { id: 't-v6', cells: ['ARMv6-M / v8-M Baseline', '<code>cpsid i</code>', 'PRIMASK=1：所有可設定優先級的例外', '不適用'], cls: 'dim' },
      { id: 't-v7', cells: ['ARMv7-M / v8-M Mainline', '<code>msr BASEPRI, 0x20</code>', '優先級數值 ≥ 0x20 的例外；優先級 0 的 fault 仍能進來', '<b>使用這條</b>'], cls: 'hot' },
    ],
    caption: 'exception.h 的註解說明：可設定優先級的 fault 放在最高的優先級 0，一般 IRQ 永遠排在它後面。所以 BASEPRI=0x20 擋不到 fault。',
  })
  .aside('停在 <code>z_prep_c</code> 時讀暫存器：<code>info registers basepri</code> → <code>basepri 0x20</code>。' +
     '剛復位時讀到的是 <code>0x0</code>，表示沒有遮蔽。', { kind: 'note', title: 'GDB 實測' })
  .conclude('B1 是 ARMv7-M，reset.S 把 BASEPRI 設為 0x20 擋住一般中斷，而不是用 cpsid i；優先級 0 的 fault 仍然可以進來。')

  // ── 4 ────────────────────────────────────────────────
  .section('為什麼要把堆疊從 MSP 切到 PSP？', { lead: '讓 MSP 空出來，之後交給中斷' })
  .p('Cortex-M 有兩個堆疊指標：<b>MSP</b> 和 <b>PSP</b>。例外發生時，硬體一律用 MSP。' +
     '一般程式用哪一個，由 <code>CONTROL</code> 暫存器的 SPSEL 位元決定。<code>reset.S</code> 在跳進 C 之前，先把一般程式改成用 PSP：')
  .code({
    file: RS,
    fn: 'SECTION_SUBSEC_FUNC(TEXT,_reset_section,z_arm_reset)',
    end: 'bl z_prep_c',
    from: '* Set PSP and use it to boot without using MSP, so that it',
    to: 'bl z_prep_c',
    skip: [['* When changing the stack pointer, software must use an ISB instruction', '* after the ISB instruction execute using the new stack pointer.'],
           ["* 'bl' jumps the furthest of the branch instructions that are", '* (even though we do not intend to return).']],
    focus: {
      base: { has: 'ldr r0, =z_interrupt_stacks', refs: ['m-isr'], near: 213 },
      add:  { has: 'adds r0, r0, r1', refs: ['m-isr'] },
      psp:  { has: 'msr PSP, r0', refs: ['p-psp'], state: 'ram2:切換後' },
      ctrl: { has: 'msr CONTROL, r0', near: 220, refs: ['p-psp'], state: 'ram2:切換後' },
      isb:  { has: 'isb', near: 226 },
      jump: { has: 'bl z_prep_c' },
    },
    title: 'reset.S：設定 PSP 並切換',
  })
  .p('一行一行看：')
  .p(`第一，前三行算出 ${r('m-isr', '<code>z_interrupt_stacks</code> 的頂端')}：起點加上 <code>CONFIG_ISR_STACK_SIZE</code>（<code>B1</code> 是 2048）。` +
     '<code>B1</code> 沒有 MPU guard，所以 <code>MPU_GUARD_ALIGN_AND_SIZE</code> 是 0。')
  .p(`第二，${st('ram2:切換後', '<code>msr PSP, r0</code>')} 把這個頂端寫進 PSP。`)
  .p('第三，讀出 <code>CONTROL</code>，OR 上 2（SPSEL 位元），再寫回去。從這一刻起，一般程式的 <code>sp</code> 就是 PSP。' +
     '<code>B1</code> 沒有 PAC/BTI，那兩個遮罩都是 0。')
  .p('第四，<code>isb</code> 確保後面的指令用新的堆疊指標。最後 <code>bl z_prep_c</code> 進入 C。')
  .fig({
    type: 'memory', id: 'ram2', title: '切換前後，兩個堆疊指標指哪裡',
    states: [
      { name: '切換前', note: 'CONTROL=0：程式用 MSP，在 z_main_stack 上跑。',
        regions: ramRegions('main'),
        ptrs: [ { id: 'p-msp', label: 'MSP（使用中）', at: 'm-main:end' } ] },
      { name: '切換後', note: 'CONTROL=2：程式改用 PSP，在 z_interrupt_stacks 上跑。MSP 暫時沒人用。',
        regions: ramRegions('isr'),
        ptrs: [ { id: 'p-psp', label: 'PSP（使用中）', at: 'm-isr:end' },
                { id: 'p-msp', label: 'MSP', at: 'm-main:end' } ] },
    ],
    caption: '注意這個交叉：開機程式借用中斷堆疊來跑 C，而 MSP 留在 z_main_stack 上，等著被改寫。',
  })
  .p('這裡有個看起來反過來的安排：中斷堆疊被一般程式借去用了。為什麼可以？' +
     '<code>kernel/init.c</code> 在定義 <code>z_interrupt_stacks</code> 的地方寫了理由：' +
     '核心還沒有自己的堆疊時，這塊區域就當作系統堆疊；因為中斷在切到 main 執行緒之前都是關的，所以<b>一物兩用是安全的</b>。',
     { cite: [INIT, '* Note: This area is used as the system stack during kernel initialization,'] })
  .p('那切 PSP 的目的是什麼？<code>reset.S</code> 函式開頭的註解說得很直接：MSP 之後要指向唯一的中斷堆疊，' +
     '如果 C 程式正在用 MSP 跑，就沒辦法改它。所以先讓 C 程式改用 PSP，MSP 才能空出來。',
     { cite: [RS, '* We want to use the process stack pointer (PSP) instead of the MSP, since the'] })
  .aside('停在 <code>z_prep_c</code> 第一行：' +
     '<br><code>info registers sp msp psp control</code> → <code>sp 0x20000b58</code>、<code>msp 0x20001058</code>、<code>psp 0x20000b58</code>、<code>control 0x2</code>' +
     '<br><code>p/x &amp;z_interrupt_stacks</code> → <code>0x20000358</code>，加 2048 正好是 <code>0x20000b58</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .aside('PSP 現在指著 <code>z_interrupt_stacks</code> 的頂端，MSP 指著 <code>z_main_stack</code> 的頂端。' +
     '到了 main 執行緒開始跑時，這兩個指標各自會指到哪裡？先猜猜看，下一回和第 4 回會揭曉。', { kind: 'think', title: '想一想' })
  .conclude('reset.S 把 PSP 指到 z_interrupt_stacks 頂端並設定 CONTROL.SPSEL，讓 C 程式改用 PSP，MSP 才能在之後改指向中斷堆疊。')

  // ── 5 ────────────────────────────────────────────────
  .section('跳進 z_prep_c 那一刻，CPU 的狀態長什麼樣？', { lead: '用 GDB 在三個時間點拍照' })
  .p('前面四節講了十幾條指令。我們把它們對 CPU 暫存器做的事，用 GDB 在三個時間點各讀一次，排在一起看。' +
     '讀法都一樣：停下來，再執行 <code>info registers pc msp psp control basepri</code>。')
  .fig({
    type: 'struct', id: 'regs', title: 'GDB 讀到的暫存器（B1，QEMU）',
    structs: [
      { name: '① 復位後第一條指令', fields: [
        { id: 'r1-pc', name: 'pc', val: '0x6cc', note: 'z_arm_reset' },
        { id: 'r1-msp', name: 'msp', val: '0x20001058', note: 'z_main_stack 頂端', cls: 'meta' },
        { id: 'r1-psp', name: 'psp', val: '0x0', cls: 'dim' },
        { id: 'r1-ctl', name: 'control', val: '0x0', note: '用 MSP' },
        { id: 'r1-bp', name: 'basepri', val: '0x0', note: '不遮蔽' } ] },
      { name: '② 進入 z_prep_c', fields: [
        { id: 'r2-pc', name: 'pc', val: '0x1d30', note: 'z_prep_c' },
        { id: 'r2-msp', name: 'msp', val: '0x20001058', note: '沒變', cls: 'meta' },
        { id: 'r2-psp', name: 'psp', val: '0x20000b58', note: 'z_interrupt_stacks 頂端', cls: 'hot' },
        { id: 'r2-ctl', name: 'control', val: '0x2', note: 'SPSEL=1，用 PSP', cls: 'hot' },
        { id: 'r2-bp', name: 'basepri', val: '0x20', note: '擋住一般中斷', cls: 'hot' } ] },
      { name: '③ arch_kernel_init 之後', fields: [
        { id: 'r3-msp', name: 'msp', val: '0x20000b58', note: '改指中斷堆疊頂端', cls: 'hot' },
        { id: 'r3-psp', name: 'psp', val: '0x20000b30', note: 'C 程式用掉 40 B' } ] },
    ],
    caption: '第 ③ 欄是下一回的結果，先放在這裡對照：MSP 從 z_main_stack 搬到了 z_interrupt_stacks。',
  })
  .p(`從 ① 到 ②，${r('r2-psp', 'PSP')}、${r('r2-ctl', 'CONTROL')}、${r('r2-bp', 'BASEPRI')} 三個值都變了，正好對應前面三節的程式。` +
     `${r('r2-msp', 'MSP')} 沒有動：它還指著 <code>z_main_stack</code> 頂端，因為 C 程式已經不用它了。`)
  .p(`第 ③ 欄先劇透一點：下一回的 <code>arch_kernel_init</code> 會把 ${r('r3-msp', 'MSP')} 改成 <code>0x20000b58</code>。` +
     `注意這個值跟 ② 的 PSP 一樣，兩個指標指著同一塊記憶體的頂端，而 ${r('r3-psp', 'PSP')} 已經往下用了一點。` +
     '這就是本回第 4 節說的「一物兩用」：開機期間，中斷堆疊同時是 C 程式的堆疊。')
  .aside('為什麼一物兩用不會出事？因為 BASEPRI=0x20 擋住了一般中斷，沒有中斷會進來使用 MSP。' +
     '這個條件是 <code>kernel/init.c</code> 的註解寫明的前提：中斷要等切到 main 執行緒才打開。', { kind: 'warn', title: '注意' })
  .conclude('跳進 z_prep_c 時，CPU 用 PSP 在 z_interrupt_stacks 上執行、BASEPRI=0x20 擋住一般中斷，MSP 仍停在 z_main_stack 頂端。')

  .next('現在 CPU 已經在 PSP 上跳進 <code>z_prep_c()</code>，但 C 語言需要的 <code>.bss</code> 全是垃圾、<code>.data</code> 還在 Flash 裡，' +
        'MSP 也還留在 <code>z_main_stack</code> 上。下一回看 <code>z_prep_c</code> 和 <code>arch_kernel_init</code> 怎麼把這些補齊，並把 MSP 交給中斷堆疊。')
  .emit();
