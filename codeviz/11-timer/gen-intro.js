// intro：計時器的角色（概念頁）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch11 計時器入門：一個鬧鐘怎麼服務很多人',
  gist: '硬體只有一個鬧鐘，核心把要等的人排成隊，只定最早那個。',
  variant: 'B12：qemu_cortex_m3 / 本 repo 的 apps/timeout，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });
const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}
st('「SysTick 硬體」方框是 CPU 裡的倒數計數器。把起點寫進 <code>LOAD</code>，數到 0 就發出中斷。它只記得一個數字。', {
  short: '硬體鬧鐘', simple: '硬體只有一個倒數鬧鐘。', focus: ['hw'], values: { 'hw.load': '倒數起點' }, add: { SysTick: '倒數計數器', 中斷: '硬體要 CPU 先去執行指定的函式' },
});
st('「main」方框是你的程式。它呼叫 <code>k_timer_start</code> 或 <code>k_msleep</code>，意思是「過一會兒做某件事」。', {
  short: '要等的人', simple: '程式想等一段時間。', focus: ['app'], active: ['start'], values: { app: '40 ms 後叫我' }, add: { tick: '核心的時間單位，B12 是 10 ms', timeout: '一筆「幾格後呼叫哪個函式」' },
});
st('核心把每一筆要等的事放進 <code>timeout_list</code>，依到期先後排。每一筆只記「比前一個晚幾格」。', {
  short: '排隊', simple: '排成一條隊伍，只記和前一個差多少。', focus: ['list'], active: ['ins'], values: { list: 'B=3 A=2 C=5' }, add: { dticks: '和前一個節點差幾個 tick' },
});
st('核心只把<b>排頭</b>的時間告訴硬體。新來的人沒排到第一個，硬體就不用改。', {
  short: '只定最早的', simple: '鬧鐘只定隊伍第一個人的時間。', focus: ['drv', 'hw'], active: ['set', 'ld'], values: { drv: '定 3 格', 'hw.load': '約 3 tick' }, add: { tickless: '沒事到期就不中斷' },
});
st('鬧鐘響了，驅動算出過了幾格，通報核心。核心只改排頭，把到期的人取下，呼叫它交代的函式。', {
  short: '到期', simple: '時間到了，扣掉排頭，執行到期的事。', focus: ['core', 'cb'], active: ['irq', 'ann', 'fn'], values: { core: '通報 3', cb: 'expiry_fn' }, add: { announce: '通報經過的 tick 數', ISR: '中斷服務函式' },
});
st('先猜猜看：隊伍裡每個人記的是「還要幾格」，還是「比前面多幾格」？', {
  short: '問題 1', simple: '過了一格，要改幾個人的數字？', focus: ['list'],
  ask: '如果每個節點存「還要幾格」，每過一格要改幾個？存差值呢？',
  answer: '存剩餘量要改<b>全部</b>；存差值只要改<b>排頭</b>。所以串列存的是差值。',
});
st('再猜猜看：沒有任何人在等的時候呢？', {
  short: '問題 2', simple: '沒人要等，鬧鐘還要一直響嗎？', focus: ['drv', 'hw'],
  ask: '沒有任何 timeout 時，SysTick 還需要每 10 ms 中斷一次嗎？',
  answer: '<b>不需要</b>。tickless 核心把倒數定得很遠，只為了維持時間紀錄。在 QEMU 上 B12 最多一次定 1 秒。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '啟動 A'), label: '去總覽：三個鬧鐘，一個硬體' },
});
T.emit(__dirname + '/intro.html');
