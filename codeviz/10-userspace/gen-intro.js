// intro：系統呼叫裡的角色（概念頁，無原始碼錨點）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch10 系統呼叫入門：敲門、查證、代做',
  gist: '權限低的程式不能自己動核心的東西，只能敲門請核心代做，核心查過證件才做。',
  variant: 'B14：mps2/an385 / 本 repo 的 apps/userspace，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁與細看頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '系統呼叫的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}

st('左上是 alice，一個 <b>user thread</b>。她用非特權模式執行：<code>CONTROL</code> 暫存器的 bit 0 是 1。', {
  short: 'user thread', simple: '有一個程式的權限比較低，很多事不能自己做。',
  focus: ['user', 'cpu.ctl'], values: { 'cpu.ctl': '0x3' }, add: { 'user mode': '非特權，只能碰分給它的記憶體', CONTROL: 'bit 0 = 1 代表非特權' },
});
st('右邊是核心的資料。semaphore 在只有特權能寫的 RAM 裡，alice 寫它會觸發硬體例外（<b>MPU</b> 負責擋）。', {
  short: 'MPU 擋住', simple: '核心的東西放在上鎖的房間，她伸手也拿不到。',
  focus: ['sem', 'obj'], values: { 'sem.cnt': '0' }, add: { MPU: '記憶體保護單元，只認位址範圍' },
});
st('alice 只有一個方法：執行 <code>svc</code> 指令。CPU 進入例外，從固定入口執行核心的程式。', {
  short: '敲門', simple: '唯一的門鈴：按下去，換核心的人出面。',
  focus: ['svc'], active: ['u-svc'], values: { svc: 'svc 3' }, add: { svc: '觸發系統呼叫的指令' },
});
st('核心代做時用另一塊堆疊，叫<b>特權堆疊</b>。alice 寫不到它，改不了核心的返回位址。', {
  short: '另一張桌子', simple: '辦事在員工的桌子上，客人碰不到。',
  focus: ['pstk', 'ustk'], active: ['svc-pstk'], values: { ustk: '普通的堆疊', pstk: '核心代做用' }, add: { '特權堆疊': '每個 user thread 一塊，1024 B' },
});
st('alice 給的只是一個位址。核心先在<b>物件表</b>查它是不是真的 semaphore，這張表建置時就做好了。', {
  short: '查名冊', simple: '先查名冊：這個編號是不是真的東西。',
  focus: ['obj.name', 'obj.type'], active: ['chk-obj'], values: { 'obj.name': 'semaphore 的位址', 'obj.type': 'semaphore' }, add: { k_object: '核心物件的一筆資料' },
});
st('名冊每一筆還有一排 <code>perms</code> 位元：第幾個執行緒可以用。沒有鑰匙就中止。', {
  short: '看鑰匙', simple: '名冊上寫著誰有鑰匙，沒有就請出去。',
  focus: ['obj.perms'], active: ['chk-obj'], values: { 'obj.perms': '0x0001' }, add: { perms: '權限位元圖' },
});
st('先猜猜看：為什麼不讓 alice 直接呼叫核心裡的函式？', {
  short: '問題 1', simple: '如果她直接走進去，手上的權限會改變嗎？',
  focus: ['user', 'chk'],
  ask: 'alice 直接跳到 z_impl_k_sem_give 的位址執行（flash 可讀可執行），能把 count 加 1 嗎？',
  answer: '<b>不能</b>。跳過去權限不會改變，寫核心 RAM 時一樣被 MPU 擋下。只有 <code>svc</code> 這類例外能提升權限，而入口由核心決定。（未實測；依 CPU 權限規則推得。）',
});
st('再猜猜看：alice 亂填一個位址會怎樣？', {
  short: '問題 2', simple: '給一個隨便寫的編號，名冊上會有嗎？',
  focus: ['obj.name'],
  ask: 'alice 把一個隨便的數字當 semaphore 傳進去，核心會拿它當指標寫下去嗎？',
  answer: '<b>不會</b>。名冊裡查不到，在用這個指標之前就中止 alice。',
  link: { href: 'overview.html', label: '下一頁：完整來回' },
});
T.emit(__dirname + '/intro.html');
