// overview：B1 從復位到 main() 的整條路徑，含各 init 等級的執行順序。所有步驟為 narr；數值來自 GDB 實測（見 notes）。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch3 開機總覽：從復位到 main()',
  gist: 'CPU 復位後先在借來的堆疊上準備好 C 環境，依連結時排好的清單初始化驅動，再造出第一個執行緒並把 CPU 交給它，最後呼叫使用者程式。',
  lanes: ['開機程式（還沒有執行緒）', 'main 執行緒'],
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的數值是在 QEMU 上用 GDB 讀到的真實值；只挑了每一步改變的那幾個。',
  notes: [
    '數值來源：arm-zephyr-eabi-gdb 連 west build -d build -t debugserver，在 z_arm_reset、z_prep_c、z_cstart、arch_switch_to_main_thread、z_thread_entry、main 停下讀取。',
    '不涵蓋：錯誤路徑（init 失敗只記錄、不中止）、SMP、USERSPACE、MPU、CONFIG_MULTITHREADING=n 的分支。',
    '文字詳解見連載第 1～5 回（左上角的連結）。',
  ],
});

T.fn('vt', { file: 'zephyr/arch/arm/core/cortex_m/vector_table.S', name: '_vector_table（vector_table.S）', start: 33, end: 45 })
 .fn('reset', { file: 'zephyr/arch/arm/core/cortex_m/reset.S', name: 'z_arm_reset（reset.S）', start: 83, end: 233 })
 .fn('prepc', { file: 'zephyr/arch/arm/core/cortex_m/prep_c.c', name: 'z_prep_c()', start: 198 })
 .fn('cstart', { file: 'zephyr/kernel/init.c', name: 'z_cstart()', start: 525 })
 .fn('akinit', { file: 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h', name: 'arch_kernel_init()', start: 41 })
 .fn('runlvl', { file: 'zephyr/kernel/init.c', name: 'z_sys_init_run_level()', start: 202 })
 .fn('prepmt', { file: 'zephyr/kernel/init.c', name: 'prepare_multithreading()', start: 428 })
 .fn('sw', { file: 'zephyr/arch/arm/core/cortex_m/thread.c', name: 'arch_switch_to_main_thread()', start: 578 })
 .fn('bg', { file: 'zephyr/kernel/init.c', name: 'bg_thread_main()', start: 261 });

T.anchors({
  'vt.msp': ['vt', 40, '.word z_main_stack + CONFIG_MAIN_STACK_SIZE'],
  'reset.bp': ['reset', 184, 'msr BASEPRI, r0'],
  'reset.psp': ['reset', 216, 'msr PSP, r0'],
  'prepc.vtor': ['prepc', 202, 'relocate_vector_table();'],
  'prepc.data': ['prepc', 207, 'arch_data_copy();'],
  'prepc.nvic': ['prepc', 212, 'z_arm_interrupt_init();'],
  'cstart.early': ['cstart', 531, 'z_sys_init_run_level(INIT_LEVEL_EARLY);'],
  'akinit.msp': ['akinit', 43, 'z_arm_interrupt_stack_setup();'],
  'akinit.exc': ['akinit', 44, 'z_arm_exc_setup();'],
  'cstart.dummy': ['cstart', 539, 'z_dummy_thread_init(&_thread_dummy);'],
  'cstart.pk1': ['cstart', 555, 'z_sys_init_run_level(INIT_LEVEL_PRE_KERNEL_1);'],
  'runlvl.loop': ['runlvl', 218, 'for (entry = levels[level]; entry < levels[level+1]; entry++) {'],
  'cstart.pk2': ['cstart', 557, 'z_sys_init_run_level(INIT_LEVEL_PRE_KERNEL_2);'],
  'prepmt.main': ['prepmt', 451, 'z_ready_thread(&z_main_thread);'],
  'prepmt.idle': ['prepmt', 453, 'z_init_cpu(0);'],
  'sw.psp': ['sw', 637, 'msr   PSP, %1'],
  'bg.post': ['bg', 289, 'z_sys_init_run_level(INIT_LEVEL_POST_KERNEL);'],
  'bg.app': ['bg', 304, 'z_sys_init_run_level(INIT_LEVEL_APPLICATION);'],
  'bg.main': ['bg', 337, '(void)main();'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪個暫存器、哪塊記憶體', layout: LAYOUT,
  legend: '方框上的值是 GDB 在 B1 上讀到的值。左欄核心暫存器用 msr 寫（畫成 cfg-w），SCB/NVIC 是 MMIO。' });

// 方框值：在每個階段邊界更新
const v = {
  'core.MSP': '—', 'core.PSP': '—', 'core.CONTROL': '—', 'core.BASEPRI': '—',
  'scb.VTOR': '—', 'scb.IPR': '—', 'scb.SHPR3': '—', 'scb.SHCSR': '—',
  'kern.cur': '—', 'kern.cache': '—', 'kern.bm': '—',
  'ram.data': '—', 'ram.isr': '—', 'ram.mstk': '—', 'ram.heap': '—',
  reset: '', prepc: '', cstart: '', runlvl: '', sched: '', bgmain: '', main: '', drv: '',
};
const set = (o) => Object.assign(v, o);
function st(anchor, text, o) {
  const values = {};
  for (const [k, x] of Object.entries(v)) if (x !== '') values[k] = (o.hw || []).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, {
    lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values, label: o.label || {} } },
  });
}

// ── ① 復位 ──────────────────────────────────────────
T.phase('① 復位：借堆疊、架中斷門檻');
set({ 'core.MSP': '0x20001058', 'core.PSP': '0x0', 'core.CONTROL': '0x0', 'core.BASEPRI': '0x0', 'scb.VTOR': '0x0',
      'ram.mstk': 'MSP 頂端', reset: '執行中' });
st('vt.msp', 'CPU 復位時從 Flash 位址 0 的向量表讀兩個字：第 0 格放進 <code>MSP</code>，第 1 格是 <code>z_arm_reset</code> 的位址。第 0 格的值是 <code>z_main_stack</code> 的頂端。', {
  short: '讀向量表', simple: '硬體一上電，先從固定位置讀出第一個堆疊位置和第一條指令的位置。',
  active: ['vtread'], focus: ['flash.vt', 'core.MSP'], hw: ['core.MSP'],
  deep: 'GDB：<code>x/2wx 0</code> → <code>0x20001058 0x000006cd</code>；<code>&amp;z_main_stack</code> = 0x20000c58，加 <code>CONFIG_MAIN_STACK_SIZE</code>=1024。',
});
set({ 'core.BASEPRI': '0x20' });
st('reset.bp', '<code>B1</code> 是 ARMv7-M，所以用 <code>BASEPRI</code> 而不是 <code>cpsid i</code> 來擋中斷。寫入的值是 <code>_EXC_IRQ_DEFAULT_PRIO</code>。這一步只架好門檻；IRQ 的優先級要到「NVIC 優先級」那一步才改到擋得住的數值。', {
  short: '架中斷門檻', simple: '先架好擋中斷的門檻，因為核心還沒準備好處理它們。',
  active: ['rs-core'], focus: ['core.BASEPRI'], hw: ['core.BASEPRI'],
  deep: '<code>Z_EXC_PRIO(1)</code> = <code>1 &lt;&lt; (8 − 3)</code> = 0x20（lm3s6965 的 NVIC 有 3 個優先級位元）。優先級 0 的 fault 不受影響。',
  cite: [['zephyr/include/zephyr/arch/arm/cortex_m/exception.h', '#define Z_EXC_PRIO(pri) (((pri) << (8 - NUM_IRQ_PRIO_BITS)) & 0xff)'],
         ['zephyr/dts/arm/ti/lm3s6965.dtsi', 'arm,num-irq-priority-bits = <3>;']],
});
set({ 'core.PSP': '0x20000b58', 'core.CONTROL': '0x2', 'ram.isr': 'PSP 借用', reset: '' , prepc: '執行中' });
st('reset.psp', '把 <code>PSP</code> 指到 <code>z_interrupt_stacks</code> 頂端，設定 <code>CONTROL.SPSEL</code>，之後的程式改用 PSP，然後 <code>bl z_prep_c</code>。', {
  short: '切 PSP', simple: '開機程式改用另一個堆疊指標，讓原本那個空出來，之後專門給中斷用。',
  active: ['rs-core', 'rs-pc'], focus: ['core.PSP', 'core.CONTROL', 'ram.isr'], hw: ['core.PSP', 'core.CONTROL', 'ram.isr'],
  deep: 'C 程式借用中斷堆疊是安全的，因為中斷在切到 main 執行緒之前都是關的（init.c 的註解）。GDB 在 <code>z_prep_c</code>：<code>psp 0x20000b58</code>、<code>control 0x2</code>。',
  cite: ['zephyr/kernel/init.c', '* Note: This area is used as the system stack during kernel initialization,'],
});

// ── ② C 環境 ─────────────────────────────────────────
T.phase('② C 環境');
st('prepc.vtor', '<code>relocate_vector_table</code> 把 <code>_vector_start</code> 寫進 <code>SCB-&gt;VTOR</code>。<code>B1</code> 的向量表本來就在 0，所以前後都是 0。', {
  short: 'VTOR', simple: '告訴 CPU 之後發生例外時去哪裡找處理函式。',
  active: ['pc-scb'], focus: ['scb.VTOR'], hw: ['scb.VTOR'],
});
set({ 'ram.data': '.data 已搬' });
st('prepc.data', '<code>arch_bss_zero</code> 把 <code>.bss</code> 填 0，<code>arch_data_copy</code> 把 <code>.data</code> 的初始值從 Flash 0x2888 複製到 RAM 0x20000000。', {
  short: '.bss/.data', simple: '把全域變數的初始值準備好：沒給值的清成零，有給值的從唯讀記憶體搬過來。',
  active: ['pc-copy'], focus: ['ram.data', 'flash.dinit'], hw: ['ram.data'],
  deep: '<code>.data</code> 64 B（0x20000000–0x20000040），<code>.bss</code> 788 B（到 0x20000354）。QEMU 的 RAM 開機是 0，所以清零前後讀不出差別；<code>.data</code> 複製前是 0，複製後才是正確值。',
});
set({ 'scb.IPR': '43 × 0x20', prepc: '', cstart: '執行中' });
st('prepc.nvic', '<code>z_arm_interrupt_init</code> 把 43 個 IRQ 的優先級從復位值 0 改成 1（暫存器值 0x20），然後呼叫 <code>z_cstart</code>。', {
  short: 'NVIC 優先級', simple: '把每個中斷的優先級數值從 0 改大一級（數值越大越不優先），剛才架的門檻才擋得住它們。',
  active: ['pc-scb', 'pc-cs'], focus: ['scb.IPR'], hw: ['scb.IPR'],
  ask: '如果少了這一步，第 ① 階段設的 BASEPRI=0x20 還擋得住 IRQ 嗎？',
  answer: '擋不住。BASEPRI 只擋優先級數值 ≥ 0x20 的例外；IRQ 復位後優先級是 0，比 0x20 優先。圖上 NVIC IPR 變成 0x20 之後才等於 BASEPRI。',
  cite: ['zephyr/arch/arm/core/cortex_m/irq_init.c', '* not 0, which they have it set to when coming out of reset. This ensures that'],
});

// ── ③ z_cstart ───────────────────────────────────────
T.phase('③ z_cstart：init 等級');
set({ runlvl: 'EARLY：0 項' });
st('cstart.early', '<code>z_cstart</code> 先跑 EARLY 等級。<code>B1</code> 在這一級沒有任何項目：<code>__init_EARLY_start</code> 和 <code>__init_PRE_KERNEL_1_start</code> 都是 0x20ac。', {
  short: 'EARLY', simple: '最早的一批初始化，在這個範例裡一個都沒有。',
  active: ['cs-rl'], focus: ['runlvl'],
});
set({ 'core.MSP': '0x20000b58', 'ram.mstk': '閒置', 'ram.isr': 'PSP + MSP' });
st('akinit.msp', '<code>arch_kernel_init</code> 第一行 <code>z_arm_interrupt_stack_setup</code> 把 <code>MSP</code> 設成 <code>z_interrupt_stacks</code> 頂端。之後任何例外都會用這塊堆疊。', {
  short: 'MSP 交給中斷', simple: '把留給中斷用的堆疊指標正式指向中斷專用的那塊記憶體。',
  active: ['cs-core'], focus: ['core.MSP', 'ram.isr'], hw: ['core.MSP', 'ram.isr'],
  deep: 'GDB：<code>z_cstart</code> 開頭 <code>msp 0x20001058</code>、<code>psp 0x20000b50</code>；<code>arch_kernel_init</code> 之後 <code>msp 0x20000b58</code>、<code>psp 0x20000b30</code>。',
});
set({ 'scb.SHPR3': 'PendSV 0xe0', 'scb.SHCSR': '0x00070000' });
st('akinit.exc', '<code>z_arm_exc_setup</code> 把 PendSV 設成最低優先級、SVC 與三種 fault 設成 0（最優先），並在 <code>SHCSR</code> 打開 MemManage、BusFault、UsageFault。', {
  short: '例外設定', simple: '安排各種例外的先後順序，並打開幾種錯誤偵測。',
  active: ['cs-scb'], focus: ['scb.SHPR3', 'scb.SHCSR'], hw: ['scb.SHPR3', 'scb.SHCSR'],
  deep: 'SHPR3 在切到 main 前讀到 0x20e00000：PendSV 位元組 0xe0（0xff 左移 5 位，只留低 8 位），SysTick 位元組 0x20 是後來 PRE_KERNEL_2 的計時器驅動設的。',
});
set({ 'kern.cur': '_thread_dummy' });
st('cstart.dummy', '<code>z_dummy_thread_init</code> 把 <code>_thread_dummy</code> 設成 <code>_current</code>。它的狀態是 <code>_THREAD_DUMMY</code>，永遠不會被排程。', {
  short: 'dummy', simple: '還沒有真正的執行緒，先放一個替身當「目前執行緒」。',
  active: ['cs-kern'], focus: ['kern.cur'], hw: ['kern.cur'],
});
set({ runlvl: 'PRE_KERNEL_1：5 項', drv: 'UART×3、時脈、console' });
st('cstart.pk1', 'PRE_KERNEL_1 在 <code>B1</code> 有 5 個 <code>init_entry</code>：3 個 UART（序列埠）裝置（P_50，SUB 是建置時替每個裝置排好的序號）、SoC 的 UART 時脈（P_50_SUB_0）、console（P_60）。', {
  short: 'PRE_KERNEL_1', simple: '第一批驅動初始化：只依賴硬體本身、不需要核心服務的那些。',
  active: ['cs-rl', 'rl-init'], focus: ['flash.init', 'runlvl'],
  ask: '三個 UART 裝置和 SoC 的時脈函式優先級都是 50，誰先跑？',
  answer: '裝置先跑。順序在連結時按 section 名字排：<code>SUB_00018_</code> 和 <code>SUB_0_</code> 的第 6 個字元是 <code>0</code>（0x30）對 <code>_</code>（0x5F），所以裝置項目排在前面。',
  link: { href: '../../codestory/03-boot/03-sys-init-levels.html', label: '看連載第 3 回：依序執行每一級的項目' },
});
st('runlvl.loop', '<code>z_sys_init_run_level</code> 在 <code>levels[level]</code> 和 <code>levels[level+1]</code> 兩個邊界之間走一個 for 迴圈：<code>dev</code> 不是 NULL 就呼叫 <code>do_device_init</code>，否則呼叫 <code>init_fn</code>。', {
  short: '走訪陣列', simple: '核心沒有註冊表，只是從這一級的起點走到下一級的起點，一項一項呼叫。',
  active: ['rl-init', 'rl-drv'], focus: ['flash.init', 'drv'],
  deep: '<code>levels[]</code> 存的是 linker 放的 <code>__init_*_start</code> 符號。回傳值只給 tracing，不會中止開機。',
  cite: ['zephyr/include/zephyr/init.h', '* @note The return value of the initialization function is ignored.', 148],
});
set({ runlvl: 'PRE_KERNEL_2：1 項', drv: 'SysTick', 'scb.SHPR3': '0x20e00000' });
st('cstart.pk2', 'PRE_KERNEL_2 在 <code>B1</code> 只有 <code>sys_clock_driver_init</code>（SysTick 計時器）。', {
  short: 'PRE_KERNEL_2', simple: '第二批驅動初始化：依賴第一批的那些，這裡只有系統計時器。',
  active: ['cs-rl', 'rl-drv'], focus: ['drv', 'scb.SHPR3'], hw: ['scb.SHPR3'],
});

// ── ④ 第一個執行緒 ────────────────────────────────────
T.phase('④ 建立執行緒並切換');
set({ 'kern.cache': 'z_main_thread', 'kern.bm': '0x10000', 'ram.mstk': '已填 frame', cstart: '', sched: '建 main', runlvl: '', drv: '' });
st('prepmt.main', '<code>prepare_multithreading</code> 用 <code>z_main_stack</code> 建立 <code>z_main_thread</code>（入口 <code>bg_thread_main</code>、優先級 0），清掉 SLEEPING 後放進 ready queue。', {
  short: '建 main', simple: '造出第一個真正的執行緒，借用開機最早用過的那塊堆疊，並排進待執行名單。',
  active: ['cs-sch', 'sch-kern'], focus: ['kern.cache', 'kern.bm', 'ram.mstk'], hw: ['kern.cache', 'kern.bm', 'ram.mstk'],
  deep: 'MULTIQ 的位元 = 優先級 − K_HIGHEST_THREAD_PRIO（−16），所以優先級 0 是第 16 位元：0x10000。初始 stack_ptr = 0x20001048（頂端保留 16 B 給 TLS）。',
  cite: ['zephyr/kernel/include/priority_q.h', 'ret.offset_prio = old_prio - K_HIGHEST_THREAD_PRIO;'],
});
set({ sched: '建 idle' });
st('prepmt.idle', '<code>z_init_cpu(0)</code> 建立 idle 執行緒，但沒有呼叫 <code>z_ready_thread</code>：idle 不進 ready queue，只記在 <code>cpus[0].idle_thread</code>。', {
  short: '建 idle', simple: '再造一個閒置執行緒，但不放進名單；名單空了才會輪到它。',
  active: ['sch-kern'], focus: ['kern.bm'],
  ask: 'idle 建立之後，runq bitmask 會多一個位元嗎？',
  answer: '不會。圖上 bitmask 還是 0x10000，只有 main 的位元。idle 沒有經過 <code>z_ready_thread</code>，排程器在 queue 空時才由 <code>next_up</code> 回傳它。',
  cite: ['zephyr/kernel/sched.c', 'return (thread != NULL) ? thread : _current_cpu->idle_thread;'],
});
set({ 'core.PSP': '0x20001048', 'core.BASEPRI': '0x0', 'kern.cur': 'z_main_thread', 'ram.isr': 'MSP 專用', 'ram.mstk': 'main 使用', sched: '', bgmain: '執行中' });
st('sw.psp', '<code>arch_switch_to_main_thread</code> 把 <code>_current</code> 換成 main，<code>PSP</code> 直接設成 main 的 stack_ptr，呼叫 <code>arch_irq_unlock_outlined</code> 把 <code>BASEPRI</code> 歸 0，再 <code>bx</code> 進 <code>z_thread_entry(bg_thread_main)</code>。', {
  short: '切進 main', simple: '把堆疊換成新執行緒的、打開中斷，然後直接跳進去，開機程式從此消失。',
  active: ['sch-core', 'sch-bg'], focus: ['core.PSP', 'core.BASEPRI', 'kern.cur'], hw: ['core.PSP', 'core.BASEPRI', 'kern.cur', 'ram.isr', 'ram.mstk'],
  deep: '這次切換不經過 PendSV。<code>arch_new_thread</code> 在 0x20001028 做好的初始 frame 沒被用到。GDB 在 <code>z_thread_entry</code>：<code>psp 0x20001048</code>、<code>msp 0x20000b58</code>、<code>basepri 0x0</code>。',
  link: { href: '../../codestory/03-boot/04-switch-to-main.html', label: '看連載第 4 回：真正切進 main 執行緒' },
});

// ── ⑤ main 執行緒 ────────────────────────────────────
T.phase('⑤ main 執行緒');
set({ runlvl: 'POST_KERNEL：1 項', drv: 'malloc_prepare', 'ram.heap': '約 60 KB' });
st('bg.post', '<code>bg_thread_main</code> 先設 <code>z_sys_post_kernel</code>，再跑 POST_KERNEL。<code>B1</code> 只有 <code>malloc_prepare</code>：把 <code>_end</code> 到 SRAM 結尾約 60 KB 初始化成 malloc heap。', {
  lane: 1, short: 'POST_KERNEL', simple: '有了執行緒之後，才跑需要核心服務的那批初始化。',
  active: ['bg-rl', 'rl-drv'], focus: ['ram.heap', 'drv'], hw: ['ram.heap'],
  cite: ['zephyr/doc/kernel/drivers/index.rst', 'Init functions at this level run in context of the kernel main task.'],
});
set({ runlvl: 'APPLICATION：1 項', drv: 'boot_banner' });
st('bg.app', 'APPLICATION 等級只有 <code>boot_banner</code>，它印出 <code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code>。<code>B1</code> 沒有靜態執行緒。', {
  lane: 1, short: 'APPLICATION', simple: '最後一批初始化：印出開機訊息。',
  active: ['bg-rl', 'rl-drv'], focus: ['drv'],
});
set({ runlvl: '', drv: '', main: 'Hello World!' });
st('bg.main', '呼叫使用者的 <code>main()</code>，印出 <code>Hello World! qemu_cortex_m3/ti_lm3s6965</code>。<code>main</code> 返回後，main 執行緒拿掉 <code>K_ESSENTIAL</code> 並結束，CPU 交給 idle。', {
  lane: 1, short: 'main()', simple: '終於執行使用者的程式；它結束後，CPU 交給閒置執行緒。',
  active: ['bg-main'], focus: ['main'],
  deep: 'GDB：在 <code>idle()</code> 第一行，<code>z_main_thread.base.thread_state</code> = 0x8（DEAD），<code>_current</code> = 0x20000050（idle）。PendSV 第一次觸發就是這次切換。',
});

T.emit(path.join(__dirname, 'overview.html'));
