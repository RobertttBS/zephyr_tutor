// intro：換人時的角色與資料所在位置（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch4 換人入門：誰參與、狀態存在哪裡',
  gist: '換人就是把舊執行緒的暫存器搬到它自己的結構和堆疊，再把新執行緒的搬回處理器。',
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁與細看頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: '換人的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('左下是 CPU 暫存器。依 ARM 的呼叫慣例分兩組：r0–r3、r12、lr 是函式可以隨便改的（caller-saved）；r4–r11 是函式要用就得先存起來的（callee-saved）。pc 是下一條指令的位置。', {
  short: 'CPU 暫存器', simple: '處理器手上有一組暫存器，執行緒做到一半的計算都在裡面。',
  focus: ['core'], add: { 'caller-saved': 'r0–r3、r12、lr：被呼叫的函式可以改', 'callee-saved': 'r4–r11：被呼叫的函式要用必須先存' },
});
st('同一組裡還有兩個特殊暫存器。<code>PSP</code> 是執行緒用的堆疊指標；<code>BASEPRI</code> 是中斷門檻，優先級數值不小於它的中斷會被擋住。', {
  short: 'PSP / BASEPRI', simple: '另外兩個暫存器記著執行緒的堆疊在哪裡、現在擋住哪些中斷。',
  focus: ['core.PSP', 'core.BASEPRI'], add: { PSP: '執行緒的堆疊指標', BASEPRI: '中斷門檻；0 = 不擋' },
});
st('左中是 SCB 的 <code>ICSR</code>：寫它的 PENDSVSET 位元，就替 <b>PendSV</b> 這個例外掛號。PendSV 的優先級最低，所以它會等到沒有別的事才進來。', {
  short: 'PendSV', simple: '有一個專門用來換人的例外，寫一個位元就能替它掛號。',
  focus: ['scb.ICSR'], add: { PendSV: '可以由軟體掛號的例外；Zephyr 在 B1 用它換人', ICSR: 'SCB 裡的中斷控制暫存器' },
});
st('左上是核心的全域變數。<code>current</code> 是現在在跑的執行緒，<code>ready_q.cache</code> 是下一個該跑的；兩者不同就要換人。<code>z_arm_tls_ptr</code> 指向目前執行緒的 TLS。', {
  short: '核心變數', simple: '核心用兩格記住「現在是誰在跑」和「下一個輪到誰」。',
  focus: ['kern'], add: { current: '現在在跑的執行緒', 'ready_q.cache': '下一個該跑的執行緒（C 程式先選好）', z_arm_tls_ptr: '目前執行緒的 TLS 位址' },
});
st('右邊是兩個執行緒的 <code>struct k_thread</code>。<code>callee_saved</code> 放 r4–r11 和 <code>psp</code>，<code>arch</code> 放 <code>basepri</code> 和換人的回傳值，<code>thread_state</code> 是狀態位元。', {
  short: 'k_thread', simple: '每個執行緒都有一個結構，裡面留好了存暫存器的位置。',
  focus: ['mth', 'ith'], add: { callee_saved: 'r4–r11 和 PSP，共 36 B', 'arch.basepri': '被換下前的中斷門檻' },
});
st('最右邊是兩個執行緒各自的堆疊。執行緒被打斷時，硬體會把 r0–r3、r12、lr、pc、xPSR 共 32 B 的 <b>frame</b> 推進它自己的堆疊；離開例外時再彈出來。', {
  short: '堆疊', simple: '另一半暫存器由硬體自動推進執行緒自己的堆疊，離開時再彈出來。',
  focus: ['mstk', 'istk'], active: ['hw-push', 'hw-pop'], add: { frame: '硬體在例外進入時推的 8 個字' },
});
st('中間一欄是程式。<code>z_thread_halt</code> 和 <code>arch_swap</code> 是一般的 C 程式，在 main 執行緒裡跑；<code>z_arm_pendsv</code> 是 PendSV 的處理程式，用組語寫；<code>z_thread_entry</code> 是每個執行緒共用的入口。', {
  short: '程式', simple: '換人分兩段：一般程式先決定換給誰，再由例外處理程式真正搬暫存器。',
  focus: ['halt', 'swap', 'pendsv', 'entry'], active: ['h-swap'],
});
st('先猜猜看：一個被換下的執行緒，它的 r0–r3 存在哪裡？', {
  short: '問題 1', simple: '被換下的執行緒，最常用的那幾個暫存器在哪裡？',
  focus: ['mstk.frame'],
  ask: '一個被換下的執行緒，它的 r0–r3 存在哪裡？',
  answer: '在它<b>自己的堆疊</b>上的 frame 裡，是硬體在進入 PendSV 時推的；<code>k_thread</code> 只存 r4–r11 和指向那塊 frame 的 <code>psp</code>。',
});
st('再猜一個：PendSV 被呼叫時沒有任何參數，它怎麼知道要換給誰？', {
  short: '問題 2', simple: '換人的例外沒有參數，它怎麼知道要換給誰？',
  focus: ['kern.cache'],
  ask: 'PendSV 沒有參數，它怎麼知道要換給誰？',
  answer: '讀 <code>_kernel.ready_q.cache</code>。C 程式在請求 PendSV 之前就已經把下一個執行緒寫在那一格；PendSV 只讀它，不碰 ready queue。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), 'main 結束'), label: '去總覽：看 B1 的那一次換人' },
});

T.emit(path.join(__dirname, 'intro.html'));
