// intro：配置器的角色（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch9 記憶體配置入門：切蛋糕、記帳、合併',
  gist: '一塊固定的記憶體切成大小不一的段落借出去，每段自己記著多大，還回來就和鄰居併在一起。',
  variant: 'B13：qemu_cortex_m3 / 本 repo 的 apps/heap，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁與細看頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '配置器的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}

st('右邊是 <code>heap_mem</code>，一個普通的 256 B 陣列。它是唯一的記憶體來源，切成 8 B 一個的<b>單位</b>。', {
  short: '一塊記憶體', simple: '只有這一塊地，大家從這裡借。',
  focus: ['mem'], values: { mem: '31 單位可管理' }, add: { heap: '可以借還的一塊記憶體', 單位: '8 B' },
});
st('左邊是使用者程式。它用 <code>sys_heap_alloc</code> 借、用 <code>sys_heap_free</code> 還，只拿到一個指標。', {
  short: '借與還', simple: '借的時候說要多大，還的時候只要交回位置。',
  focus: ['app'], active: ['u-al', 'u-fr'], add: { alloc: '配置：借一段連續的位元組', free: '釋放：歸還' },
});
st('一段連續的單位叫 <b>chunk</b>。每個 chunk 開頭有表頭，記著自己的大小、是否使用中，以及左邊鄰居的大小。', {
  short: '表頭', simple: '每一段的開頭貼著一張標籤，寫著自己多大、有沒有人用。',
  focus: ['hdr', 'mem'], values: { 'hdr.who': 'chunk 6', 'hdr.left': '6', 'hdr.size': '25×2+0', 'hdr.prev': '6', 'hdr.next': '6' }, add: { chunk: '一段連續的單位，用起點編號命名' },
});
st('中間上方是管理資料 <code>struct z_heap</code>，它自己就放在陣列的最前面。空的 chunk 依大小掛在不同的 <b>bucket</b> 串列上。', {
  short: '依大小分組', simple: '空位按大小分堆，找的時候只翻可能放得下的那堆。',
  focus: ['zh'], values: { 'zh.b4': 'chunk 6' }, add: { bucket: '大小在 2 的次方範圍內的空 chunk 串列' },
});
st('<code>avail_buckets</code> 是一個整數，第 i 位是 1 代表第 i 組有空的 chunk。看一個數字就知道哪些組有貨。', {
  short: '一個數字記有沒有', simple: '用一排開關記住哪一堆有東西。',
  focus: ['zh.av'], values: { 'zh.av': '0x10', 'zh.b4': 'chunk 6' }, add: { bitmask: '把整數的每個位元當開關' },
});
st('借的時候：找到夠大的 chunk，把多的部分切下來留著。', {
  short: '切開', simple: '拿到太大的，切掉多的放回去。',
  focus: ['alloc'], active: ['a-r', 'a-h'], add: { split: '切開' },
});
st('還的時候：看左右鄰居，空的就併成一塊。', {
  short: '合併', simple: '旁邊也空著，就拼成一大塊。',
  focus: ['free'], active: ['f-h', 'f-w'], add: { merge: '合併' },
});
st('先猜猜看：切開和合併需要搬資料嗎？', {
  short: '問題 1', simple: '切蛋糕要不要移動蛋糕？',
  focus: ['mem'],
  ask: '把一個 25 單位的 chunk 切成 6 和 19，需要複製任何使用者資料嗎？',
  answer: '<b>不需要</b>：只改表頭裡的大小欄位。位置完全不動，這也是配置器能辦到的事，因為它改不到使用者手上的指標。',
});
st('再猜猜看：空著的總量夠，就一定借得到嗎？', {
  short: '問題 2', simple: '零錢總和夠，能不能當一張大鈔？',
  focus: ['mem'],
  ask: '有兩個 44 B 的空位和一個 4 B 的空位，總共 92 B。借 60 B 會成功嗎？',
  answer: '<b>不會</b>：借出的一段必須連續，最大的空位只有 44 B。這叫記憶體碎片。',
});
st('最後一題：歸還一段時，它怎麼知道自己多大？', {
  short: '問題 3', simple: '還的時候沒說大小，系統怎麼知道？',
  focus: ['hdr'],
  ask: 'sys_heap_free 只收一個指標，沒有大小。大小從哪裡來？',
  answer: '<b>從表頭</b>：指標往前 4 B 就是表頭，裡面寫著自己和左鄰居的大小。',
  link: { href: 'overview.html', label: '去總覽：一次借還走過哪些程式' },
});
T.emit(__dirname + '/intro.html');
