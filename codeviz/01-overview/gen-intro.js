// intro：一個靜態核心物件會經過哪些角色、住在哪些地方（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch1 入門：一個核心物件經過誰、住在哪',
  gist: '核心物件不是在執行時才要記憶體，而是由編譯器、連結器和開機程式三個角色事先準備好，執行緒只拿位址來用。',
  variant: 'B7：qemu_cortex_m3 / samples/synchronization，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: '一個 semaphore 的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('左上是原始碼裡的一行巨集 <code>K_SEM_DEFINE</code>。它不是函式呼叫，不會在執行時跑；它在編譯時展開成一個<b>帶初值的全域變數</b>。', {
  short: '巨集', simple: '程式裡只寫一行宣告，說「我要一個 semaphore」，沒有任何初始化的動作。',
  focus: ['src'], add: { 'K_SEM_DEFINE': '在編譯期定義一個 semaphore 的巨集', semaphore: '中文叫號誌：一個計數器，加上一個拿不到的執行緒排隊的地方' },
});
st('編譯器把每個 semaphore 放進 .o 檔裡一個專屬的<b>區段</b>（section），名字寫明它是 <code>k_sem</code>。區段就是目的檔裡一塊有名字的資料。', {
  short: '區段', simple: '編譯器把這份資料放進一個貼了類別標籤的格子。',
  focus: ['cc', 'obj'], active: ['c-sec'], add: { 'section（區段）': '.o 檔裡有名字的一塊資料；名字決定連結器把它放到哪裡' },
});
st('連結器讀所有 .o 檔，依 <b>linker script</b> 的規則把同類區段排在一起，變成一個陣列，並在頭尾放兩個符號。', {
  short: '連結器', simple: '連結器把所有標籤相同的格子收在一起，排成一排，頭尾插上旗子。',
  focus: ['ld', 'ram'], active: ['l-read'], add: { 'linker script': '告訴連結器每種區段放哪裡、怎麼排的規則檔', '_k_sem_list_start / _end': '這一排的頭和尾' },
});
st('一個有初值又會被改寫的變數，需要兩個位址：<b>VMA</b> 是執行時用的位址，在 RAM；<b>LMA</b> 是初值的存放位址，在 flash。', {
  short: 'VMA / LMA', simple: '同一份資料有兩個家：一個可以改寫，一個斷電不會消失。',
  focus: ['flash', 'ram'], active: ['l-lma'], add: { VMA: '執行時的位址（RAM）', LMA: '初值存放的位址（flash）' },
});
st('開機時，<code>arch_data_copy</code> 把整段初值從 flash 複製到 RAM。它不知道哪些是 semaphore，只是整批搬。', {
  short: '開機複製', simple: '開機時有一段程式把所有初值整批搬到可以改寫的地方。',
  focus: ['copy'], active: ['d-r', 'd-w'], add: { arch_data_copy: '開機時把 data 區從 flash 複製到 RAM 的函式' },
});
st('最後，執行緒用 semaphore 的位址呼叫 <code>k_sem_take</code>，改的是 RAM 裡那一份的 <code>count</code>。', {
  short: '執行緒使用', simple: '執行緒拿著一個早就知道的位址去用 semaphore，不需要先要記憶體。',
  focus: ['task', 'sem'], active: ['t-take'], add: { count: '還能拿幾次', 'wait_q': '拿不到的執行緒在這裡排隊' },
});
st('先猜猜看：thread_a_sem 的 count 初值 1，第一次是被誰寫進 RAM 的？', {
  short: '問題 1', simple: 'semaphore 的初值是誰放進可以改寫的記憶體的？',
  focus: ['ram.a', 'flash.a'],
  ask: 'main.c 裡沒有呼叫 k_sem_init。thread_a_sem 的 count = 1 是被誰寫進 RAM 的？',
  answer: '<code>arch_data_copy</code>。編譯器把初值寫在映像裡，連結器把它放在 flash（LMA）；開機時這段通用的複製程式把整段 data 區搬到 RAM，<code>count = 1</code> 就跟著過去了。',
});
st('再猜一個：thread_b_sem 在 .o 檔裡排在 thread_a_sem 前面，連結後誰的位址比較小？', {
  short: '問題 2', simple: '兩個 semaphore 在目的檔裡的順序，連結後還一樣嗎？',
  focus: ['obj', 'ram'],
  ask: 'thread_b_sem 在 .o 檔裡排在前面。連結後誰的位址比較小？',
  answer: 'thread_a_sem（<code>0x20000040</code>）。linker script 用 <code>SORT_BY_NAME</code> 依區段名排序，跟 .o 裡的順序無關。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '寫下巨集'), label: '去總覽：跟著 thread_a_sem 走一遍' },
});

T.emit(path.join(__dirname, 'intro.html'));
