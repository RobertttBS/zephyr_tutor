// intro：兩個 CPU、共用記憶體、中斷控制器各是什麼。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch14 入門：兩個 CPU 怎麼互相叫人',
  gist: '兩個 CPU 共用同一份記憶體，但不能直接指揮對方；要對方換人，只能寫好清單，再敲它一下。',
  variant: 'B17：qemu_cortex_a53 雙核 / 本 repo 的 apps/smp，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '地圖只畫本章場景用到的部分：三個執行緒 waker、low、high 和一個 semaphore wake_sem。',
});
T.panel({ id: 'map', type: 'diagram', title: '誰在跟誰講話', layout: LAYOUT })
 .panel({ id: 'words', type: 'kv', title: '名詞' });

const words = {};
const snap = (focus, active, values = {}) => ({ map: { focus, active, values }, words: { ...words } });
const c = (short, simple, text, focus, active = [], values = {}, extra = {}) =>
  T.step(null, text, { exec: 'concept', short, simple, P: snap(focus, active, values), ...extra });

words.SMP = '幾個相同的 CPU 共用記憶體、跑同一個核心';
c('兩個 CPU', '這台機器有兩顆處理器，各自在跑自己的程式。', '左邊是 CPU0、右邊是 CPU1。兩邊同時執行，沒有誰等誰。CPU0 上跑 <code>low</code>，CPU1 上跑 <code>waker</code>。', ['c0', 'c1'], [], { low: '空轉', waker: '執行中' });
c('共用記憶體', '兩邊看得到同一份資料。', '中間這一欄只有一份，兩個 CPU 都能讀寫。<code>_kernel</code> 裡替每個 CPU 各留一格 <code>current</code>（正在跑誰）。', ['mem', 'kern'], [], { 'kern.cur0': 'low', 'kern.cur1': 'waker' });
words['ready queue'] = '可以跑但還沒在跑的執行緒清單，全系統一份';
c('一份清單', '等著上場的人只排一條隊，兩顆處理器都從這裡挑。', '<code>ready_q</code> 只有一份。正在跑的執行緒不在裡面。現在 <code>high</code> 在 <code>wake_sem</code> 的 <code>wait_q</code> 上睡覺，清單是空的。', ['rq', 'sem'], [], { 'rq.head': '空', 'sem.wq': 'high', 'thr.hst': '0x2 PENDING' });
words.IPI = '一個 CPU 對另一個 CPU 發的中斷';
words.GIC = 'ARM 的中斷控制器；SGI 是其中由軟體發出的中斷';
c('敲門', '一顆處理器不能替另一顆換人，只能請硬體去打斷它。', '<code>GIC</code> 是中斷控制器。CPU1 寫一個系統暫存器，GIC 就對 CPU0 發出 0 號 SGI。這就是排程用的 IPI；它不帶任何資料。', ['gic'], ['s1-gic', 'gic-isr']);
c('問題一', '被敲的人怎麼知道要做什麼？', '想一想：IPI 不帶資料，CPU0 收到之後怎麼知道要換成 <code>high</code>？', ['isr'], ['gic-isr'], {}, {
  ask: 'IPI 沒有帶任何資料。CPU0 怎麼知道要換成誰？',
  answer: '它不需要知道。每個中斷結束前，CPU0 都會自己從共用的 <code>ready_q</code> 挑最重要的執行緒。IPI 只是讓它走一次這個流程。' });
c('問題二', '如果沒有敲，會怎樣？', '想一想：如果 CPU1 只把 <code>high</code> 放進清單而不敲 CPU0，<code>high</code> 要等到什麼時候？', ['rq', 'low'], [], { low: '空轉（沒有人打斷它）', 'rq.head': 'high' }, {
  ask: '清單裡有 high，但沒有人敲 CPU0。high 什麼時候能跑？',
  answer: '要等 CPU0 因為別的原因進排程，例如 <code>low</code> 自己讓出、睡覺，或剛好有別的中斷。時間沒有保證。' });
c('看總覽', '接下來照實際執行順序走一次。', '下一頁沿著 <code>k_sem_give</code> 走到 <code>high</code> 在 CPU0 上執行。', ['waker'], [], {}, { link: { href: 'overview.html', label: '看總覽' } });

T.emit(path.join(__dirname, 'intro.html'));
