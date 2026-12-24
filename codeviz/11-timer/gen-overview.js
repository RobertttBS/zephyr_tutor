// overview：apps/timeout 的 lab_three。步驟都是 narr，數值來自 GDB（verify/ch11-list、ch11-expire、ch11-load）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch11 計時器總覽：三個鬧鐘，一個硬體',
  gist: '要等的事排成一條隊伍，硬體只定最前面那個的時間。',
  lanes: ['main', 'SysTick 中斷'],
  variant: 'B12：qemu_cortex_m3 / 本 repo 的 apps/timeout，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-timeout/zephyr/.config 灰化；單核、TICKLESS、DLIST',
  scale: '不是玩具規模：tick 數是 GDB 在 QEMU 上讀到的值，LOAD 來自 app 自己記下的值。',
  notes: [
    '數值來源：verify/ch11-list、ch11-expire、ch11-load，可以用 verify/run.sh 重跑。',
    '兩個停點之間沒有另外量的欄位沿用前一個停點的值。',
    '不涵蓋：多核、時間片（B12 關掉）、省電時的計時器。',
    '文字詳解見 codestory/11-timer/。',
  ],
});

const TO = 'zephyr/kernel/timeout.c', TM = 'zephyr/kernel/timer.c', ST = 'zephyr/drivers/timer/cortex_m_systick.c';
const CORE = 'zephyr/drivers/timer/system_timer_generic.h';
T.fn('start', { file: TM, name: 'z_impl_k_timer_start()', start: 297 })
 .fn('add', { file: TO, name: 'z_add_timeout()', start: 176 })
 .fn('load', { file: ST, name: 'timer_driver_set_reload()', start: 220 })
 .fn('isr', { file: ST, name: 'sys_clock_isr()', start: 307 })
 .fn('from', { file: CORE, name: 'timer_core_announce_from()', start: 775 })
 .fn('ann', { file: TO, name: 'sys_clock_announce_locked()', start: 359 })
 .fn('exp', { file: TM, name: 'z_timer_expiration_handler()', start: 116 })
 .fn('rep', { file: TO, name: 'reprogram_next()', start: 166 });
T.anchors({
  'start.add': ['start', 318, 'z_add_timeout(&timer->timeout, z_timer_expiration_handler, duration);'],
  'add.rel': ['add', 211, 'dticks = timeout.ticks + ticks_elapsed +'],
  'add.ins': ['add', 224, 'if (z_timeout_q_insert(to, dticks) && !any_cpu_announcing()) {'],
  'add.set': ['add', 231, 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);'],
  'load.w': ['load', 251, 'SysTick->LOAD = cycles - 1U;'],
  'isr.an': ['isr', 340, 'timer_core_announce_from(key);'],
  'from.an': ['from', 806, 'sys_clock_announce_locked(timer_core_ticks_clamp(dticks), key);'],
  'ann.cur': ['ann', 407, 'curr_tick += dt;'],
  'ann.call': ['ann', 417, 'handler(t);'],
  'exp.fn': ['exp', 172, 'expiry_fn(timer);'],
  'rep.set': ['rep', 172, 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰跟誰講話', layout: LAYOUT,
  legend: 'timeout_list 寫法：名稱=和前一個差幾個 tick。LOAD 的單位是 SysTick cycle，1 tick = 120000。' });

const v = { app: '醒在 tick 邊界', core: '—', list: '空', 'tick.cur': '103', cb: '—', drv: '—', 'hw.load': '—' };
const DR = 'delta.html';
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 排隊');
st('start.add', 'main 呼叫 <code>k_timer_start(&amp;tm_a, K_MSEC(40), …)</code>。<code>k_timer</code> 把自己裡面的節點交給 <code>z_add_timeout</code>。', {
  short: '啟動 A', simple: '告訴核心：過一會兒叫我。', set: { app: 'k_timer_start(A, 40 ms)' }, active: ['start'], focus: ['app'],
});
st('add.rel', '換成 tick：40 ms 是 4 格，再加 1 保證至少等滿，<code>dticks = 5</code>。', {
  short: 'A 要等 5 格', simple: '把毫秒換成幾格，再多算一格。', set: { core: 'dticks = 4 + 1 = 5' }, focus: ['core'],
});
st('add.ins', '節點插進 <code>timeout_list</code>。它是唯一的節點，也就是排頭。', {
  short: 'A 進串列', simple: '排進隊伍，現在排第一。', set: { list: 'A=5' }, active: ['ins'], focus: ['list'],
  drill: { page: DR, short: 'A 接上', label: '插入時差值怎麼算' },
});
st('add.set', '排頭變了，呼叫 <code>sys_clock_set_timeout(5)</code>。', {
  short: '改定時間', simple: '最早的人換了，硬體的鬧鐘要重定。', set: { drv: '要定 5 格' }, active: ['set'], focus: ['drv'],
});
st('load.w', '驅動把「離目標還有多少 cycle」寫進 SysTick：<code>LOAD = 599284</code>。', {
  short: '寫 LOAD', simple: '告訴硬體倒數多久。', set: { 'hw.load': '599284' }, active: ['ld'], focus: ['hw.load'],
});
st('add.ins', '啟動 B（20 ms，<code>dticks = 3</code>）。B 比 A 早，插在前面，A 的差值改成 2。排頭換成 B，重定：<code>LOAD = 359027</code>。', {
  short: 'B 插到前面', simple: '更早的人插到前面，硬體跟著改短。', set: { app: 'k_timer_start(B, 20 ms)', core: 'dticks = 3', list: 'B=3 A=2', drv: '要定 3 格', 'hw.load': '359027' }, active: ['ins', 'ld'], focus: ['list'],
});
st('add.ins', '啟動 C（90 ms，<code>dticks = 10</code>）。接在尾端，只記和 A 的差 5。排頭沒變，<b>硬體不用動</b>。', {
  short: 'C 接在後面', simple: '比較晚的人排後面，鬧鐘不用改。', set: { app: 'k_timer_start(C, 90 ms)', core: 'dticks = 10', list: 'B=3 A=2 C=5', drv: '不呼叫' }, active: ['ins'], focus: ['list'],
  ask: '啟動 C 之後，SysTick 的 LOAD 會改嗎？', answer: '<b>不會</b>：C 不是排頭，<code>z_timeout_q_insert</code> 回傳 false，LOAD 仍是 359027。',
});
st('add.ins', 'main 接著 <code>k_msleep(150)</code>。睡眠用同一條串列：節點排在 C 後面，差值 6。', {
  short: 'main 也排隊', simple: '睡覺的人和計時器排同一條隊伍。', set: { app: '睡眠中', core: 'dticks = 16', list: 'B=3 A=2 C=5 main=6' }, active: ['ins'], focus: ['list'],
});

T.phase('② 第一次到期');
st('isr.an', '3 格後 SysTick 數到 0，中斷進來，執行 <code>sys_clock_isr</code>。', {
  lane: 1, short: '中斷', simple: '硬體的鬧鐘響了。', set: { drv: 'sys_clock_isr', core: '—' }, active: ['irq'], focus: ['drv'],
});
st('from.an', '把經過的 cycle 換成整數個 tick，通報核心：<code>3</code>。', {
  lane: 1, short: '通報 3', simple: '算出過了幾格，告訴核心。', set: { drv: '通報 3', core: '剩 3 要處理' }, active: ['ann'], focus: ['core'],
});
st('ann.cur', '排頭扣掉 3 變成 0，<code>curr_tick</code> 走到 106，B 離開串列。', {
  lane: 1, short: '扣時間', simple: '只改排頭，到期的人離開。', set: { list: 'A=2 C=5 main=6', 'tick.cur': '106', core: '剩 0' }, active: ['ins', 'tk'], focus: ['list'],
  drill: { page: DR, short: 'B 歸零', label: '到期時串列怎麼變' },
});
st('ann.call', '呼叫 B 節點的 <code>fn</code>，也就是 <code>z_timer_expiration_handler</code>。', {
  lane: 1, short: '呼叫 fn', simple: '執行它交代的事。', set: { cb: 'expiry_fn(B)' }, active: ['fn'], focus: ['cb'],
});
st('exp.fn', '到期函式找回 <code>tm_b</code>，解鎖後呼叫你的回呼 <code>on_expiry</code>。這裡仍在中斷裡：CPU 的 <code>IPSR</code> 暫存器是 <code>15</code>，代表 SysTick 中斷。', {
  lane: 1, short: '你的回呼', simple: '最後輪到你寫的函式，它在中斷裡跑。', set: { cb: 'on_expiry(&tm_b)' }, focus: ['cb'],
  ask: '這個回呼裡可以呼叫 k_msleep 嗎？', answer: '<b>不行</b>：它在中斷裡執行（畫面上的 IPSR 是 15），沒有自己的執行緒可以睡。',
});
st('rep.set', '處理完，依新的排頭 A 重定：<code>sys_clock_set_timeout(2)</code>。', {
  lane: 1, short: '定下一次', simple: '看看下一個是誰，再定一次鬧鐘。', set: { drv: '要定 2 格', 'hw.load': '約 2 tick' }, active: ['set'], focus: ['drv'],
});

T.phase('③ 剩下的中斷');
st('ann.cur', '2 格後：A 到期，<code>curr_tick = 108</code>。再 5 格：C 到期，<code>curr_tick = 113</code>。', {
  lane: 1, short: 'A、C 到期', simple: '下一個、再下一個，同樣的做法。', set: { list: 'main=6', 'tick.cur': '113', cb: 'on_expiry(&tm_c)', drv: '要定 6 格', 'hw.load': '約 6 tick' }, active: ['tk'], focus: ['tick.cur', 'list'],
});
st('ann.call', '最後 6 格：main 的節點到期，呼叫 <code>z_thread_timeout</code>，main 回到 ready queue。串列清空，下一次定到上限。', {
  lane: 1, short: 'main 醒來', simple: '睡覺的人也被叫醒，隊伍空了。', set: { list: '空', 'tick.cur': '119', cb: 'z_thread_timeout(main)', drv: '要定 2147483647', 'hw.load': '1 秒上限' }, active: ['fn'], focus: ['list', 'cb'],
  cite: [TO, 'reprogram_next(0);'],
});
T.emit(__dirname + '/overview.html');
