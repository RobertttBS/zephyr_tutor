// intro：當機處理的角色（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch15 當機處理入門：誰發現、誰記錄、誰決定',
  gist: '晶片發現錯誤，核心記下原因並把現場印出來，最後由處理函式決定要不要停住。',
  variant: 'B6：qemu_cortex_m3 / 本 repo 的 apps/debug，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '當機時的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}
st('左上角是出事的程式：<code>crasher</code> 執行緒。它要算平均值，但樣本數是 0。', {
  short: '出事的程式', simple: '一段普通的程式，做了一件做不到的事。', focus: ['app'], values: { app: 'count=0' }, add: { 執行緒: '可以暫停再繼續的一段程式' },
});
st('它下面是 CPU。它發現除以 0，自己停下手邊工作，跳去處理程式。這種跳轉叫<b>例外</b>。', {
  short: 'CPU 發現', simple: '最先發現錯誤的是晶片本身。', focus: ['cpu'], active: ['div'], values: { 'cpu.ipsr': '6', 'cpu.cfsr': '除以 0 位元' }, add: { 例外: 'CPU 被事件打斷，跳去固定的處理程式', CFSR: '記錄錯誤種類的暫存器' },
});
st('CPU 右邊是現場。跳轉前，硬體把幾個暫存器存進出事執行緒的<b>堆疊</b>。', {
  short: '現場', simple: '出事那一刻手上的數字，先存起來。', focus: ['esf'], active: ['push'], values: { 'esf.r0': '參數 1', 'esf.r1': '參數 2', 'esf.pc': '出事的位置' }, add: { 堆疊: '執行緒放暫時資料的記憶體', pc: '下一條或出事指令的位址' },
});
st('中間三個方框是三層處理。左邊懂這顆晶片，把訊號翻成原因代號；中間不分晶片，負責記錄；右邊決定系統怎麼辦。', {
  short: '三層處理', simple: '一層翻譯，一層記錄，一層做決定。', focus: ['fault', 'fatal', 'hdl'], active: ['c1', 'c3'], add: { 'fatal error': '核心無法照常繼續的錯誤', 處理函式: '可以由應用程式換掉的函式' },
});
st('再下一排是 <b>coredump</b>：停住前把挑選過的記憶體和暫存器，用文字印到序列埠。', {
  short: 'coredump', simple: '晶片停住後不能再問它，所以先把現場抄出來。', focus: ['cd', 'ram', 'uart'], active: ['mr', 'out'], values: { uart: '#CD:…' }, add: { coredump: '當機時的記憶體與暫存器副本', 序列埠: '開發板印文字的通道' },
});
st('右下角是你的電腦。它拿序列埠紀錄和 build 時產生的 ELF 檔，用 GDB 重看現場。', {
  short: '電腦', simple: '回到電腦上，像晶片還停在那裡一樣查變數。', focus: ['pc'], active: ['take'], add: { ELF: '含函式名稱和行號的程式檔', GDB: '除錯器' },
});
st('先猜猜看：除法錯誤是誰發現的？', {
  short: '問題 1', simple: '是你的程式自己檢查，還是別人發現？', focus: ['cpu', 'app'],
  ask: '程式沒有任何 if 檢查 count，為什麼還是被發現？',
  answer: '<b>CPU 發現的</b>。開機時打開了除以 0 的陷阱，除法指令本身就會觸發例外。',
});
st('再猜猜看：為什麼要先印現場，才停機？', {
  short: '問題 2', simple: '停住和記錄，哪一個要先做？', focus: ['cd', 'hdl'],
  ask: '如果先呼叫處理函式停機，再做 coredump，會怎樣？',
  answer: '<b>coredump 永遠不會執行</b>：預設處理函式不返回。所以順序是先 coredump，再交給處理函式。',
});
st('最後一題：只有現場的數字，電腦怎麼知道函式名稱？', {
  short: '問題 3', simple: '一堆數字，怎麼變回函式和變數？', focus: ['pc'],
  ask: 'coredump 裡沒有任何函式名稱，GDB 為什麼能顯示 average？',
  answer: '名稱來自同一次 build 的 <b>ELF 檔</b>。GDB 用現場的位址去 ELF 裡查。build 不同就會對錯。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '除以 0'), label: '去總覽：一次除以 0' },
});
T.emit(__dirname + '/intro.html');
