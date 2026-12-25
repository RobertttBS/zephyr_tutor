// detail：z_pend_curr 與 z_sched_wake 逐行改了什麼。狀態由下面的 port 算出，關鍵點和 verify/ch07-lab.expected 比對，不一致就失敗。
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch7 細看：從 ready queue 走到 wait queue，再走回來',
  gist: '等待就是把自己從能跑的隊伍搬到等待的隊伍，叫醒就是把排頭搬回來，並寫好回傳值。',
  variant: 'B10：qemu_cortex_m3 / 本 repo 的 apps/lab，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-lab/zephyr/.config 灰化（WAITQ_SIMPLE=y、單核）',
  scale: '不是縮小版：執行緒、優先級和順序都是 apps/lab 的 lab_wait_queue 與 lab_wait_timeout。只畫出 ready queue 的第 16～23 格，其他格都是空的。',
  notes: [
    '狀態由本頁的 JavaScript port 執行 add_to_waitq_locked、z_priq_simple_add、arch_swap、z_sched_wake、z_sched_wake_thread_locked 算出。',
    '產生頁面時會和 verify/ch07-lab.expected（GDB 實測）比對 6 個時間點，不一致就產生失敗。',
    '第 ⑤ 段把 low 改成優先級 5；輸出 order=LH 已用暫存副本實際執行確認。',
    '不涵蓋：多核、CONFIG_WAITQ_SCALABLE、執行緒在等待中被 abort。',
    '文字詳解見連載第 4、5、6 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});

const SCH = 'zephyr/kernel/sched.c', SEM = 'zephyr/kernel/sem.c', KSH = 'zephyr/kernel/include/ksched.h';
T.fn('take', { file: SEM, name: 'z_impl_k_sem_take()', start: 149 })
 .fn('pend', { file: SCH, name: 'z_pend_curr()', start: 348 })
 .fn('addq', { file: SCH, name: 'add_to_waitq_locked()', start: 263 })
 .fn('sadd', { file: 'zephyr/kernel/include/priority_q.h', name: 'z_priq_simple_add()', start: 114 })
 .fn('swap', { file: 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h', name: 'arch_swap()', start: 84 })
 .fn('give', { file: SEM, name: 'z_impl_k_sem_give()', start: 116 })
 .fn('unp', { file: KSH, name: 'unpend_thread_no_timeout()', start: 302 })
 .fn('wake', { file: KSH, name: 'z_sched_wake()', start: 368 })
 .fn('res', { file: SCH, name: 'reschedule()', start: 229 })
 .fn('tout', { file: SCH, name: 'z_thread_timeout()', start: 328 })
 .fn('wkl', { file: SCH, name: 'z_sched_wake_thread_locked()', start: 310 });

T.anchors({
  'take.cnt': ['take', 161, 'if (likely(sem->count > 0U)) {'],
  'take.pend': ['take', 176, 'ret = z_pend_curr(lock, key, &sem->wait_q, timeout);'],
  'pend.lock': ['pend', 375, '(void) z_sched_spinlock_lock();'],
  'pend.pend': ['pend', 376, 'pend_locked(_current, wait_q, timeout);'],
  'pend.rel': ['pend', 377, 'k_spin_release(lock);'],
  'addq.un': ['addq', 268, 'unready_thread(thread);'],
  'addq.st': ['addq', 269, 'z_mark_thread_as_pending(thread);'],
  'addq.on': ['addq', 274, 'thread->base.pended_on = wait_q;'],
  'sadd.ins': ['sadd', 120, 'sys_dlist_insert(&t->base.qnode_dlist, &thread->base.qnode_dlist);'],
  'sadd.app': ['sadd', 125, 'sys_dlist_append(pq, &thread->base.qnode_dlist);'],
  'swap.ret': ['swap', 88, '_current->arch.swap_return_value = -EAGAIN;'],
  'swap.ul': ['swap', 98, 'irq_unlock(0);'],
  'swap.rv': ['swap', 110, 'return _current->arch.swap_return_value;'],
  'give.w': ['give', 124, 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {'],
  'unp.rm': ['unp', 304, '_priq_wait_remove(&pended_on_thread(thread)->waitq, thread);'],
  'unp.st': ['unp', 305, 'z_mark_thread_as_not_pending(thread);'],
  'wake.ret': ['wake', 376, 'z_thread_return_value_set_with_data(thread,'],
  'wake.rdy': ['wake', 379, 'z_sched_ready_locked(thread);'],
  'res.un': ['res', 235, 'k_spin_unlock(lock, key);'],
  'tout.wk': ['tout', 342, 'z_sched_wake_thread_locked(thread);'],
  'wkl.rdy': ['wkl', 321, 'ready_thread(thread);'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '值由本頁的 port 算出。實線外框 = 這一步寫入，虛線 = 讀取。有變但沒有外框的格子，是兩步之間別的程式改的。swap_return_value 的 — 表示這次等待還沒寫。執行緒那一欄的值是 thread_state。' })
 .panel({ id: 'ds', type: 'ds', title: '兩個隊伍', legend: 'lab_sem.wait_q 的排頭在左。ready queue 只畫第 16～23 格（格號 = 優先級 + 16）。' });

// ── port ──────────────────────────────────────────────
const QUEUED = 0x80, PENDING = 0x02, SLEEPING = 0x04, DEAD = 0x08, EAGAIN = 11;
const mkThr = (name, prio, state) => ({ name, prio, state, ret: null, on: false, to: false });
const t = { main: mkThr('main', 0, SLEEPING), high: mkThr('high', 5, SLEEPING), low: mkThr('low', 6, 0), idle: mkThr('idle', 15, 0) };
const s = { rq: Array.from({ length: 32 }, () => []), wq: [], count: 0, cur: t.idle, cache: t.idle, bp: 0, ipsr: 0, w: t.low };
const bitmask = () => s.rq.reduce((m, q, i) => (q.length ? (m | (1 << i)) >>> 0 : m), 0);
const best = () => (s.rq.find((q) => q.length) || [t.idle])[0];
const updCache = () => { s.cache = best(); };                       // main 以外沒有 cooperative 執行緒，should_preempt 一律放行
const locked = () => assert.equal(s.bp, 0x20, '改隊伍時 BASEPRI 必須是 0x20');
const ready = (x) => { locked(); x.state |= QUEUED; s.rq[x.prio + 16].push(x); updCache(); };
const unready = (x) => { locked(); x.state &= ~QUEUED; s.rq[x.prio + 16] = s.rq[x.prio + 16].filter((y) => y !== x); updCache(); };
const prioCmp = (a, b) => b.prio - a.prio;                          // z_sched_prio_cmp：> 0 表示 a 比 b 重要
function simpleAdd(x) {                                             // z_priq_simple_add
  locked();
  for (let i = 0; i < s.wq.length; i++) if (prioCmp(x, s.wq[i]) > 0) { s.wq.splice(i, 0, x); return 'insert'; }
  s.wq.push(x); return 'append';
}
const unpend = (x) => { locked(); s.wq = s.wq.filter((y) => y !== x); };
const run = (x) => { s.cur = x; };
const between = (f) => { const bp = s.bp; s.bp = 0x20; f(); s.bp = bp; };   // 兩步之間別的程式改隊伍，一樣是上鎖後才改

// ── 和 GDB 實測比對 ─────────────────────────────────────
const exp = fs.readFileSync(path.join(__dirname, '../../verify/ch07-lab.expected'), 'utf8');
function check(line, got) {
  const l = exp.split('\n').find((x) => x.startsWith('ch7 ' + line + ':'));
  assert(l, 'expected 檔沒有這一行：' + line);
  for (const [k, v] of Object.entries(got)) assert(l.includes(`${k}=${v}`), `${line}：port 算出 ${k}=${v}，GDB 是「${l}」`);
}

// ── snapshot ──────────────────────────────────────────
const hex = (x) => '0x' + (x >>> 0).toString(16);
const nm = (q) => (q.length ? q.map((x) => x.name).join(' → ') : '空');
const stTxt = (x) => hex(x.state) + ({ 0x80: ' QUEUED', 0x02: ' PENDING', 0x04: ' SLEEPING', 0x08: ' DEAD' }[x.state] || '');
let evt = '', pendV = '', wakeV = '';
function snap(hl = {}) {
  const raw = {
    'thr.main': stTxt(t.main), 'thr.hi': stTxt(t.high), 'thr.lo': stTxt(t.low) + (t.low.prio === 6 ? '' : ` prio=${t.low.prio}`), 'thr.idle': '—',
    evt, pend: pendV || '—', wake: wakeV || '—', 'cpu.bp': hex(s.bp), 'cpu.ipsr': String(s.ipsr),
    'sem.wq': nm(s.wq), 'sem.cnt': String(s.count),
    'wtr.ret': `${s.w.name}: ${s.w.ret === null ? '—' : s.w.ret}`, 'wtr.on': s.w.on ? '&lab_sem.wait_q' : 'NULL', 'wtr.to': s.w.to ? '計時中' : '沒有登記',
    'runq.q16': nm(s.rq[16]), 'runq.q21': nm(s.rq[21]), 'runq.q22': nm(s.rq[22]), 'runq.bm': hex(bitmask()),
    'kern.cur': s.cur.name, 'kern.cache': s.cache.name,
  };
  const values = {};
  for (const [k, v] of Object.entries(raw)) values[k] = (hl.w || []).includes(k) ? [v, 'hw'] : (hl.r || []).includes(k) ? [v, 'hr'] : v;
  const wcells = [0, 1, 2].map((i) => (s.wq[i] ? [`${s.wq[i].name} (${s.wq[i].prio})`, (hl.wc === s.wq[i].name ? 'need hw' : 'need')] : null));
  const rcells = Array.from({ length: 8 }, (_, k) => { const q = s.rq[16 + k]; return q.length ? [nm(q), (q.some((x) => x.name === hl.rc) ? 'good hw' : 'good')] : null; });
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items: [
      { id: 'wq', shape: 'array', label: 'lab_sem.wait_q', cells: wcells, index: false, ptrs: s.wq.length ? { head: 0, tail: s.wq.length - 1 } : {} },
      { id: 'rq', shape: 'array', label: 'ready queue', cells: rcells, index: Array.from({ length: 8 }, (_, k) => String(16 + k)) },
    ] },
  };
}
function st(anchor, text, o = {}) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

// ── ① low 先等 ───────────────────────────────────────
T.phase('① low 先等：隊伍原本是空的');
between(() => ready(t.low)); run(t.low);
evt = 'low：k_sem_take(K_FOREVER)'; pendV = 'k_sem_take'; s.bp = 0x20;
st('take.cnt', 'low（優先級 6）呼叫 <code>k_sem_take</code>：先 <code>k_spin_lock</code> 關中斷，再檢查 <code>count</code>。現在是 0，不能直接拿走。', {
  short: 'low：count 是 0', simple: '先把門關上，再檢查還有沒有名額；沒有，所以要等。',
  hl: { r: ['sem.cnt'], w: ['cpu.bp'], active: ['p-cnt'], focus: ['sem.cnt'] },
});
pendV = 'z_pend_curr';
st('pend.lock', '帶著鎖進入 <code>z_pend_curr</code>，再拿排程器的鎖。單核時這只是再關一次中斷，BASEPRI 仍是 <code>0x20</code>。', {
  short: 'low：換成排程器的鎖', simple: '門一直關著，換成另一把鑰匙。',
  hl: { r: ['cpu.bp'], focus: ['cpu.bp'] },
});
const bm0 = hex(bitmask()); unready(t.low);
st('addq.un', `<code>unready_thread</code> 把 low 從 ready queue 拿掉：第 22 格空了，bitmask 從 <code>${bm0}</code> 變成 <code>${hex(bitmask())}</code>，cache 改成 ${s.cache.name}。low 的程式還在跑，current 沒變。`, {
  short: 'low 離開 ready queue', simple: '把自己從能跑的隊伍裡拿掉，但手上的程式還沒停。',
  hl: { w: ['thr.lo', 'runq.q22', 'runq.bm', 'kern.cache'], active: ['p-bm'], focus: ['runq'] },
});
t.low.state |= PENDING;
st('addq.st', `狀態標成 PENDING：<code>${hex(t.low.state)}</code>。`, {
  short: 'low 標成等待中', simple: '在自己身上貼一張「等待中」的標籤。',
  hl: { w: ['thr.lo'], focus: ['thr.lo'] },
});
t.low.on = true; let how = simpleAdd(t.low); assert.equal(how, 'append');
st('sadd.app', '<code>pended_on</code> 記下在等 <code>lab_sem.wait_q</code>。隊伍是空的，沒有人可以比較，直接接在尾端。', {
  short: 'low 排進隊伍', simple: '隊伍沒有人，直接站到第一個。',
  hl: { w: ['sem.wq', 'wtr.on'], active: ['p-wq', 'p-on'], focus: ['sem.wq'], wc: 'low' },
  deep: '接上去用的是 <code>base.qnode_dlist</code>，和剛才接 ready queue 的是同一個節點。',
});
pendV = 'arch_swap'; t.low.ret = -EAGAIN;
st('swap.ret', `<code>k_spin_release</code> 在單核沒有動作，接著進入 <code>arch_swap</code>：先把回傳值寫成 ${t.low.ret}（<code>-EAGAIN</code>）。只有真的被叫醒，才會有人把它改掉。`, {
  short: 'low 預先寫 -11', simple: '睡著之前先寫好答案「失敗」，等別人來改。',
  hl: { w: ['wtr.ret'], active: ['p-ret'], focus: ['wtr.ret'] },
});
s.bp = 0; run(s.cache);
st('swap.ul', `先掛起 PendSV，再 <code>irq_unlock(0)</code>：BASEPRI 回到 0，PendSV 進來換人。沒有人能跑，換成 ${s.cur.name}。`, {
  short: 'low 睡著', simple: '全部安排好了才打開門，同時換別人上場。',
  hl: { w: ['cpu.bp', 'kern.cur'], focus: ['kern.cur', 'cpu.bp'] },
});

// ── ② high 後到 ──────────────────────────────────────
T.phase('② high 後到：插到 low 前面');
t.high.state = 0; between(() => ready(t.high)); run(t.high); s.w = t.high; s.bp = 0x20;
evt = 'high：k_sem_take(K_FOREVER)'; pendV = 'z_pend_curr';
check('z_pend_curr', { basepri: hex(s.bp), 'high state': hex(t.high.state), bitmask: hex(bitmask()) });
st('take.pend', `main 睡醒後啟動 high（優先級 5），high 也來等。進入 <code>z_pend_curr</code> 時中斷關著，high 還在 ready queue：狀態 <code>${hex(t.high.state)}</code>、bitmask <code>${hex(bitmask())}</code>。`, {
  short: 'high 進入等待', simple: '第二個人也來了，一樣關著門走進來。',
  hl: { r: ['thr.hi', 'cpu.bp', 'runq.bm'], focus: ['pend'], rc: 'high' },
  deep: '這三個值和 GDB 在 <code>z_pend_curr</code> 開頭讀到的相同。',
});
unready(t.high); t.high.state |= PENDING; t.high.on = true;
st('addq.on', `和 low 一樣：離開 ready queue（bitmask <code>${hex(bitmask())}</code>）、狀態 <code>${hex(t.high.state)}</code>、記下在等誰。`, {
  short: 'high 離開 ready queue', simple: '把自己從能跑的隊伍裡拿掉，貼上「等待中」。',
  hl: { w: ['thr.hi', 'runq.q21', 'runq.bm', 'kern.cache', 'wtr.on'], active: ['p-bm', 'p-on'], focus: ['thr.hi'] },
});
how = simpleAdd(t.high); assert.equal(how, 'insert');
st('sadd.ins', `<code>z_priq_simple_add</code> 從排頭開始比：5 比 6 重要，所以插在 low <b>前面</b>。隊伍變成 ${nm(s.wq)}。`, {
  short: 'high 插到前面', simple: '比較重要的人後到，也排在前面。',
  hl: { w: ['sem.wq'], active: ['p-wq'], focus: ['sem.wq'], wc: 'high' },
  ask: 'low 已經在等，high（優先級 5）才來。它會排在哪裡？',
  answer: '排在最前面：<code>z_sched_prio_cmp(high, low)</code> 大於 0，一比就成立，插在 low 前面。',
});
pendV = 'arch_swap'; t.high.ret = -EAGAIN; s.bp = 0; run(s.cache);
check('PendSV', { basepri: hex(s.bp), 'high state': hex(t.high.state), bitmask: hex(bitmask()) });
st('swap.ul', '寫好 -11、打開中斷、換人。從這一刻起 ISR 才進得來，而 high 已經在隊伍裡，所以之後的 give 都找得到它。', {
  short: 'high 睡著', simple: '全部安排好了才打開門，同時換別人上場。',
  hl: { w: ['wtr.ret', 'cpu.bp', 'kern.cur'], active: ['p-ret'], focus: ['cpu.bp', 'sem.wq'] },
  ask: '如果有一個 ISR 剛好在等中斷打開，並且會呼叫 k_sem_give，它找得到 high 嗎？',
  answer: '找得到：BASEPRI 變回 0 的時候，隊伍已經是 high → low。GDB 手動掛起 SysTick 驗證過（<code>verify/ch07-wait.gdb</code>）。',
});

// ── ③ main give ─────────────────────────────────────
T.phase('③ main 呼叫兩次 give');
t.main.state = 0; between(() => ready(t.main)); run(t.main); pendV = ''; wakeV = 'k_sem_give'; evt = 'main：k_sem_give'; s.bp = 0x20;
check('before give', { count: s.count, 'high swap_ret': t.high.ret });
st('give.w', `main 醒來，呼叫 <code>k_sem_give</code>。隊伍裡有人，所以走 <code>z_sched_wake</code>，不加 <code>count</code>。`, {
  short: 'main 呼叫 give', simple: '有人在等，名額直接給他，不放回架上。',
  hl: { r: ['sem.wq', 'sem.cnt'], w: ['cpu.bp'], active: ['w-wq'], focus: ['wake', 'sem.cnt'] },
});
wakeV = 'z_sched_wake'; let x = s.wq[0]; unpend(x);
st('unp.rm', `取出排頭 ${x.name}，隊伍剩下 ${nm(s.wq)}。只看排頭，不用搜尋。`, {
  short: '取出排頭 high', simple: '排頭就是最重要的人，直接請他出來。',
  hl: { w: ['sem.wq'], active: ['w-wq'], focus: ['sem.wq'], wc: 'low' },
});
x.state &= ~PENDING; x.on = false;
st('unp.st', `撕掉 PENDING，<code>pended_on</code> 清成 NULL。這一瞬間 ${x.name} 的狀態是 <code>${hex(x.state)}</code>，兩個隊伍都不在；中斷關著，所以沒有人看得到。`, {
  short: '清掉 PENDING', simple: '撕掉「等待中」的標籤。',
  hl: { w: ['thr.hi', 'wtr.on'], active: ['w-on'], focus: ['thr.hi'] },
});
x.ret = 0;
st('wake.ret', '把回傳值從 -11 改成 0。這就是告訴 high「你是被叫醒的，不是等太久」。', {
  short: '回傳值改成 0', simple: '把預先寫好的「失敗」改成「成功」。',
  hl: { w: ['wtr.ret'], active: ['w-ret'], focus: ['wtr.ret'] },
});
ready(x);
check('after 1st give', { 'high state': hex(x.state), count: s.count, bitmask: hex(bitmask()) });
st('wake.rdy', `放回 ready queue：狀態 <code>${hex(x.state)}</code>，bitmask <code>${hex(bitmask())}</code>（main 在第 16 格、high 在第 21 格）。<code>count</code> 仍是 ${s.count}。`, {
  short: 'high 回到 ready queue', simple: '把他搬回能跑的隊伍，等著被選上。',
  hl: { w: ['thr.hi', 'runq.q21', 'runq.bm'], active: ['w-bm'], focus: ['runq'], rc: 'high' },
  ask: 'high 被叫醒後，count 是多少？',
  answer: `${s.count}：give 走的是「有人在等」那條路，從頭到尾沒有碰 count。GDB 讀到的也是 0。`,
});
wakeV = 'z_reschedule'; s.bp = 0; assert.equal(s.cache, s.cur);
st('res.un', `<code>z_reschedule</code> 比較 cache 和 current：都是 ${s.cache.name}（優先級 0 比 5 重要）。不換人，只解鎖。`, {
  short: '不換人', simple: '叫醒了，但現在做事的人更重要，所以他先繼續。',
  hl: { r: ['kern.cur', 'kern.cache'], w: ['cpu.bp'], focus: ['kern'] },
});
s.bp = 0x20; x = s.wq[0]; s.w = x; unpend(x); x.state &= ~PENDING; x.on = false; x.ret = 0; ready(x); wakeV = 'z_sched_wake'; evt = 'main：第二次 k_sem_give';
st('wake.rdy', `第二次 give 重做一遍：再關中斷，這次的排頭是 ${x.name}。隊伍空了，bitmask = <code>${hex(bitmask())}</code>。`, {
  short: '第二次 give：low', simple: '同樣的步驟再做一次，輪到第二個人。',
  hl: { w: ['cpu.bp', 'sem.wq', 'thr.lo', 'wtr.ret', 'wtr.on', 'runq.q22', 'runq.bm'], active: ['w-wq', 'w-bm'], focus: ['thr.lo'], rc: 'low' },
});
unready(t.main); t.main.state = SLEEPING; s.bp = 0; run(s.cache); s.w = t.high; wakeV = ''; evt = 'main：k_msleep(20)'; pendV = 'arch_swap 返回';
st('swap.rv', `main 解鎖後去睡，輪到 ${s.cur.name}。BASEPRI 還原成 high 自己存的 0。它從 <code>arch_swap</code> 的最後一行繼續，讀到 ${t.high.ret}，<code>k_sem_take</code> 就回傳 0。`, {
  short: 'high 醒來', simple: '從睡著的地方接著做，看到答案是「成功」。',
  hl: { r: ['wtr.ret'], active: [], focus: ['kern.cur', 'wtr.ret'] },
  deep: '接著 high 結束，再輪到 low。序列埠印出 <code>wait_queue: order=HL ret=0,0</code>。',
});

// ── ④ 逾時 ────────────────────────────────────────────
T.phase('④ main 等 20 ms：沒有人叫醒');
between(() => { for (const y of [t.high, t.low]) { unready(y); y.state = DEAD; } t.main.state = 0; ready(t.main); }); run(t.main); s.w = t.main; s.bp = 0x20;
unready(t.main); t.main.state |= PENDING; t.main.on = true; simpleAdd(t.main); t.main.to = true;
evt = 'main：k_sem_take(K_MSEC(20))'; pendV = 'z_pend_curr';
st('pend.pend', 'high 和 low 都結束了。main 自己來等，這次只願意等 20 ms，所以 <code>pend_locked</code> 除了排隊，還<b>登記一個逾時</b>。', {
  short: 'main 登記逾時', simple: '排隊的同時設好鬧鐘。',
  hl: { w: ['sem.wq', 'thr.main', 'wtr.on', 'wtr.to', 'cpu.bp', 'runq.bm', 'kern.cache'], active: ['p-wq', 'p-to'], focus: ['wtr.to'], wc: 'main' },
  cite: ['zephyr/kernel/include/timeout_q.h', 'return z_add_timeout(&thread->base.timeout, z_thread_timeout, ticks);'],
});
pendV = 'arch_swap'; t.main.ret = -EAGAIN; s.bp = 0; run(s.cache);
st('swap.ul', `和前兩次一樣：寫好 ${t.main.ret}、打開中斷、換成 ${s.cur.name}。`, {
  short: 'main 睡著', simple: '寫好答案「失敗」，打開門，換別人上場。',
  hl: { w: ['wtr.ret', 'cpu.bp', 'kern.cur'], active: ['p-ret'], focus: ['wtr.ret'] },
});
pendV = ''; wakeV = 'z_thread_timeout'; evt = 'SysTick：逾時到了'; s.ipsr = 15; t.main.to = false; s.bp = 0x20;
check('timeout', { ipsr: s.ipsr, 'main state': hex(t.main.state), swap_ret: t.main.ret });
st('tout.wk', `沒有人 give。時間到了，SysTick（IPSR = ${s.ipsr}）呼叫 <code>z_thread_timeout</code>，先關中斷再改隊伍。main 還在隊伍裡，回傳值是 ${t.main.ret}。`, {
  short: '鬧鐘響了', simple: '沒有人來叫，鬧鐘自己響了。',
  hl: { r: ['wtr.ret', 'thr.main'], w: ['cpu.ipsr', 'cpu.bp', 'wtr.to'], active: [], focus: ['wake', 'cpu.ipsr'] },
});
unpend(t.main); t.main.state &= ~PENDING; t.main.on = false; ready(t.main);
check('timeout done', { 'main state': hex(t.main.state), waiters: s.wq.length });
st('wkl.rdy', `<code>z_sched_wake_thread_locked</code> 一樣把 main 移出隊伍、放回 ready queue。但它<b>沒有寫回傳值</b>，所以仍是 ${t.main.ret}。`, {
  short: '放回，不改回傳值', simple: '一樣搬回能跑的隊伍，但答案還是「失敗」。',
  hl: { w: ['sem.wq', 'thr.main', 'wtr.on', 'runq.q16', 'runq.bm', 'kern.cache'], r: ['wtr.ret'], active: ['w-wq', 'w-bm'], focus: ['wtr.ret'], rc: 'main' },
  ask: '逾時醒來的執行緒，k_sem_take 會回傳什麼？誰寫的？',
  answer: `${t.main.ret}（<code>-EAGAIN</code>）：睡前 <code>arch_swap</code> 就寫好了，逾時的路徑沒有改它。序列埠印出 <code>wait_timeout: ret=-11</code>。`,
});

// ── ⑤ 換一個輸入 ──────────────────────────────────────
T.phase('⑤ 換一個輸入：low 也是優先級 5');
unready(t.main); t.main.state = SLEEPING; s.ipsr = 0; s.bp = 0x20; wakeV = ''; pendV = 'z_pend_curr'; evt = '（改過的 app）high 後到';
t.low.prio = 5; for (const y of [t.low, t.high]) { y.state = PENDING; y.on = true; }
t.low.ret = -EAGAIN; t.high.ret = null;                             // high 還在排隊，還沒走到 arch_swap
simpleAdd(t.low); how = simpleAdd(t.high); assert.equal(how, 'append'); s.w = t.high; run(t.high);
st('sadd.app', `把 low 的優先級也改成 5，重來一次。左欄的 6 是原本的值。high 後到，比較結果是 0，不大於 0，所以接在<b>尾端</b>：${nm(s.wq)}。`, {
  short: '同優先級：接在尾端', simple: '一樣重要的人，先到先排。',
  hl: { w: ['sem.wq'], active: ['p-wq'], focus: ['sem.wq'], wc: 'high' },
  ask: '兩個人都是優先級 5，low 先等。誰先被叫醒？',
  answer: 'low：同優先級不會插隊。實際執行改過的 app，印出 <code>wait_queue: order=LH ret=0,0</code>。',
});

T.emit(__dirname + '/pend-wake.html');
