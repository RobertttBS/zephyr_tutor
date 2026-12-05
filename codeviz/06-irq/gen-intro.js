// intro：k_work 的角色與資料所在位置（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch6 k_work 入門：一件工作、一條清單、一個專門做事的執行緒',
  gist: '把之後要做的事包成一件工作，接到一條清單上，再叫醒一個專門的執行緒；那個執行緒一件一件拿出來做。',
  variant: 'B9：qemu_cortex_m3 / samples/subsys/tracing/basic（TRACING=n），Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實測值見總覽頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: 'k_work 的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('ISR 裡不能等待（第 5 回）。可是中斷之後常常還有很多事要做，中間也要等。解法是：ISR 或任何執行緒只把「要做什麼」交出去，由一個專門的執行緒來做。這一頁用 <code>B9</code> 的範例：thread_a 交出一件工作。', {
  short: '為什麼', simple: '不能在中斷裡做完的事，交給一個執行緒去做。',
  focus: ['ta'], add: { 'k_work': '一件「之後要做的事」' },
});
st('中上是 <code>demo_work</code>，一個 16 B 的 <code>struct k_work</code>。最重要的是 <code>handler</code>：要呼叫的函式。<code>node.next</code> 用來排隊，<code>queue</code> 記住交給了哪個佇列，<code>flags</code> 記狀態。', {
  short: '一件工作', simple: '一件工作就是一個小結構，裡面記著要呼叫哪個函式。',
  focus: ['work'], values: { 'work.h': 'demo_work_handler', 'work.f': '0' },
  add: { handler: '要呼叫的函式', 'node.next': '排隊用的下一個指標', flags: 'QUEUED（bit 2）、RUNNING（bit 0）' },
});
st('右上是系統工作佇列 <code>k_sys_work_q</code>。<code>pending</code> 是排隊中的工作清單（單向串列），<code>notifyq</code> 是一個等待隊伍，沒事做的工作執行緒睡在這裡。', {
  short: '工作佇列', simple: '工作佇列有一條工作清單，和一個讓工作執行緒睡覺的地方。',
  focus: ['wq.pend', 'wq.nq'], values: { 'wq.pend': '空', 'wq.nq': 'sysworkq' },
  add: { pending: '排隊中的工作', notifyq: '空閒的工作執行緒睡在這裡' },
});
st('右下是工作執行緒 <code>sysworkq</code>，開機時建立，優先級 -1（比 thread_a 的 7 重要）。它的主迴圈 <code>work_queue_main</code> 只做一件事：清單有工作就拿出來呼叫 handler，沒有就去睡。', {
  short: '工作執行緒', simple: '一個專門的執行緒不停地拿工作來做，沒工作就睡。',
  focus: ['wt', 'hd'], active: ['t-p', 't-h'], values: { wt: '睡著' },
  add: { sysworkq: '系統工作佇列的執行緒，B9 優先級 -1', work_queue_main: '取工作、呼叫 handler 的迴圈' },
});
st('左邊是送出的一方。<code>k_work_submit</code> 做三件事：把工作接到 <code>pending</code> 尾端、記下 <code>QUEUED</code>、叫醒睡在 <code>notifyq</code> 上的執行緒。', {
  short: '送出', simple: '送出工作 = 接到清單上、做記號、叫醒工作執行緒。',
  focus: ['sub'], active: ['a-s', 's-f'],
  add: { k_work_submit: '交給系統工作佇列' },
});
st('叫醒之後，排程器比較優先級，把下一個該跑的人寫進 <code>ready_q.cache</code>。如果它和 <code>current</code> 不同就換人（Ch4 的 PendSV）。', {
  short: '換不換人', simple: '工作執行緒醒來後，比較誰重要，決定要不要馬上換它跑。',
  focus: ['kern'], active: ['w-c', 'w-wk'],
  add: { 'ready_q.cache': '下一個該跑的執行緒', current: '現在在跑的執行緒' },
});
st('先猜猜看：B9 裡 sysworkq 比 thread_a 重要，handler 是在 k_work_submit 返回之前還是之後執行？', {
  short: '問題 1', simple: '工作執行緒比較重要時，工作什麼時候被做？',
  focus: ['kern.cache', 'hd'],
  ask: 'k_work_submit 返回之前，handler 已經執行了嗎？',
  answer: '<b>已經執行了</b>：叫醒 sysworkq 後 <code>cache</code> ≠ <code>current</code>，<code>z_reschedule</code> 當場換人；sysworkq 做完 handler 又去睡，thread_a 才從 <code>k_work_submit</code> 返回。',
});
st('再猜猜看：同一件工作還在排隊時又送一次，會怎樣？', {
  short: '問題 2', simple: '同一件工作送兩次，會被做兩次嗎？',
  focus: ['work.f'],
  ask: 'demo_work 的 QUEUED 還是 1 時再呼叫 k_work_submit，清單上有幾個 demo_work？',
  answer: '<b>一個</b>：送出前先看 <code>QUEUED</code>，已經在排隊就什麼都不做，回傳 0。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '建立工作執行緒'), label: '去總覽：B9 的一次 k_work_submit' },
});

T.emit(__dirname + '/intro.html');
