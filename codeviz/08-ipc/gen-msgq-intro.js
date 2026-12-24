// intro：k_msgq 的角色（概念頁）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const { VARIANT } = require('./common');
const T = trace({
  kind: 'intro',
  title: 'Ch8 k_msgq 入門：固定格子、繞著圈放',
  gist: '一個固定格數的圈圈，兩根指標分別指著下一個要寫和要讀的位置。',
  variant: VARIANT,
  scale: '概念頁：內容只用來說明角色。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'msgq-overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '參與者', layout: require('./layout-msgq') }).panel({ id: 'glo', type: 'kv', title: '名詞表' });
const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {}, rings: { ring: o.ring || { cells: [null, null, null], ptrs: { R: 0, W: 0 } } } }, glo: { ...g } } });
}
st('中下方是緩衝區：3 格，每格放一則 4 B 的訊息。頭尾接成一圈。', { short: '緩衝區', simple: '一塊固定大小的地方，分成幾個一樣大的格子。', focus: ['ring'], add: { '環形緩衝區': '用到尾端就跳回開頭的陣列' } });
st('中上方的 <code>ipc_msgq</code> 是帳本：<code>read_ptr</code>、<code>write_ptr</code> 指著格子，<code>used_msgs</code> 記筆數。', { short: '帳本', simple: '一本小帳記著下一個讀哪、下一個寫哪、現在有幾筆。', focus: ['mq'], add: { read_ptr: '下一筆要讀的位置', write_ptr: '下一筆要寫的位置' } });
st('左邊是送的人。他把訊息<b>抄</b>進格子，抄完自己的變數就可以改了。', { short: '送的人', simple: '送的人抄一份進去，手上的原稿可以隨意改。', focus: ['send'], active: ['in'], values: { send: 'put 0x11' }, ring: { cells: [['0x11', 'need'], null, null], ptrs: { R: 0, W: 1 } } });
st('右邊是收的人。他從最舊的一格抄出來，讀指標往後。', { short: '收的人', simple: '收的人按照放進去的順序拿。', focus: ['recv'], active: ['out'], values: { recv: '0x11' }, ring: { cells: [['0x11', 'ff'], null, null], ptrs: { R: 1, W: 1 } } });
st('<code>wait_q</code> 是上一章的等待隊伍。滿了送的人排在這，空了收的人排在這；兩者不會同時在排。', { short: '隊伍', simple: '沒空位或沒東西時，人就在這裡睡覺。', focus: ['mq.wq'], values: { 'mq.wq': '空' } });
st('緩衝區是滿的，送的人又願意等。會發生什麼事？', { short: '問題一', simple: '想一想：放不下的時候，誰要等？', ask: '滿的時候 put 會覆蓋最舊的一筆嗎？', answer: '不會。送的人睡著，或在 K_NO_WAIT 時拿到錯誤碼。' });
st('收的人已經睡著在等。這時送來一則訊息。', { short: '問題二', simple: '想一想：有人在等時，訊息要不要先放進格子？', ask: '訊息會先寫進緩衝區嗎？', answer: '不會。直接抄到收的人提供的位置。', link: { href: stepOf(path.join(__dirname, 'msgq-overview.html'), '有空格'), label: '下一頁：總覽' } });
T.emit(__dirname + '/msgq-intro.html');
