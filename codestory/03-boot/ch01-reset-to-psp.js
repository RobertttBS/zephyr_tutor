// 第 1 回：從上電第一條指令到切進 PSP
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const VT = 'zephyr/arch/arm/core/cortex_m/vector_table.S';
const RS = 'zephyr/arch/arm/core/cortex_m/reset.S';
const INIT = 'zephyr/kernel/init.c';
const EXC = 'zephyr/include/zephyr/arch/arm/cortex_m/exception.h';

// B1 的 RAM 開頭三塊堆疊（GDB 讀出的位址，見各節 aside）
const ramRegions = (hot) => [
  { id: 'm-isr',  label: 'z_interrupt_stacks', sub: '2048 B', w: 8, cls: hot === 'isr' ? 'hot' : 'info' },
  { id: 'm-idle', label: 'z_idle_stacks',      sub: '256 B',  w: 3, cls: 'dim' },
  { id: 'm-main', label: 'z_main_stack',       sub: '1024 B', w: 5, cls: hot === 'main' ? 'hot' : 'data' },
];

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('讓 CPU 找到第一條指令', {
    goal: '上電後，CPU 找到第一條指令，並且有一個堆疊可以用。',
    problem: '剛上電時，沒有任何軟體在跑，暫存器也都是空的。CPU 怎麼知道「第一條指令在哪」「堆疊在哪」？' })
  .p('硬體不可能猜，所以 ARM 規定一個約定：CPU 復位後，固定去<b>位址 0</b> 讀兩個 32 位元的字。' +
     '第一個字放進 <b>MSP（主堆疊指標）</b>，第二個字當成第一條指令的位址。所以我們要做的，就是在位址 0 準備好這兩個字。')
  .p('本回分 4 步走，每一節解決一個小問題。第一步，Zephyr 用向量表檔案準備位址 0 的兩個字：')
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
     '像 <code>z_arm_reset</code> 這種符號會由組譯器和 linker（連結器）換成真實位址。所以向量表只是一張<b>位址表</b>，不是程式。')
  .p('一行一行看：')
  .p(`第一，${r('v-msp', '<code>.word z_main_stack + CONFIG_MAIN_STACK_SIZE</code>')} 是第 0 格。` +
     '<code>z_main_stack</code> 是 <code>kernel/init.c</code> 定義的一塊陣列，加上它的大小就是<b>這塊陣列的頂端</b>。' +
     'ARM 的堆疊往低位址長，所以頂端就是空堆疊的起點。', { cite: [INIT, 'K_THREAD_STACK_DEFINE(z_main_stack, CONFIG_MAIN_STACK_SIZE);'] })
  .p(`第二，${r('v-reset', '<code>.word z_arm_reset</code>')} 是第 1 格，也就是 Reset 向量。CPU 讀完它就跳過去執行。`)
  .p('第 2 格以後是<b>例外</b>的入口。CPU 暫停目前的程式、改去執行另一段處理程式，這件事叫<b>例外</b>。依來源分成三類：' +
     '硬體（週邊或計時器）送來的叫<b>中斷</b>，其中週邊送來、有編號的叫外部中斷（<b>IRQ</b>）；程式自己出錯引起的叫 <b>fault</b>；還有幾種是軟體自己要求的（例如 SVC 和 PendSV，第 2 回會看到）。' +
     '這些格子依序放 <b>NMI</b>（不可遮罩的緊急中斷）、<b>HardFault</b>（嚴重錯誤的 fault）、其他系統例外和各個 IRQ 的入口，要等例外發生才會用到。')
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
  .conclude('硬體從向量表第 0 格載入 MSP（指向 z_main_stack 頂端），從第 1 格取得 z_arm_reset 的位址並開始執行。',
    { proof: 'MSP=<code>0x20001058</code>、pc=<code>0x6cc</code>（<code>z_arm_reset</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('確保堆疊是我們指定的', {
    goal: '不管 CPU 是怎麼被啟動的，MSP 都指向 <code>z_main_stack</code> 頂端。',
    problem: '上一節的向量表已經把 MSP 設好了，為什麼還要再設？因為不是每次啟動都經過向量表。' +
     'bootloader 或 debugger 可能直接跳到 <code>z_arm_reset</code>，這時 MSP 是舊值。' +
     '所以 <code>z_arm_reset</code> 的第一件事，就是不靠硬體，自己再設一次。' })
  .p('程式只有兩行：')
  .code({
    file: RS,
    fn: 'SECTION_SUBSEC_FUNC(TEXT,_reset_section,z_arm_reset)',
    end: '* Note: Make sure that variables like z_sys_post_kernel',
    from: '#if defined(CONFIG_INIT_ARCH_HW_AT_BOOT)',
    to: 'msr msp, r0', toNear: 148,
    skip: [['/* Reset CONTROL register */', '#endif /* CONFIG_CPU_CORTEX_M_HAS_SPLIM */'],
           ['#if defined(CONFIG_SOC_EARLY_RESET_HOOK)', '#endif /* CONFIG_PM_S2RAM */'],
           ['/*', '*/', 129, 146]],
    focus: {
      ldr: { has: 'ldr r0, =z_main_stack + CONFIG_MAIN_STACK_SIZE', refs: ['m-main'] },
      msr: { has: 'msr msp, r0', refs: ['p-msp'], near: 148 },
    },
    title: 'reset.S：z_arm_reset 的開頭',
  })
  .p(`第一行把 ${r('m-main', 'z_main_stack 頂端')} 的位址載入 <code>r0</code>，第二行把它寫進 ${r('p-msp', 'MSP')}。` +
     '值跟向量表第 0 格一模一樣。')
  .p('在 <code>B1</code>，這兩行只是<b>把同一個值再寫一次</b>（值跟向量表第 0 格一樣），但它讓後面的程式不必假設「是誰啟動我的」。',
     { cite: [[RS, '* MSP needs to be set to main stack for following scenarios:'],
              [RS, '* Since these scenarios cover most of the cases, we set MSP to'],
              [RS, 'search for a __start symbol instead, so create that alias here.']] })
  .fig({
    type: 'memory', id: 'ram1', title: 'B1 RAM 開頭的三塊堆疊（低位址在左）',
    regions: ramRegions('main'),
    ptrs: [ { id: 'p-msp', label: 'MSP', at: 'm-main:end' } ],
    caption: '三塊堆疊在 RAM 裡緊鄰。寬度只是示意。此刻只有 MSP 有意義，它指著 z_main_stack 的頂端。',
  })
  .aside('打開 <code>reset.S</code> 會看到一大堆 <code>#if</code>。B1 的 <code>.config</code> 沒開 <code>INIT_ARCH_HW_AT_BOOT</code>、<code>SOC_EARLY_RESET_HOOK</code>、<code>PM_S2RAM</code>，這些區塊不會被編譯，所以你只要看上面兩行。' +
     '原始碼註解列出需要重設 MSP 的三種情況：<code>PM_S2RAM</code>、<code>INIT_ARCH_HW_AT_BOOT</code>、<code>INIT_STACKS</code>。' +
     '另外 <code>z_arm_reset</code> 有別名 <code>__start</code>，因為有些 bootloader 會找這兩個符號直接跳進來。',
     { kind: 'deep' })
  .conclude('MSP 一定指向 z_main_stack 頂端，不論 CPU 是從向量表還是被別的程式跳進來。',
    { proof: '執行完 <code>msr msp, r0</code> 後 <code>p/x $msp</code> → <code>0x20001058</code>（與向量表第 0 格相同）' })

  // ── 3 ────────────────────────────────────────────────
  .section('開機期間擋住中斷', {
    goal: '架好擋中斷的門檻，讓一般中斷等核心準備好再進來。',
    problem: '此刻中斷處理需要的東西（堆疊、排程器、驅動）都還沒建好。如果這時進來一個中斷，系統會當掉。' +
     '所以要先「關門」，等核心準備好再開。' })
  .p('很多資料說用 <code>cpsid i</code>，但 <code>reset.S</code> 依架構分兩條路：')
  .code({
    file: RS,
    fn: 'SECTION_SUBSEC_FUNC(TEXT,_reset_section,z_arm_reset)',
    end: 'bl z_prep_c',
    from: '/* lock interrupts: will get unlocked when switch to main task */',
    to: '#endif', toNear: 187,
    focus: {
      prio:  { has: 'movs.n r0, #_EXC_IRQ_DEFAULT_PRIO', refs: ['t-v7'] },
      bp:    { has: 'msr BASEPRI, r0', refs: ['t-v7'] },
    },
    title: 'reset.S：鎖中斷',
  })
  .p(`${r('t-v6', 'ARMv6-M / ARMv8-M Baseline')} 沒有 BASEPRI 暫存器，只能用 <code>cpsid i</code> 把 <b>PRIMASK</b>（1 位元的總中斷遮罩暫存器，設成 1 就一刀切擋掉所有可設定優先級的中斷）設成 1。` +
     `${r('t-v7', 'ARMv7-M / ARMv8-M Mainline')} 走另一條路：把 <code>_EXC_IRQ_DEFAULT_PRIO</code> 寫進 <b>BASEPRI</b>，只擋優先級數值大於或等於門檻的例外，配合 <b>NVIC</b>（Nested Vectored Interrupt Controller，Cortex-M 內建的中斷控制器，管理每個外部 IRQ 的開關與優先級）分級控管。` +
     '<code>B1</code> 是 Cortex-M3，<code>.config</code> 裡是 <code>CONFIG_ARMV7_M_ARMV8_M_MAINLINE=y</code>，所以走 BASEPRI。')
  .p('IRQ 和大多數例外都有一個可以設定的優先級，<b>數值越小越優先</b>。BASEPRI 的意思是「寫入非零值時，優先級數值大於或等於這個值的例外全部擋住」（寫 0 代表關閉遮罩、全部放行）。B1 寫進去的值是 <b>0x20</b>（最小的非零門檻）。' +
     '可設定優先級的 fault 放在優先級 0，不受影響。',
     { cite: [[EXC, 'assign the highest interrupt priority level (level 0) to processor faults'],
              [EXC, '#define _EXC_IRQ_DEFAULT_PRIO Z_EXC_PRIO(_IRQ_PRIO_OFFSET)'],
              [EXC, '(_EXCEPTION_RESERVED_PRIO + _EXC_SVC_PRIO)'],
              [EXC, '#define Z_EXC_PRIO(pri) (((pri) << (8 - NUM_IRQ_PRIO_BITS)) & 0xff)'],
              ['zephyr/dts/arm/ti/lm3s6965.dtsi', 'arm,num-irq-priority-bits = <3>;']] })
  .p('這一步<b>只架好門檻</b>。此刻每個 IRQ 的優先級還是復位值 0，比 0x20 更優先，門檻擋不住它們；下一回把 IRQ 的優先級改成 0x20，門檻才有效。' +
     '在那之前沒有中斷進來，是因為 NVIC 裡還沒有任何 IRQ 被打開。',
     { cite: ['zephyr/arch/arm/core/cortex_m/irq_init.c', '* not 0, which they have it set to when coming out of reset. This ensures that'] })
  .fig({
    type: 'table', id: 'lock', title: '兩種鎖中斷的方式',
    cols: ['架構', '指令', '擋住什麼', 'B1'],
    rows: [
      { id: 't-v6', cells: ['ARMv6-M / v8-M Baseline', '<code>cpsid i</code>', 'PRIMASK=1：所有可設定優先級的例外', '不適用'], cls: 'dim' },
      { id: 't-v7', cells: ['ARMv7-M / v8-M Mainline', '<code>msr BASEPRI, 0x20</code>', '優先級數值 ≥ 0x20 的例外；優先級 0 的 fault 仍能進來', '<b>使用這條</b>'], cls: 'hot' },
    ],
    caption: 'exception.h 的註解說明：可設定優先級的 fault 放在最優先的 0，Zephyr 把一般 IRQ 排在它後面（第 2 回設定）。所以 BASEPRI=0x20 擋不到 fault。',
  })
  .aside('0x20 是怎麼來的？<code>_EXC_IRQ_DEFAULT_PRIO</code> = <code>Z_EXC_PRIO(_IRQ_PRIO_OFFSET)</code>。B1 的 <code>_IRQ_PRIO_OFFSET</code> = 1，' +
     'lm3s6965 的 NVIC 只有 3 個優先級位元，所以 <code>1 &lt;&lt; (8-3)</code> = 0x20。',
     { kind: 'deep' })
  .conclude('B1 是 ARMv7-M，用 BASEPRI=0x20 當鎖中斷的門檻（不是用 cpsid i）；優先級 0 的 fault 仍然可以進來。',
    { proof: '停在 <code>z_prep_c</code>：<code>info registers basepri</code> → <code>0x20</code>（復位時是 <code>0x0</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('把 MSP 空出來給中斷用', {
    goal: '開機的 C 程式改用 PSP 當堆疊，MSP 空出來。',
    problem: 'Cortex-M 有兩個堆疊指標：<b>MSP</b>（主堆疊指標）和 <b>PSP</b>（Process Stack Pointer，行程／執行緒堆疊指標，一般執行緒跑程式時用它）。例外發生時，硬體<b>一律切去用 MSP</b>。' +
     'Zephyr 之後要讓 MSP 專門指向中斷堆疊，但 C 程式現在正在用 MSP，沒辦法直接改它。' +
     '所以要先讓 C 程式改用 PSP，這由 <code>CONTROL</code> 暫存器的 SPSEL 位元決定。' })
  .p('<code>reset.S</code> 在跳進 C 之前這樣做：', { cite: [RS, '* We want to use the process stack pointer (PSP) instead of the MSP, since the'] })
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
     '<code>B1</code> 沒有 <b>MPU guard</b>（用記憶體保護單元在堆疊底部設一塊禁區來抓溢位），所以 <code>MPU_GUARD_ALIGN_AND_SIZE</code> 是 0。')
  .p(`第二，${st('ram2:切換後', '<code>msr PSP, r0</code>')} 把這個頂端寫進 PSP。`)
  .p('第三，讀出 <code>CONTROL</code>，OR 上 2（SPSEL 位元），再寫回去。從這一刻起，一般程式的 <code>sp</code> 就是 PSP。' +
     '<code>B1</code> 沒有 <b>PAC/BTI</b>（ARMv8.1-M 新架構才有的指標簽章與分支目標保護），那兩個遮罩都是 0。')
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
     '核心還沒有自己的堆疊時，這塊區域就當作系統堆疊；因為中斷在切到 main 執行緒之前都是關的，所以<b>一物兩用是安全的</b>。先看一眼這兩支指標在整個開機四步的交接路線，後面兩回就不會迷路：',
     { cite: [INIT, '* Note: This area is used as the system stack during kernel initialization,'] })
  .fig({
    type: 'table', id: 'plan', title: '預告：開機四步的 MSP / PSP 堆疊交接路線',
    cols: ['階段', 'MSP 指哪裡', 'PSP 指哪裡', '誰正在跑'],
    rows: [
      { cells: ['① 復位當下（本回 §1）', '<code>z_main_stack</code> 頂端（使用中）', '<code>0x0</code>（未用）', '<code>reset.S</code> 前半'] },
      { cells: ['② 切 PSP 後（本回結尾）', '<code>z_main_stack</code> 頂端（空出來）', '<code>z_interrupt_stacks</code> 頂端（借用中）', '<code>z_prep_c</code> → <code>z_cstart</code>'], cls: 'hot' },
      { cells: ['③ <code>arch_kernel_init</code>（第 2 回）', '<code>z_interrupt_stacks</code> 頂端（登記好）', '<code>z_interrupt_stacks</code>（繼續借用）', '<code>PRE_KERNEL</code> 初始化'] },
      { cells: ['④ 切進 main 執行緒（第 4 回）', '<code>z_interrupt_stacks</code> 頂端（中斷專用）', '<code>z_main_stack</code>（main 專用）', '<code>bg_thread_main</code> → <code>main()</code>'], cls: 'ok' },
    ],
    caption: '兩塊堆疊在開機期間做了一次交叉換手：本回完成第 ② 步，先用 PSP 借站到中斷堆疊，才能在下一回安全改寫 MSP。',
  })
  .aside('停在 <code>z_prep_c</code> 第一行：' +
     '<br><code>info registers sp msp psp control</code> → <code>sp 0x20000b58</code>、<code>msp 0x20001058</code>、<code>psp 0x20000b58</code>、<code>control 0x2</code>' +
     '<br><code>p/x &amp;z_interrupt_stacks</code> → <code>0x20000358</code>，加 2048 正好是 <code>0x20000b58</code>。',
     { kind: 'note', title: 'GDB 實測' })
  .aside('PSP 現在指著 <code>z_interrupt_stacks</code> 的頂端，MSP 指著 <code>z_main_stack</code> 的頂端。' +
     '到了 main 執行緒開始跑時，這兩個指標各自會指到哪裡？先猜猜看，下一回和第 4 回會揭曉。', { kind: 'think', title: '想一想' })
  .conclude('PSP 指到 z_interrupt_stacks 頂端，CONTROL.SPSEL=1，C 程式改用 PSP；MSP 空出來，之後可以改指向中斷堆疊。',
    { proof: 'PSP=<code>0x20000b58</code>（<code>z_interrupt_stacks</code> 頂端）、CONTROL=<code>0x2</code>、MSP 仍是 <code>0x20001058</code>' })

  .verify('<p>在 QEMU 用 GDB 停兩次，每次執行 <code>info registers pc msp psp control basepri</code>：① 復位後第一條指令，② <code>z_prep_c</code> 第一行。</p>' +
    '<p>用 ② 的值對照本回的完成狀態：</p>' +
    `<p>${r('r2-msp', '<code>msp 0x20001058</code>')}：MSP 仍在 <code>z_main_stack</code> 頂端。` +
    `${r('r2-bp', '<code>basepri 0x20</code>')}：擋中斷的門檻架好了。` +
    `${r('r2-psp r2-ctl', '<code>psp 0x20000b58</code> 加上 <code>control 0x2</code>')}：C 程式用 PSP，在 <code>z_interrupt_stacks</code> 頂端往下長。` +
    `${r('r2-pc', '<code>pc 0x1d30</code>')}：CPU 停在 <code>z_prep_c</code> 第一行。<b>CPU 已能安全執行 C。</b></p>` +
    '<p>從 ① 到 ②，變的正好是第 3、4 節改的三個暫存器（PSP、CONTROL、BASEPRI）；MSP 沒有動。</p>', {
    fig: {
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
          { id: 'r2-bp', name: 'basepri', val: '0x20', note: '擋中斷的門檻', cls: 'hot' } ] },
      ],
      caption: '標成重點色的三格，就是本回程式改掉的暫存器。',
    } })

  .next('現在 CPU 已經在 PSP 上跳進 <code>z_prep_c()</code>，但 C 語言需要的 <code>.bss</code> 全是垃圾、<code>.data</code> 還在 Flash 裡，' +
        'MSP 也還留在 <code>z_main_stack</code> 上。下一回看 <code>z_prep_c</code> 和 <code>arch_kernel_init</code> 怎麼把這些補齊，並把 MSP 交給中斷堆疊。')
  .emit();
