// intro：決定電源狀態的角色（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch12 電源狀態入門：睡前先看鬧鐘',
  gist: '沒事做的時候，先看多久後非起來不可，再挑一個睡得最深、又來得及起來的睡法。',
  variant: 'B15：qemu_cortex_m3 / 本 repo 的 apps/pm，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁。電源狀態和 pm_state_set 是教材自製的，不代表真實晶片。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。', '三個狀態在 QEMU 上都只是 WFI。真實晶片的深睡可能讓 SysTick 停止計時，要靠別的低功耗計時器。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '決定電源狀態的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}

st('左上是 <b>idle thread</b>，優先級最低的執行緒。所有別的執行緒都在等的時候，CPU 才跑它。', {
  short: 'idle thread', simple: '沒有別的工作時，有一個專門的人負責決定要不要休息。',
  focus: ['idle'], values: { idle: '沒事做' }, add: { 'idle thread': '沒有其他執行緒要跑時執行' },
});
st('它先問：最近的 timeout 還有幾個 <b>tick</b>（這裡 1 tick 是 10 ms）？答案記在 <code>_kernel.idle</code>。', {
  short: '看鬧鐘', simple: '睡前先看下一個鬧鐘還有多久。',
  focus: ['kern.n'], active: ['i-n'], values: { 'kern.n': '31' }, add: { tick: '核心計時的最小單位' },
});
st('右邊中間是一份<b>狀態清單</b>，寫在 devicetree 裡，由淺到深。左欄是門檻：至少要剩這麼多 tick 才划算。', {
  short: '幾種睡法', simple: '有好幾種睡法，睡得越深，需要的時間越長。',
  focus: ['tbl'], values: { 'tbl.nap': 'runtime-idle', 'tbl.doze': 'suspend-to-idle', 'tbl.deep': 'standby' }, add: { '門檻': '最短停留加醒來延遲' },
});
st('右上的 <b>policy</b> 拿 tick 數去比清單，挑出最深的合格者。', {
  short: '挑一個', simple: '挑一個睡得最深、又來得及起來的。',
  focus: ['pol'], active: ['pm-pol', 'pol-tbl'], values: { pol: '31 個 tick → doze' }, add: { policy: '挑狀態的規則，可以替換' },
});
st('下排中間的 <code>pm_state_set</code> 是 SoC 提供的函式，真正讓 CPU 睡。QEMU 沒有，這裡是教材自己寫的，只執行 <code>WFI</code>。', {
  short: '睡下去', simple: '怎麼睡是晶片的事；這裡的教材版本只是停住 CPU。',
  focus: ['soc'], active: ['pm-soc'], values: { soc: 'WFI' }, add: { WFI: '停住 CPU 直到有中斷' },
});
st('右下的 <b>SysTick</b> 是倒數計時器。時間到，它發出中斷叫醒 CPU。叫醒後，PM 收尾完，中斷服務程式才執行。', {
  short: '鬧鐘叫醒', simple: '鬧鐘響了先把人叫醒，收拾好之後才處理鬧鐘的事。',
  focus: ['tick'], active: ['tick-soc'], values: { tick: '倒數中' }, add: { ISR: '中斷服務程式' },
});
st('先猜猜看。', {
  short: '問題 1', simple: '時間剛好比最淺的門檻還少，會怎樣？',
  focus: ['tbl.nap'],
  ask: '只剩 2 個 tick，最淺的門檻是 3。PM 會進哪個狀態？',
  answer: '<b>都不進</b>。policy 回傳 NULL，idle 改用最普通的 <code>k_cpu_idle</code>。',
});
st('再猜猜看。', {
  short: '問題 2', simple: '時間很夠，但有人說別睡太深，聽誰的？',
  focus: ['tbl.deep'],
  ask: '剩 81 個 tick，但某個驅動鎖住了 deep。會選哪一個？',
  answer: '<b>doze</b>。清單照走，被鎖住的跳過，留下最後一個通過的。',
});
st('最後一題：裝置的開關也由 idle 決定嗎？', {
  short: '問題 3', simple: '房間裡某盞燈要不要關，是睡覺的人決定的嗎？',
  focus: ['idle'],
  ask: '一個感測器沒人用了。是 idle thread 把它關掉的嗎？',
  answer: '<b>在這個 build 不是</b>。Device Runtime PM 依裝置自己的使用計數開關（連載第 5、6 回），idle 選狀態時不看這個計數。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), 'idle 關中斷'), label: '去總覽：睡 300 ms 的一次決定' },
});
T.emit(__dirname + '/intro.html');
