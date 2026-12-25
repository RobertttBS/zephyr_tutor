// intro：選人的角色與資料所在位置（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch5 選人入門：優先級、隊伍和一排燈',
  gist: '每個優先級一條隊伍，一排燈記住哪幾條有人，選人就是找格號最小的那盞亮燈，取那條隊伍的排頭。',
  variant: 'B7：qemu_cortex_m3 / samples/synchronization，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁與細看頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: '選人的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('左下是 <code>B7</code> 的四個執行緒，左欄是 <code>prio</code>。數字<b>越小越重要</b>：main 是 0，thread_a 和 thread_b 是 7，idle 是 15。負數是 cooperative（不會被搶），0 以上是 preemptible。', {
  short: '優先級', simple: '每個執行緒有一個數字，數字越小越重要。',
  focus: ['thr'], add: { prio: '-16～15，越小越重要', cooperative: '負數；自己不讓出就不換人', preemptible: '0 以上；更重要的人一來就換' },
});
st('右上是 ready queue。<code>B7</code> 用的是 MULTIQ：<b>每個優先級一條串列</b>，共 32 條。格號 = prio + 16，所以 main 在第 16 格，thread_a、thread_b 在第 23 格，第 31 格是 idle 的優先級（idle 永遠不排隊）。', {
  short: '32 條隊伍', simple: '每個優先級各有一條隊伍，能跑的執行緒排在自己那一條。',
  focus: ['runq.q16', 'runq.q23', 'runq.q31'], values: { 'runq.q16': 'main', 'runq.q23': 'b → a', 'runq.q31': '空' },
  add: { 'queues[]': '32 條雙向串列，每個優先級一條', 格號: 'prio + 16' },
});
st('<code>bitmask</code> 是一個 32 位元的字，第 i 位是 1 表示第 i 條隊伍有人，就像一排 32 盞燈。', {
  short: '一排燈', simple: '一排燈記住哪幾條隊伍有人。',
  focus: ['runq.bm'], values: { 'runq.bm': '0x810000' }, add: { bitmask: '第 i 位 = queues[i] 有人' },
});
st('<code>cached_queue_index</code> 記住「目前最好的一格」。放進更重要的人、或最好的那格被拿空時才改。', {
  short: '記下最好的一格', simple: '另外記下目前最好的那一格，選人時不用再找。',
  focus: ['runq.ci'], values: { 'runq.ci': '16' }, add: { cached_queue_index: '目前最好的格號' },
});
st('右下是 <code>_kernel</code> 的兩格：<code>current</code> 是現在在跑的，<code>ready_q.cache</code> 是下一個該跑的。兩者不同就換人（Ch4 的 PendSV）。', {
  short: 'current 與 cache', simple: '核心用兩格記住「現在是誰在跑」和「下一個輪到誰」。',
  focus: ['kern'], add: { current: '現在在跑的執行緒', 'ready_q.cache': '下一個該跑的執行緒' },
});
st('中間是程式。<code>z_priq_mq_add</code> 把執行緒接到那一格的隊尾、點亮燈；<code>z_priq_mq_remove</code> 拆下它，那一格空了才熄燈，並重算最好的一格。', {
  short: '放進與拿掉', simple: '有人變成能跑就排隊點燈，離開時隊伍空了才熄燈。',
  focus: ['add', 'rem'], active: ['a-q', 'r-bm'],
});
st('重算最好的一格就是「找最低位的 1」。Cortex-M3 用兩條指令：<code>rbit</code> 把 32 個位元前後顛倒，<code>clz</code> 從第 31 位往下數，數到第一個 1 之前有幾個 0。', {
  short: 'rbit + clz', simple: '找格號最小的那盞亮燈，處理器兩條指令就能做到。',
  focus: ['ctz'], active: ['r-ctz', 'c-ci'], add: { ctz: '從最低位往上數有幾個 0', rbit: '位元前後顛倒', clz: '從最高位往下數有幾個 0' },
});
st('<code>next_up</code> 選人：讀最好的格號、取那一格的排頭；全空時換成 idle。<code>update_cache</code> 再看目前的執行緒能不能被搶，決定 cache 寫誰。', {
  short: '選人', simple: '選人就是取最好那一格排第一的人，全空就交給閒置執行緒。',
  focus: ['next', 'kern.cache'], active: ['n-cache'], add: { next_up: '取最好那格的排頭，沒有就 idle' },
});
st('先猜猜看：同一格有兩個人，誰先跑？', {
  short: '問題 1', simple: '同一個優先級有兩個人時，誰先跑？',
  focus: ['runq.q23'],
  ask: 'thread_a 和 thread_b 都在第 23 格，誰先跑？',
  answer: '<b>先排隊的</b>：<code>z_priq_mq_add</code> 一律接到隊尾，選人取排頭。thread_b 比 thread_a 先加入，所以先跑。',
});
st('再猜猜看：bitmask 是 0x800000 時，最好的格號是幾？', {
  short: '問題 2', simple: '只剩一盞燈亮著時，最好的一格在哪？',
  focus: ['runq.bm', 'runq.ci'],
  ask: 'bitmask 是 0x800000 時，最好的格號是幾？',
  answer: '<b>23</b>：0x800000 只有第 23 位是 1，最低位的 1 就在第 23 位，也就是 prio 7 那一格。',
});
st('最後一題：所有應用執行緒都在睡，選到誰？', {
  short: '問題 3', simple: '所有燈都熄了，選到誰？',
  focus: ['runq.q31', 'thr.idle'],
  ask: 'bitmask 是 0 時，next_up 回傳誰？',
  answer: '<b>idle</b>：格號退回 31，而第 31 格永遠沒人排，取到 NULL，<code>next_up</code> 換成 idle。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '初始化'), label: '去總覽：B7 從開機到 idle' },
});

T.emit(__dirname + '/intro.html');
