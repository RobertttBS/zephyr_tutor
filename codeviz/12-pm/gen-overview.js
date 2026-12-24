// overview：B15 的 C 行（睡 300 ms → suspend-to-idle）。所有步驟為 narr；數值來自 verify/ch12-*.expected。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch12 電源狀態總覽：睡 300 ms 時 idle 怎麼決定',
  gist: '先看鬧鐘還有多久，挑最深又來得及的睡法，睡下去，醒來收拾好才處理鬧鐘。',
  lanes: ['idle thread', 'SysTick'],
  variant: 'B15：qemu_cortex_m3 / 本 repo 的 apps/pm，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-pm-app/zephyr/.config 灰化；單核',
  scale: '不是玩具規模：tick 數、門檻和狀態是在 QEMU 上量到的值。電源狀態和 pm_state_set 是教材自製的。',
  notes: [
    '數值來源：verify/ch12-idle、ch12-policy、ch12-sleep 的 .expected，可以用 verify/run.sh 重跑。',
    'BASEPRI、PRIMASK 是在睡 50 ms 那一次量的；睡 300 ms 走同一段程式。',
    '三個狀態在 QEMU 上都只是 WFI，所以 SysTick 一定叫得醒。真實晶片的深睡可能讓 SysTick 停止計時，要靠別的低功耗計時器。',
    '不涵蓋：state lock、latency 要求、強制指定狀態、真實晶片的省電行為。',
    '文字詳解見 codestory/12-pm/ 第 1～4 回。',
  ],
});

const IDLE = 'zephyr/kernel/idle.c', PM = 'zephyr/subsys/pm/pm.c', POL = 'zephyr/subsys/pm/policy/policy_default.c';
T.fn('idle', { file: IDLE, name: 'idle()', start: 22 })
 .fn('pol', { file: POL, name: 'pm_policy_next_state()', start: 12 })
 .fn('sus', { file: PM, name: 'pm_system_suspend()', start: 190 })
 .fn('res', { file: PM, name: 'pm_system_resume()', start: 130 })
 .fn('soc', { file: 'apps/pm/src/soc_pm.c', name: 'pm_state_set()', start: 13 });
T.anchors({
  'idle.lock': ['idle', 51, 'unsigned int key = arch_irq_lock();'],
  'idle.next': ['idle', 60, '_kernel.idle = (int32_t)z_get_next_timeout_expiry();'],
  'idle.ask': ['idle', 68, 'system_suspended = pm_system_suspend(_kernel.idle);'],
  'idle.un': ['idle', 72, 'arch_irq_unlock(key);'],
  'sus.pol': ['sus', 224, 'z_cpus_pm_state[id] = pm_policy_next_state(id, ticks);'],
  'sus.enter': ['sus', 263, 'sys_clock_idle_enter(idle_ticks);'],
  'sus.flag': ['sus', 282, 'atomic_set_bit(z_post_ops_required, id);'],
  'sus.set': ['sus', 290, 'pm_state_set(state, z_cpus_pm_state[id]->substate_id);'],
  'pol.brk': ['pol', 36, 'if (ticks < min_residency_ticks) {'],
  'pol.keep': ['pol', 46, 'out_state = state;'],
  'soc.wfi': ['soc', 21, '__WFI();'],
  'res.clear': ['res', 165, 'z_cpus_pm_state[id] = NULL;'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰讀寫了哪一格', layout: LAYOUT,
  legend: '方框上的值是 GDB 在 B15 上量到的值。實線外框 = 這一步寫入，虛線 = 讀取。' });

const v = {
  idle: '剛輪到', pm: '—', pol: '—', 'kern.n': '0', 'cur.st': 'NULL', 'cur.po': '0',
  'tbl.nap': 'runtime-idle', 'tbl.doze': 'suspend-to-idle', 'tbl.deep': 'standby',
  'cpu.bp': '0x0', 'cpu.pm': '0', soc: '—', tick: '31 tick 後到期',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) && !['idle', 'pm', 'pol', 'soc', 'tick'].includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep,
    ask: o.ask, answer: o.answer, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 算時間');
st('idle.lock', '<code>main</code> 呼叫 <code>k_msleep(300)</code> 之後沒有執行緒要跑，輪到 idle。它先關中斷。', {
  short: 'idle 關中斷', simple: '沒有工作了，先把門關上，免得算到一半有人改鬧鐘。',
  set: { idle: '關中斷', 'cpu.bp': '0x20' }, focus: ['cpu.bp'],
});
st('idle.next', '算出最近的 timeout 還有 31 個 tick，記在 <code>_kernel.idle</code>。', {
  short: '還有 31 個 tick', simple: '看一下下一個鬧鐘還有多久。',
  set: { idle: '算時間', 'kern.n': '31' }, active: ['i-n'], focus: ['kern.n'],
  deep: '300 ms 是 30 個 tick；登記相對 timeout 時多加 1 個。',
});
st('idle.ask', '把 31 交給 <code>pm_system_suspend</code>。它的回傳值決定 idle 接下來怎麼走。', {
  short: '問 PM', simple: '把時間告訴管電源的人，問他要不要接手。',
  set: { idle: '等回覆', pm: 'ticks = 31' }, active: ['i-pm'], focus: ['pm'],
});

T.phase('② 挑狀態');
st('pol.keep', 'policy 由淺到深比。<code>nap</code> 的門檻 3、<code>doze</code> 的門檻 11，31 都過，所以目前記著 <code>doze</code>。', {
  short: '前兩個通過', simple: '淺睡夠時間，再深一點的也夠。',
  set: { pm: '呼叫 policy', pol: '目前選 doze' }, r: ['tbl.nap', 'tbl.doze'], active: ['pm-pol', 'pol-tbl'], focus: ['tbl.doze'],
  ask: '下一個是 deep，門檻 52。剩 31 個 tick，結果是哪一個？',
  answer: '<b>doze</b>：31 小於 52，迴圈跳出，回傳上一個通過的。',
});
st('pol.brk', '<code>deep</code> 的門檻是 52，31 不到，跳出迴圈。回傳 <code>doze</code>。', {
  short: 'deep 時間不夠', simple: '最深的那種來不及，停在上一種。',
  set: { pol: '回傳 doze' }, r: ['tbl.deep', 'kern.n'], active: ['pol-tbl'], focus: ['tbl.deep'],
});
st('sus.pol', '結果記在這顆 CPU 的狀態指標上。<code>NULL</code> 代表清醒，指向 <code>doze</code> 代表準備睡。', {
  short: '記下 doze', simple: '把決定寫下來。',
  set: { pm: '選到 doze', pol: '—', 'cur.st': 'doze' }, active: ['pm-cur'], focus: ['cur.st'],
});

T.phase('③ 睡下去');
st('sus.enter', 'PM 扣掉醒來延遲（1 個 tick），把 30 交給計時器驅動。這個 build 的 SysTick 驅動不因此改鬧鐘。', {
  short: '告訴計時器', simple: '想提早一點起床；不過這台鬧鐘收到後沒有調整。',
  set: { pm: 'idle_enter(30)' }, r: ['tick'], focus: ['tick'],
  deep: 'GDB：<code>idle_enter ticks=30</code>，SysTick 的 <code>LOAD</code> 沒有改。',
});
st('sus.flag', '通知訂閱者、立「醒來要收尾」的旗標，然後把 <code>_kernel.idle</code> 清 0。', {
  short: '立收尾旗標', simple: '睡前留一張字條：醒來記得收拾。',
  set: { pm: '準備睡', 'cur.po': '1', 'kern.n': '0' }, active: ['pm-cur'], focus: ['cur.po'],
});
st('sus.set', '呼叫 SoC 的 <code>pm_state_set</code>。這裡是教材版本，它先把擋中斷的方式從 <code>BASEPRI</code> 換成 <code>PRIMASK</code>。', {
  short: '換一把鎖', simple: '換一種關門方式：鬧鐘聽得到，但鬧鐘的事還不處理。',
  set: { pm: 'pm_state_set', soc: 'prepare', 'cpu.bp': '0x0', 'cpu.pm': '1' }, active: ['pm-soc', 'soc-cpu'], focus: ['cpu'],
});
st('soc.wfi', '<code>WFI</code> 停住 CPU。約 300 ms 後 SysTick 到期，中斷掛號，CPU 醒來；<code>PRIMASK</code> 擋著，ISR 還沒跑。', {
  short: 'WFI 被叫醒', lane: 1, simple: '鬧鐘響了，人醒了，但還沒去處理鬧鐘的事。',
  set: { soc: 'WFI', tick: '中斷掛號' }, active: ['tick-soc'], focus: ['tick', 'soc'],
  ask: 'SysTick 已經掛號。它的 ISR 現在就執行嗎？',
  answer: '<b>不會</b>。畫面上 <code>PRIMASK</code> 還是 1，要等 PM 收尾完、idle 打開中斷。',
});

T.phase('④ 醒來收尾');
st('res.clear', '<code>pm_system_resume</code> 做完 post ops、通知和時鐘收尾，把狀態清回 <code>NULL</code>。', {
  short: '清回清醒', simple: '收拾好睡覺的東西，把紀錄改回「醒著」。',
  set: { pm: 'pm_system_resume', soc: '—', 'cur.st': 'NULL', 'cur.po': '0', 'cpu.bp': '0x20', 'cpu.pm': '0' }, active: ['pm-cur'], focus: ['cur'],
});
st('idle.un', '<code>pm_system_suspend</code> 回傳 <code>true</code>，idle 打開中斷。掛號中的 SysTick 這時才執行，喚醒 <code>main</code>。', {
  short: '打開中斷', lane: 1, simple: '開門，處理鬧鐘：叫 main 起來。',
  set: { idle: '打開中斷', pm: '回傳 true', 'cpu.bp': '0x0', tick: 'sys_clock_isr 執行' }, focus: ['cpu.bp', 'tick'],
});
T.emit(__dirname + '/overview.html');
