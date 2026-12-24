// overview：apps/ipc 的 ipc_pi_demo(true)。narr；數值由 verify/ch08-pi.expected 確認。
'use strict';
const { trace } = require('./project');
const { VARIANT, checker } = require('./common');
const check = checker('ch08-pi.expected');
check('pi pend', { 'low prio': 4, orig: 8 });
check('pi handoff', { 'low prio': 8, 'owner is high': 1 });

const T = trace({
  kind: 'overview',
  title: 'Ch8 優先級繼承總覽：重要的人在等，拿鎖的人暫時升高',
  gist: '重要的人等鎖時，拿鎖的人暫時變得一樣重要；放鎖後退回原狀，鎖直接交給等的人。',
  lanes: ['low（8）', 'high（4）', 'mid（6）'],
  variant: VARIANT,
  scale: '不是玩具規模：執行緒與優先級是 apps/ipc 的 ipc_pi_demo(true)。',
  notes: ['數值來源：verify/ch08-pi.expected，可以用 verify/run.sh ch08-pi 重跑。', '這個情節只用鎖 A；兩把鎖的情況見細看頁。', '文字詳解見 codestory/08-ipc/ 第 3、4 回。'],
});
const F = 'zephyr/kernel/mutex.c';
T.fn('lock', { file: F, name: 'z_impl_k_mutex_lock()', start: 202 })
 .fn('unl', { file: F, name: 'z_impl_k_mutex_unlock()', start: 411 });
T.anchors({
  fast: ['lock', 215, 'if (likely((mutex->lock_count == 0U) || (mutex->owner == _current))) {'],
  pon: ['lock', 259, '_current->mutex_pended_on = mutex;'],
  boost: ['lock', 306, 'resched = adjust_owner_prio(chain_mutex, boost_prio)'],
  pend: ['lock', 340, 'int got_mutex = z_pend_curr(&mutex_lock, key, &mutex->wait_q, timeout);'],
  calc: ['unl', 464, 'int32_t new_prio = held_mutexes_highest_waiter_prio('],
  apply: ['unl', 467, 'adjust_owner_prio(mutex, new_prio);'],
  own: ['unl', 477, 'mutex->owner = new_owner;'],
  rdy: ['unl', 496, 'z_sched_ready_locked(new_owner);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: require('./layout-pi'), show: ['a', 'low', 'low.prio', 'high', 'mid', 'rq', 'l-a', 'h-a', 'boost', 'give-h'],
  legend: '數字越小越重要。實線外框 = 這一步寫入，虛線 = 讀取。' });
const v = {
  'a.own': 'NULL', 'a.cnt': '0', 'a.wq': '空', 'low.prio': '8', 'low.orig': '—', 'low.held': '空',
  'high.prio': '4', 'high.on': 'NULL', 'mid.prio': '6', 'mid.on': 'NULL', 'rq.cur': 'low', 'rq.rdy': 'low',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, ask: o.ask, answer: o.answer, drill: o.drill,
    P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}
const D = 'pi-detail.html';
T.phase('① low 拿鎖');
st('fast', 'low 呼叫 <code>k_mutex_lock</code>。鎖沒有主人，直接拿走，並記下原本的優先級 8。', {
  short: 'low 拿到鎖', simple: '鎖沒有主人，直接拿走。', set: { 'a.own': 'low', 'a.cnt': '1', 'low.orig': '8', 'low.held': 'A' }, active: ['l-a'], focus: ['a'],
  drill: { page: D, short: 'A 沒人拿', label: '兩把鎖的版本，一步一步看' } });
T.phase('② high 來等');
st('pon', 'main 啟動 high（4）和 mid（6）。high 比較重要先跑，發現鎖在 low 手上，記下自己在等它。', {
  short: 'high 發現鎖被拿走', lane: 1, simple: '重要的人來了，鎖在別人手上，先記下在等什麼。',
  set: { 'high.on': '鎖 A', 'rq.cur': 'high', 'rq.rdy': 'high → mid → low' }, r: ['a.own'], focus: ['high.on'] });
st('boost', '<code>adjust_owner_prio</code> 把 low 從 8 改成 4，mid（6）排到它後面。', {
  short: 'low 升到 4', lane: 1, simple: '拿鎖的人升高到和最重要的等待者一樣。',
  set: { 'low.prio': '4', 'rq.rdy': 'high → low → mid' }, active: ['boost'], focus: ['low.prio'],
  deep: 'ready queue 同一優先級時，後放進去的排後面。low 改值時是拿出再放回，所以排在正在跑的 high 後面。',
  ask: 'high 睡下去之後，下一個跑的是 mid（6）還是 low？', answer: 'low。它已經被改成 4，比 mid 的 6 重要。',
  drill: { page: D, short: 'low 升到 4', label: '優先級升高的細節' } });
st('pend', 'high 排進鎖的 <code>wait_q</code> 睡著。CPU 給 low，mid 插不進來。', {
  short: 'high 睡著', lane: 1, simple: '重要的人睡下去，拿鎖的人馬上接著做。',
  set: { 'a.wq': 'high', 'rq.cur': 'low', 'rq.rdy': 'low → mid' }, active: ['h-a'], focus: ['a.wq'] });
T.phase('③ low 放鎖');
st('calc', 'low 做完，呼叫 <code>k_mutex_unlock</code>。它的值 4 和原本的 8 不同，所以掃手上剩下的鎖重新算：沒有鎖了，結果是 8。', {
  short: '重新計算', simple: '放鎖時，看手上剩下的鎖重新算自己該多重要。', set: { 'low.held': '空' }, r: ['low.orig'], focus: ['low.held'] });
st('apply', 'low 回到 8。此刻中斷還關著，還不會換人。', {
  short: 'low 回到 8', simple: '沒有人在等了，回到原本的重要程度。', set: { 'low.prio': '8' }, focus: ['low.prio'],
  drill: { page: D, short: 'low 回到 8', label: '退回多少的細節' } });
st('own', '取出排頭 high，<code>owner</code> 直接寫成它。', {
  short: '鎖交給 high', simple: '鎖直接交給隊伍最前面的人，中間沒有空檔。', set: { 'a.own': 'high', 'a.wq': '空', 'high.on': 'NULL' }, active: ['give-h'], focus: ['a.own'],
  drill: { page: D, short: 'A 換主人', label: '交接的細節' } });
st('rdy', 'high 放回 ready queue，<code>z_reschedule</code> 換它執行。mid 要等 high 做完。', {
  short: 'high 醒來', lane: 1, simple: '新主人醒來，馬上換他執行。', set: { 'rq.cur': 'high', 'rq.rdy': 'high → mid → low' }, focus: ['rq'] });
T.emit(__dirname + '/pi-overview.html');
