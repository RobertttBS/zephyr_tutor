// intro：裝置模型的角色（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch13 入門：一張索引卡、一張函式表',
  gist: '每個硬體有一張索引卡，卡上寫著設定在哪、函式表在哪；呼叫端只看卡，不管硬體是哪一家。',
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁。',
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

st('<b>UART</b> 是序列埠硬體，把字元一個一個送出去。程式靠讀寫它的<b>暫存器</b>（特殊位址）操作它。右下的框是 UART0。', {
  short: '硬體', simple: '硬體是一組特殊位址，寫進去就是下命令。', focus: ['uart', 'line'], add: { UART: '序列埠硬體', 暫存器: '硬體提供的特殊位址' },
});
st('<code>struct device</code> 是這個硬體的索引卡。每個硬體一張，欄位固定。', {
  short: '索引卡', simple: '每個硬體有一張格式相同的卡片。', focus: ['dev'],
  values: { 'dev.name': 'uart@4000c000' }, add: { 'struct device': '一個硬體一張的索引卡' },
});
st('卡上的 <code>config</code> 指向開機後不會改的設定，例如暫存器起點位址。<code>data</code> 指向會改的資料。', {
  short: '設定和資料', simple: '不會變的設定和會變的資料分開放。', focus: ['cfg', 'dev.config', 'dev.data'],
  values: { 'cfg.uart': '0x4000c000' }, add: { config: '固定的設定（在 Flash）', data: '可改的資料（在 RAM）' },
});
st('卡上的 <code>api</code> 指向一張<b>函式表</b>：這一類硬體會做的事，各有一格。同一種硬體的三個 UART 共用一張。', {
  short: '函式表', simple: '一張表列出這類硬體會做的事，每格放一個函式。', focus: ['api'], active: ['c-api'],
  values: { 'api.out': '0x1d91' }, add: { api: '函式表' },
});
st('<b>driver</b> 是填那張表的程式。呼叫端拿到卡片，查表就跳進 driver；driver 再回頭讀卡上的設定。', {
  short: 'driver', simple: '呼叫端查卡上的表跳進去，裡面的程式再看卡上的設定。', focus: ['drv'], active: ['c-d', 'd-cfg'],
  add: { driver: '操作某種硬體的程式' },
});
st('先猜猜看：三個 UART 要寫三份 driver 嗎？', {
  short: '問題 1', simple: '三個一樣的硬體，程式要寫幾份？', focus: ['dev', 'cfg'],
  ask: '三個 UART 除了暫存器位址都一樣。driver 的函式要寫幾份？',
  answer: '<b>一份</b>。函式收到 <code>dev</code> 指標，位址從 <code>dev->config</code> 讀。三張卡片各指向自己的 config。',
});
st('再猜猜看：呼叫端要怎麼決定呼叫哪個函式？', {
  short: '問題 2', simple: '換了一種硬體，呼叫端的程式要改嗎？', focus: ['api'],
  ask: '板子改用另一家的 UART。印字的那段程式需要改嗎？',
  answer: '<b>不需要</b>。它只走 <code>dev->api->poll_out</code>。換硬體時，改的是 devicetree 和 driver，卡片指向新的函式表。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), 'main 呼叫 printf'), label: '去總覽：第一個字元怎麼走到 UART' },
});
T.emit(__dirname + '/intro.html');
