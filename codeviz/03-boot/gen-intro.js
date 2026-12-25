// intro：開機流程的角色與資料所在位置（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch3 開機入門：誰參與、資料在哪裡',
  gist: '開機就是一串程式依序改寫幾個 CPU 暫存器和幾塊記憶體，直到第一個執行緒可以接手。',
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: '開機的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('左上是 CPU 核心的四個暫存器：<code>MSP</code>、<code>PSP</code> 兩個堆疊指標，<code>CONTROL</code> 決定一般程式用哪一個，<code>BASEPRI</code> 決定擋住哪些中斷。開機程式用 <code>msr</code> 指令寫它們。', {
  short: '核心暫存器', simple: 'CPU 有兩個堆疊指標，一個開關決定用哪個，另一個門檻決定擋哪些中斷。',
  focus: ['core'], add: { MSP: '主堆疊指標：例外發生時一律用它', PSP: '行程堆疊指標：執行緒用它', BASEPRI: '優先級門檻：數值 ≥ 它的例外被擋住' },
});
st('左中是 SCB 和 NVIC：一組在固定位址的控制暫存器，用一般的記憶體讀寫存取（MMIO）。<code>VTOR</code> 指向向量表，NVIC IPR 存每個中斷的優先級。', {
  short: 'SCB/NVIC', simple: '另一組控制暫存器放在固定位址，像記憶體一樣讀寫，管的是例外表和中斷優先級。',
  focus: ['scb'], add: { VTOR: '向量表的位址', 'NVIC IPR': '每個 IRQ 一個位元組的優先級' },
});
st('右上是 Flash。<b>向量表</b>在位址 0，第 0 格是開機的堆疊位置，第 1 格是第一條指令的位置。<code>init_entry</code> 陣列是連結時排好的初始化清單。<code>.data</code> 的初始值也存在這裡。', {
  short: 'Flash', simple: '唯讀記憶體裡放著三樣開機要用的東西：向量表、初始化清單、全域變數的初始值。',
  focus: ['flash'], active: ['vtread'], add: { '向量表': 'Flash 0 起；硬體復位時讀前兩格', 'init_entry': '{init_fn, dev}，8 B；linker 按名字排序' },
});
st('右下是 SRAM。開機會用到三塊堆疊：<code>z_interrupt_stacks</code>、<code>z_idle_stacks</code>、<code>z_main_stack</code>。它們在開機過程中會換主人。', {
  short: 'SRAM', simple: '可寫記憶體裡有全域變數和三塊堆疊，開機過程中堆疊會換人使用。',
  focus: ['ram'], add: { '三塊堆疊': '中斷用、idle 用、main 執行緒用' },
});
st('中間一欄是開機程式，由上往下依序執行。一共 7 個方框，箭頭 <code>call</code> 表示呼叫。第 5 個方框合併了 <code>prepare_multithreading</code> 和 <code>switch_to_main_thread</code> 兩個函式。前 5 個在「還沒有執行緒」的世界裡跑，<code>bg_thread_main</code> 和 <code>main()</code> 在 main 執行緒裡跑。<code>z_sys_init_run_level</code> 在兩個世界裡都會被呼叫。', {
  short: '開機程式', simple: '中間這一列函式由上往下執行，後半段才在真正的執行緒裡跑。',
  focus: ['reset', 'prepc', 'cstart', 'runlvl', 'sched', 'bgmain', 'main'], active: ['rs-pc', 'pc-cs'],
});
st('左下是 <code>_kernel</code>：RAM 裡的核心狀態。<code>_current</code> 是目前執行緒，<code>ready_q</code> 是待執行名單。開機前半段 <code>_current</code> 是一個替身 <code>_thread_dummy</code>。', {
  short: '_kernel', simple: '核心用一個結構記住現在是誰在跑、接下來輪到誰。',
  focus: ['kern'], add: { '_current': '目前執行緒', 'ready queue': '可以執行的執行緒名單；idle 不在裡面' },
});
st('<code>z_sys_init_run_level</code> 讀 Flash 裡的 <code>init_entry</code> 陣列，一項一項呼叫右中的初始化函式或裝置。初始化分成 EARLY、PRE_KERNEL_1、PRE_KERNEL_2、POST_KERNEL、APPLICATION 五級。', {
  short: 'init 等級', simple: '驅動初始化分成幾個等級，每一級是清單裡的一段，依序呼叫。',
  focus: ['runlvl', 'flash.init', 'drv'], active: ['rl-init', 'rl-drv'], add: { 'init 等級': 'EARLY → PRE_KERNEL_1 → PRE_KERNEL_2 → POST_KERNEL → APPLICATION' },
});
st('先猜猜看：硬體復位之後，開機程式最早是在哪一塊堆疊上執行？', {
  short: '問題 1', simple: '最早的堆疊是哪一塊？',
  ask: '復位後第一條指令執行時，堆疊在哪一塊 SRAM？',
  answer: '在 <code>z_main_stack</code>。硬體從向量表第 0 格載入 MSP，而那一格的值是 <code>z_main_stack</code> 的頂端：看圖上 Cortex-M3 核心指向 Flash「向量表」的箭頭（復位讀前兩格），讀到的第 0 格放進 MSP。',
  focus: ['flash.vt', 'core.MSP', 'ram.mstk'], active: ['vtread'],
});
st('再猜：核心怎麼知道要呼叫哪些驅動的初始化函式？', {
  short: '問題 2', simple: '核心怎麼找到所有驅動？',
  ask: '核心有沒有一張在執行期加入項目的註冊表？',
  answer: '沒有。每個 <code>SYS_INIT</code> 或裝置定義在編譯時產生一個 <code>init_entry</code>，linker 把它們排成 Flash 裡的連續陣列；<code>z_sys_init_run_level</code> 只是讀這個陣列（圖上「讀 init_entry」箭頭）。',
  focus: ['flash.init', 'runlvl'], active: ['rl-init'],
});
st('最後：開機程式和 main 執行緒用的是同一塊堆疊嗎？', {
  short: '問題 3', simple: '開機程式和第一個執行緒用同一塊堆疊嗎？',
  ask: 'C 開機程式（z_prep_c、z_cstart）在哪一塊堆疊上跑？main 執行緒呢？',
  answer: '不同。開機程式切到 PSP 後借用 <code>z_interrupt_stacks</code>；main 執行緒用 <code>z_main_stack</code>。切換時 <code>PSP</code> 從前者換到後者，MSP 留給中斷。答案在總覽頁「切 PSP」和「切進 main」兩步。',
  focus: ['ram.isr', 'ram.mstk', 'core.PSP'],
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '切 PSP'), label: '去總覽看「切 PSP」' },
});

T.emit(path.join(__dirname, 'intro.html'));
