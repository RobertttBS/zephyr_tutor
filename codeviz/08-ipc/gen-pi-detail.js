// detail：兩把鎖時優先級怎麼升、怎麼退。狀態由本頁的 port 算出，關鍵點和 verify/ch08-restore.expected、輸出 pi_two 比對。
'use strict';
const assert = require('assert');
const { trace } = require('./project');
const { VARIANT, checker } = require('./common');
const check = checker('ch08-restore.expected');

const T = trace({
  kind: 'detail',
  title: 'Ch8 細看：low 拿兩把鎖時，優先級怎麼升高、怎麼退回',
  gist: '有人等你手上的鎖，你就暫時和最重要的那個等待者一樣重要；放掉一把就重新算一次。',
  variant: VARIANT,
  scale: '不是縮小版：執行緒、鎖和優先級都是 apps/ipc 的 ipc_pi_two_demo。',
  notes: [
    '狀態由本頁的 JavaScript port 執行 z_impl_k_mutex_lock、held_mutexes_highest_waiter_prio、z_impl_k_mutex_unlock 算出；產生頁面時和 verify/ch08-restore.expected 比對。',
    'port 不含逾時、遞迴上鎖和多層等待鏈；這個情節的鏈長是 1。',
    '文字詳解見 codestory/08-ipc/ 第 3、4 回。',
  ],
  up: { href: 'pi-overview.html', label: '回總覽' },
});
const F = 'zephyr/kernel/mutex.c';
T.fn('lock', { file: F, name: 'z_impl_k_mutex_lock()', start: 202 })
 .fn('adj', { file: F, name: 'adjust_owner_prio()', start: 159 })
 .fn('held', { file: F, name: 'held_mutexes_highest_waiter_prio()', start: 177 })
 .fn('unl', { file: F, name: 'z_impl_k_mutex_unlock()', start: 411 });
T.anchors({
  fast: ['lock', 215, 'if (likely((mutex->lock_count == 0U) || (mutex->owner == _current))) {'],
  orig: ['lock', 231, '_current->orig_prio = _current->base.prio;'],
  app: ['lock', 233, 'sys_slist_append(&_current->held_mutexes, &mutex->held_node);'],
  pon: ['lock', 259, '_current->mutex_pended_on = mutex;'],
  bp: ['lock', 266, 'int32_t boost_prio = new_prio_for_inheritance('],
  boost: ['lock', 306, 'resched = adjust_owner_prio(chain_mutex, boost_prio)'],
  pend: ['lock', 340, 'int got_mutex = z_pend_curr(&mutex_lock, key, &mutex->wait_q, timeout);'],
  set: ['adj', 168, 'return z_thread_prio_set(mutex->owner, new_prio);'],
  rm: ['unl', 456, 'sys_slist_find_and_remove(&_current->held_mutexes, &mutex->held_node);'],
  floor: ['held', 181, 'int32_t prio = floor_prio;'],
  head: ['held', 187, 'struct k_thread *waiter = z_waitq_head_locked(&m->wait_q);'],
  best: ['held', 193, 'prio = wprio;'],
  apply: ['unl', 467, 'adjust_owner_prio(mutex, new_prio);'],
  unp: ['unl', 476, 'new_owner = z_unpend_first_thread_locked(&mutex->wait_q);'],
  own: ['unl', 477, 'mutex->owner = new_owner;'],
  give: ['unl', 492, 'sys_slist_append(&new_owner->held_mutexes, &mutex->held_node);'],
  rdy: ['unl', 496, 'z_sched_ready_locked(new_owner);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: require('./layout-pi'),
  legend: '值由本頁的 port 算出。實線外框 = 這一步寫入，虛線 = 讀取。數字越小越重要。' })
 .panel({ id: 'ds', type: 'ds', title: '隊伍和串列', legend: 'ready queue 依優先級 4～8 畫。wait_q 與 held_mutexes 的排頭在左。' });

// ── port ──
const mk = (name, prio) => ({ name, prio, orig: null, held: [], on: null, ready: false });
const low = mk('low', 8), mid = mk('mid', 6), high = mk('high', 4);
const mx = (name) => ({ name, owner: null, cnt: 0, wq: [] });
const A = mx('A'), B = mx('B');
// ready queue：同一優先級時，後放進去的排後面；改優先級是拿出、改值、再放回（sched.c z_thread_prio_set）。
const q = [];
const ready = (t) => { t.ready = true; q.push(t); };
const unready = (t) => { t.ready = false; q.splice(q.indexOf(t), 1); };
const reprio = (t, p) => { if (t.ready) { unready(t); t.prio = p; ready(t); } else t.prio = p; };
const ordered = () => [...q].sort((x, y) => x.prio - y.prio);
let cur = low; ready(low);
const enq = (m, t) => { m.wq.push(t); m.wq.sort((x, y) => x.prio - y.prio); };
const schedule = () => { cur = ordered()[0]; };
const floorPrio = (t) => { let p = t.orig; for (const m of t.held) { const w = m.wq[0]; if (w && w.prio < p) p = w.prio; } return p; };

const nm = (l) => (l.length ? l.map((x) => x.name).join(' → ') : '空');
function snap(hl = {}) {
  const raw = {
    'a.own': A.owner ? A.owner.name : 'NULL', 'a.cnt': String(A.cnt), 'a.wq': nm(A.wq),
    'b.own': B.owner ? B.owner.name : 'NULL', 'b.cnt': String(B.cnt), 'b.wq': nm(B.wq),
    'low.prio': String(low.prio), 'low.orig': low.orig === null ? '—' : String(low.orig), 'low.held': low.held.length ? low.held.map((m) => m.name).join(', ') : '空',
    'high.prio': String(high.prio), 'high.on': high.on ? '鎖 ' + high.on.name : 'NULL',
    'mid.prio': String(mid.prio), 'mid.on': mid.on ? '鎖 ' + mid.on.name : 'NULL',
    'rq.cur': cur.name, 'rq.rdy': ordered().map((t) => t.name).join(' → '),
  };
  const values = {};
  for (const [k, v] of Object.entries(raw)) values[k] = (hl.w || []).includes(k) ? [v, 'hw'] : (hl.r || []).includes(k) ? [v, 'hr'] : v;
  const arr = (id, label, l) => ({ id, shape: 'array', label, cells: [0, 1].map((i) => (l[i] ? [l[i].name, 'need'] : null)), index: false });
  const rq = [4, 5, 6, 7, 8].map((p) => { const t = q.filter((x) => x.prio === p); return t.length ? [t.map((x) => x.name).join(' '), 'good'] : null; });
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items: [
      { id: 'rq', shape: 'array', label: 'ready queue（格號 = 優先級）', cells: rq, index: ['4', '5', '6', '7', '8'] },
      arr('wa', 'A.wait_q', A.wq), arr('wb', 'B.wait_q', B.wq),
      { id: 'held', shape: 'array', label: 'low.held_mutexes', cells: [0, 1].map((i) => (low.held[i] ? [low.held[i].name, 'moved'] : null)), index: false },
    ] },
  };
}
function st(anchor, text, o) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

T.phase('① low 拿兩把鎖');
st('fast', 'low（優先級 8）呼叫 <code>k_mutex_lock(&amp;mutex_a)</code>。<code>lock_count</code> 是 0，走快路。', {
  short: 'A 沒人拿', simple: '鎖沒有主人，直接拿走。', hl: { r: ['a.cnt'], active: ['l-a'], focus: ['a'] } });
A.cnt = 1; A.owner = low; assert.equal(low.held.length, 0); low.orig = low.prio;
st('orig', `low 手上還沒有任何鎖，先把原本的優先級記在 <code>orig_prio</code>：${low.orig}。`, {
  short: '記下原本的優先級', simple: '拿第一把鎖時，先記住自己原本有多重要。',
  hl: { w: ['low.orig', 'a.own', 'a.cnt'], focus: ['low.orig'] } });
low.held.push(A); B.cnt = 1; B.owner = low; low.held.push(B);
st('app', '兩把鎖都掛進 <code>held_mutexes</code>。拿 B 時串列已經有東西，<code>orig_prio</code> 不再改寫。', {
  short: '兩把鎖進串列', simple: '手上拿著的每一把鎖都列在清單上。',
  hl: { w: ['low.held', 'b.own', 'b.cnt'], active: ['l-b'], focus: ['low.held'] } });

T.phase('② mid 來等 B');
ready(mid); schedule(); assert.equal(cur, mid);
mid.on = B;
st('pon', 'main 啟動 mid（6）。它比 low 重要，搶走 CPU 去拿 B。B 有主人，mid 先記下 <code>mutex_pended_on</code>。', {
  short: 'mid 要 B', simple: '有人在用，先記下自己在等哪一把。',
  hl: { r: ['b.own'], w: ['mid.on'], active: ['m-b'], focus: ['mid.on'] } });
reprio(low, Math.min(mid.prio, low.prio));
st('boost', `<code>new_prio_for_inheritance(6, 8)</code> 取較重要的 6，<code>adjust_owner_prio</code> 把 low 改成 ${low.prio}。`, {
  short: 'low 升到 6', simple: '讓拿鎖的人暫時和等他的人一樣重要。',
  hl: { w: ['low.prio'], active: ['boostm'], focus: ['low.prio'] },
  deep: '已經 ready 的執行緒要先從 ready queue 拿出、改值、再放回，排序位置才會跟著變。',
  cite: ['zephyr/kernel/sched.c', 'need_sched = z_is_thread_ready(thread);'] });
unready(mid); enq(B, mid); schedule(); assert.equal(cur, low);
st('pend', '<code>z_pend_curr</code> 把 mid 放進 B 的 <code>wait_q</code>。CPU 回到 low。', {
  short: 'mid 睡著', simple: '排進隊伍睡覺，把處理器還給拿鎖的人。',
  hl: { w: ['b.wq', 'rq.cur', 'rq.rdy'], active: ['m-b'], focus: ['b.wq'] } });

T.phase('③ high 來等 A');
ready(high); schedule(); high.on = A;
st('pon', 'high（4）啟動，搶走 CPU 去拿 A。A 的主人是 low。', {
  short: 'high 要 A', simple: '更重要的人也來了，等的是另一把鎖。',
  hl: { r: ['a.own'], w: ['high.on'], active: ['h-a'], focus: ['high.on'] } });
st('bp', `目前 low 是 ${low.prio}，high 是 ${high.prio}。<code>boost_prio</code> 取 ${Math.min(low.prio, high.prio)}。`, {
  short: '算出要升到多少', simple: '兩個人比一比，取比較重要的那個數字。',
  hl: { r: ['low.prio', 'high.prio'], focus: ['low.prio'] },
  ask: 'low 現在是 6（因為 mid）。high 來等之後，low 會變成多少？', answer: '4。取 high（4）和 low 目前值（6）之中較重要的。' });
reprio(low, Math.min(high.prio, low.prio));
st('set', `<code>z_thread_prio_set</code> 把 low 改成 ${low.prio}。`, {
  short: 'low 升到 4', simple: '拿鎖的人升高到和最重要的等待者一樣。', hl: { w: ['low.prio', 'rq.rdy'], active: ['boost'], focus: ['low.prio'] } });
unready(high); enq(A, high); schedule(); assert.equal(cur, low);
st('pend', 'high 排進 A 的 <code>wait_q</code> 睡著，CPU 回到 low。low 以優先級 4 繼續做事。', {
  short: 'high 睡著', simple: '重要的人睡下去，拿鎖的人用借來的重要程度繼續做。',
  hl: { w: ['a.wq', 'rq.cur', 'rq.rdy'], active: ['h-a'], focus: ['a.wq'] } });
check('two before a', { prio: low.prio, orig: low.orig, 'held a,b': '1,1', 'head a is high': +(A.wq[0] === high), 'head b is mid': +(B.wq[0] === mid) });

T.phase('④ low 放掉 A');
low.held = low.held.filter((m) => m !== A);
st('rm', 'low 呼叫 <code>k_mutex_unlock(&amp;mutex_a)</code>。先把 A 從 <code>held_mutexes</code> 拿掉。', {
  short: '把 A 從清單拿掉', simple: '要放掉的鎖先從清單劃掉。', hl: { w: ['low.held'], active: ['l-a'], focus: ['low.held'] } });
let p = low.orig;
st('floor', `重新計算時，以原本的值 ${p} 當底。`, {
  short: '從原本的值算起', simple: '重新算，先假設自己回到原本的重要程度。',
  hl: { r: ['low.orig'], focus: ['low.orig'] } });
st('head', `清單上只剩 B。看 B 的排頭：${B.wq[0].name}（${B.wq[0].prio}）。`, {
  short: '看 B 的排頭', simple: '看看手上剩下的鎖，有誰在等。', hl: { r: ['b.wq', 'mid.prio'], focus: ['b.wq'] } });
p = floorPrio(low);
st('best', `${p} 比底值重要，取 ${p}。`, {
  short: '取最重要的', simple: '取剩下的等待者之中最重要的那個。',
  hl: { r: ['mid.prio'], focus: ['mid.prio'] },
  ask: 'low 放掉 A 之後，優先級是 4、6 還是 8？', answer: `${p}。B 還有 mid（6）在等，而 A 已經不在清單上。` });
reprio(low, p);
st('apply', `套用：low 從 4 退到 ${low.prio}。`, {
  short: 'low 退到 6', simple: '只退一部分，因為另一把鎖還有人在等。', hl: { w: ['low.prio'], focus: ['low.prio'] } });
const nh = A.wq.shift();
A.owner = nh;
st('own', '取出 A 的排頭 high，直接把 <code>owner</code> 寫成它。', {
  short: 'A 換主人', simple: '鎖直接交給隊伍最前面的人，中間沒有空檔。',
  hl: { w: ['a.own', 'a.wq'], active: ['give-h'], focus: ['a.own'] } });
if (!nh.held.length) nh.orig = nh.prio; nh.held.push(A); nh.on = null;
st('give', 'high 手上原本沒有鎖，記下它的 <code>orig_prio</code>，把 A 掛進它的清單，清掉 <code>mutex_pended_on</code>。', {
  short: '幫 high 補記錄', simple: '替新主人補好他的清單和紀錄。', hl: { w: ['high.on'], focus: ['high.on'] } });
ready(nh); schedule(); assert.equal(cur, high);
st('rdy', 'high 回到 ready queue。它是 4，low 是 6，high 立刻搶走 CPU。', {
  short: 'high 先跑', simple: '新主人醒來，馬上換他執行。', hl: { w: ['rq.cur', 'rq.rdy'], focus: ['rq'] } });
// high 解開 A、結束
A.owner = null; A.cnt = 0; high.held = []; unready(high); schedule(); assert.equal(cur, low);
assert.equal(low.prio, 6);
check('two before b', { prio: low.prio, 'held b only': 1 });

T.phase('⑤ low 放掉 B');
low.held = [];
st('rm', 'high 解開 A 後結束，low 繼續執行，再呼叫 <code>k_mutex_unlock(&amp;mutex_b)</code>。清單空了。', {
  short: '清單空了', simple: '最後一把鎖也劃掉，清單是空的。', hl: { w: ['low.held', 'a.own', 'a.cnt', 'rq.cur'], active: ['l-b'], focus: ['low.held'] } });
p = floorPrio(low); assert.equal(p, 8); reprio(low, p);
st('apply', `沒有鎖可掃，結果就是底值 ${p}。`, {
  short: 'low 回到 8', simple: '沒有人在等了，回到原本的重要程度。', hl: { w: ['low.prio'], focus: ['low.prio'] } });
const nm2 = B.wq.shift(); B.owner = nm2; nm2.held.push(B); nm2.on = null; ready(nm2); schedule();
assert.equal(cur, mid);
st('rdy', 'B 交給 mid，mid（6）比 low（8）重要，換 mid 執行。', {
  short: 'B 交給 mid', simple: '第二把鎖交給等它的人，換他執行。',
  hl: { w: ['b.own', 'b.wq', 'mid.on', 'rq.cur', 'rq.rdy'], active: ['give-m'], focus: ['b.own'] },
  deep: '範例輸出 <code>pi_two: both=4 after_a=6 after_b=8</code>。' });
T.emit(__dirname + '/pi-detail.html');
