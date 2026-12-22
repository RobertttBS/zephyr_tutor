// intro：等待與叫醒的角色（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch7 等待與叫醒入門：關門、排隊、請出排頭',
  gist: '關上門檢查，不行就排隊睡覺；別人用完會請出排頭，太久沒人來，鬧鐘會響。',
  variant: 'B10：qemu_cortex_m3 / 本 repo 的 apps/lab，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁與細看頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '等待與叫醒的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}

st('中間最上面是 <code>lab_sem</code>，一個 semaphore。<code>count</code> 是剩下的名額，<code>wait_q</code> 是等名額的人排的隊伍。', {
  short: 'semaphore', simple: '一個計數記住還有幾個名額，一條隊伍記住誰在等。',
  focus: ['sem'], values: { 'sem.wq': '空', 'sem.cnt': '0' }, add: { count: '剩下的名額；0 就要等', wait_q: '等這個物件的執行緒' },
});
st('左邊是等待的一方。它先關中斷（把 <code>BASEPRI</code> 設成 <code>0x20</code>），再檢查 <code>count</code>。單核時 <code>k_spin_lock</code> 就是關中斷。', {
  short: '先關門', simple: '檢查之前先關上門，不讓別人插進來。',
  focus: ['pend', 'cpu.bp'], active: ['p-cnt'], values: { 'cpu.bp': '0x20', 'sem.cnt': '0' }, add: { BASEPRI: '0 = 中斷全開；0x20 = 擋住一般中斷' },
});
st('名額是 0，就把自己從 ready queue 移到 <code>wait_q</code>。用的是同一個節點，所以不會同時在兩個隊伍裡。', {
  short: '換隊伍', simple: '從能跑的隊伍走到等待的隊伍，一個人只能站在一條隊伍裡。',
  focus: ['sem.wq', 'runq'], active: ['p-wq', 'p-bm'], values: { 'sem.wq': 'high → low', 'runq.bm': '0x0' }, add: { 'ready queue': '能跑的執行緒（Ch5）' },
});
st('中間第二個方框是等待者自己的欄位。睡著之前，<code>swap_return_value</code> 先寫成 -11（<code>-EAGAIN</code>，「再試一次」）。', {
  short: '先寫好失敗', simple: '睡著之前先寫好答案「失敗」，等別人來改。',
  focus: ['wtr.ret'], active: ['p-ret'], values: { 'wtr.ret': '-11' }, add: { swap_return_value: '醒來時的回傳值', '-EAGAIN': '-11，等太久' },
});
st('右邊是叫醒的一方。有人呼叫 <code>k_sem_give</code> 時，取出排頭、把回傳值改成 0、放回 ready queue。', {
  short: '叫醒排頭', simple: '請出排頭，把「失敗」改成「成功」，搬回能跑的隊伍。',
  focus: ['wake', 'wtr.ret'], active: ['w-wq', 'w-ret', 'w-bm'], values: { 'sem.wq': 'low', 'wtr.ret': '0', 'runq.bm': '0x210000' }, add: { z_sched_wake: '叫醒排頭的共用函式' },
});
st('如果設了時間限制，等待者還會登記一個 <code>timeout</code>。時間到了由計時器中斷叫醒它，回傳值維持 -11。', {
  short: '設鬧鐘', simple: '也可以設鬧鐘，時間到就自己醒來，答案還是「失敗」。',
  focus: ['wtr.to'], active: ['p-to'], values: { 'wtr.to': '計時中', 'wtr.ret': '-11' }, add: { timeout: '鬧鐘；K_FOREVER 不會設' },
});
st('先猜猜看：為什麼要關著門排隊？', {
  short: '問題 1', simple: '如果檢查完先開門再去睡，會漏掉什麼？',
  focus: ['cpu.bp', 'sem.wq'],
  ask: '檢查完 count 是 0，如果先打開中斷，再去排隊，中間剛好有 ISR 來 give，會怎樣？',
  answer: '<b>這次叫醒會落空</b>：隊伍裡還沒有人，give 只把 count 加 1。等待者接著睡著，沒有人會再叫它。連載第 5 回用一個故意寫錯的程式量到同樣的現象。',
});
st('再猜猜看：先到的人先醒嗎？', {
  short: '問題 2', simple: '先到的比較不重要，後到的比較重要，誰先醒？',
  focus: ['sem.wq'],
  ask: 'low（優先級 6）先等，high（優先級 5）後到。give 一次，誰醒來？',
  answer: '<b>high</b>：隊伍依優先級排，數字越小越前面。優先級相同才依先後順序。',
});
st('最後一題：叫醒之後馬上換人嗎？', {
  short: '問題 3', simple: '被叫醒的人，會立刻開始做事嗎？',
  focus: ['kern', 'runq'],
  ask: 'main（優先級 0）叫醒 high（優先級 5），CPU 會馬上換給 high 嗎？',
  answer: '<b>不會</b>：叫醒只是放回 ready queue。main 比較重要，所以繼續跑，等它去睡才輪到 high。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), 'low 檢查 count'), label: '去總覽：兩個人等同一個 semaphore' },
});
T.emit(__dirname + '/intro.html');
