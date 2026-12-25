// detail：叫醒到換人之間，pending_ipi、ready_q、current、switch_handle 逐步怎麼變。
// 狀態由本頁的 JavaScript port 算出，關鍵點和 verify/ch14-wake.expected（GDB 實測）比對，不一致就失敗。
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch14 細看：清單、位元圖與換人交接',
  gist: '一顆處理器把人排進清單並記下要敲誰，另一顆自己把他拿下來換上場，再把原本那位收好放回去。',
  variant: 'B17：qemu_cortex_a53 雙核 / 本 repo 的 apps/smp，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-smp-app/zephyr/.config 灰化（SMP=y、IPI_OPTIMIZE 沒開、SCHED_SIMPLE=y）',
  scale: '不是縮小版：執行緒和優先級就是 apps/smp 的 waker（1）、high（5）、low（10）。ready_q 只畫這三個之中在裡面的。',
  model: 'CPU 之間的交錯依 verify/ch14-wake 的一次實際執行順序排列；硬體 SGI 的傳遞當作立即送達。',
  notes: [
    '狀態由本頁的 port 執行 ready_thread、flag_ipi、signal_pending_ipi、next_up、z_get_next_switch_handle 算出。',
    '產生頁面時和 verify/ch14-wake.expected 比對，不一致就產生失敗。',
    '不涵蓋：idle CPU reservation（IPI_OPTIMIZE_IDLE）、metairq、時間切片計時器、FPU。',
    '文字詳解見 codestory/14-smp/ 第 4、5 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});

const Z = 'zephyr/';
T.fn('ready', { file: Z + 'kernel/sched.c', name: 'ready_thread()', start: 101 })
 .fn('mask', { file: Z + 'kernel/smp/ipi.c', name: 'ipi_mask_create()', start: 138 })
 .fn('flag', { file: Z + 'kernel/smp/ipi.c', name: 'flag_ipi()', start: 128 })
 .fn('sig', { file: Z + 'kernel/smp/ipi.c', name: 'signal_pending_ipi()', start: 223 })
 .fn('next', { file: Z + 'kernel/smp/sched_smp.c', name: 'next_up()', start: 39 })
 .fn('handle', { file: Z + 'kernel/smp/sched_smp.c', name: 'z_get_next_switch_handle()', start: 144 })
 .fn('sw', { file: Z + 'arch/arm64/core/switch.S', name: 'z_arm64_context_switch', start: 26, end: 160 });
T.anchors({
  'ready.q': ['ready', 113, 'queue_thread(thread);'],
  'mask.all': ['mask', 141, 'return (CONFIG_MP_MAX_NUM_CPUS > 1) ? IPI_ALL_CPUS_MASK : 0;'],
  'flag.or': ['flag', 132, 'atomic_or(&_kernel.pending_ipi, (atomic_val_t)ipi_mask);'],
  'sig.and': ['sig', 245, 'cpu_bitmap = (uint32_t)atomic_and(&_kernel.pending_ipi,'],
  'sig.clr': ['sig', 247, 'cpu_bitmap &= ~self_bit;'],
  'next.best': ['next', 54, 'struct k_thread *thread = runq_best();'],
  'next.pre': ['next', 84, 'if (!should_preempt(thread, _current_cpu->swap_ok)) {'],
  'next.deq': ['next', 119, 'dequeue_thread(thread);'],
  'handle.cur': ['handle', 169, 'z_sched_set_current(new_thread);'],
  'handle.add': ['handle', 195, 'runq_add(old_thread);'],
  'handle.sig': ['handle', 206, 'signal_pending_ipi();'],
  'sw.save': ['sw', 40, 'stp	x19, x20, [x1, #_thread_offset_to_callee_saved_x19_x20]'],
  'sw.pub': ['sw', 99, '#___thread_t_switch_handle_OFFSET]'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT, legend: '值由本頁的 port 算出。' })
 .panel({ id: 'ds', type: 'ds', title: '共用清單與位元圖', legend: 'ready_q 的排頭在左。pending_ipi 的格子是位元：左邊 bit 1（CPU1），右邊 bit 0（CPU0）。' })
 .panel({ id: 'vars', type: 'kv', title: '每個 CPU 的區域變數' });

// ── port ─────────────────────────────────────────────
const QUEUED = 0x80, PENDING = 0x02;
const thr = (name, prio, state) => ({ name, prio, state, handle: 'running' });
const waker = thr('waker', 1, 0), low = thr('low', 10, 0), high = thr('high', 5, PENDING);
high.handle = '已存好';
const k = { ipi: 0, rq: [], cur: [low, waker], wq: [high], sgi: [] };
const loc = {};
const BIT = (n) => 1 << n;
const runqAdd = (t) => { k.rq.push(t); k.rq.sort((a, b) => a.prio - b.prio); };
const runqRemove = (t) => { k.rq = k.rq.filter((x) => x !== t); };
function signalPending(self) {                    // signal_pending_ipi()
  const selfBit = BIT(self), old = k.ipi;
  k.ipi &= selfBit;
  return { old, bitmap: old & ~selfBit };
}

const exp = fs.readFileSync(path.join(__dirname, '../../verify/ch14-wake.expected'), 'utf8');
function check(line, got) {
  const l = exp.split('\n').find((x) => x.startsWith('ch14 ' + line + ':'));
  assert(l, 'expected 檔沒有這一行：' + line);
  for (const [key, val] of Object.entries(got)) assert(l.includes(`${key}=${val}`), `${line}：port 算出 ${key}=${val}，GDB 是「${l}」`);
}

const hx = (n) => '0x' + n.toString(16);
const stTxt = (t) => (t.state === QUEUED ? '0x80 QUEUED' : t.state === PENDING ? '0x2 PENDING' : '0x0');
const bin = (n) => [(n >> 1) & 1, n & 1];
function snap(hl = {}) {
  const raw = {
    'kern.ipi': `${k.ipi} (0b${bin(k.ipi).join('')})`, 'kern.cur0': k.cur[0].name, 'kern.cur1': k.cur[1].name,
    'rq.head': k.rq[0] ? k.rq[0].name : '空', 'thr.hst': stTxt(high), 'thr.lst': stTxt(low),
    'thr.sh': low.handle === 'running' ? 'NULL（執行中）' : low.handle, 'sem.wq': k.wq.length ? 'high' : '空',
    gic: k.sgi.length ? `SGI 0 → ${k.sgi[k.sgi.length - 1]}` : '—',
  };
  const values = {};
  for (const [key, val] of Object.entries(raw)) values[key] = (hl.w || []).includes(key) ? [val, 'hw'] : (hl.r || []).includes(key) ? [val, 'hr'] : val;
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items: [
      { id: 'q', shape: 'array', label: 'ready_q', index: false,
        cells: [0, 1].map((i) => (k.rq[i] ? [`${k.rq[i].name} (${k.rq[i].prio})`, hl.wq === k.rq[i].name ? 'good hw' : 'good'] : null)) },
      { id: 'bits', shape: 'array', label: 'pending_ipi', index: ['CPU1', 'CPU0'],
        cells: bin(k.ipi).map((b, i) => [String(b), (b ? 'need' : 'home') + ((hl.wb || []).includes(i) ? ' hw' : '')]) },
    ] },
    vars: Object.keys(loc).length ? { ...loc } : { '（還沒有）': '—' },
  };
}
function st(anchor, text, o = {}) {
  T.step(anchor, text, { exec: o.exec || 'run', lane: o.lane || 0, short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

// ── ① CPU1 ───────────────────────────────────────────
T.phase('① CPU1：把 high 排進清單');
k.wq = []; high.state = QUEUED; runqAdd(high);
st('ready.q', '<code>z_sched_wake</code> 已把 <code>high</code> 從 <code>wake_sem</code> 取出。<code>queue_thread</code> 把它放進 <code>ready_q</code>，狀態從 <code>0x2</code> 變成 <code>0x80</code>。', {
  short: '放回清單', simple: '把醒來的人排進兩顆處理器共用的隊伍。',
  hl: { w: ['sem.wq', 'rq.head', 'thr.hst'], active: ['w-sem', 'w-rq'], wq: 'high' },
});
const all = BIT(2) - 1; loc['CPU1 ipi_mask'] = hx(all);
st('mask.all', `<code>ipi_mask_create</code>：B17 沒開 <code>CONFIG_IPI_OPTIMIZE</code>，直接回傳 <code>IPI_ALL_CPUS_MASK</code> = <code>${hx(all)}</code>。`, {
  short: '要敲誰', simple: '沒有挑對象，全部都算要敲。',
  cite: ['zephyr/kernel/include/ipi.h', '#define IPI_ALL_CPUS_MASK'],
});
const before = k.ipi; k.ipi |= all;
check('flag', { mask: hx(all), pending_before: before });
check('flagged', { pending_ipi: k.ipi });
st('flag.or', '<code>atomic_or</code> 把兩個位元設成 1。', {
  short: '記下位元', simple: '在黑板上記下要敲的對象，還沒真的敲。',
  hl: { w: ['kern.ipi'], wb: [0, 1], active: ['w-ipi'] },
  ask: 'CPU1 自己的位元也會被設起來嗎？', answer: `會。這裡回傳全部 CPU 的遮罩，所以是 ${k.ipi}。自己的位元下一步留下不送。`,
});

T.phase('② CPU1：取走別人的位元');
const a = signalPending(1);
loc['CPU1 cpu_bitmap'] = hx(a.old);
st('sig.and', `<code>next_up</code> 挑到的仍是 <code>waker</code>，不換人，直接送 IPI。<code>atomic_and</code> 回傳舊值 ${a.old}，<code>pending_ipi</code> 只剩自己的 ${k.ipi}。`, {
  short: '取走位元', simple: '把黑板上給別人的記號抄走，只留下給自己的。',
  hl: { w: ['kern.ipi'], wb: [0], active: ['s1-ipi'] },
});
loc['CPU1 cpu_bitmap'] = hx(a.bitmap); k.sgi.push('CPU0');
check('sgi', { target_list: hx(a.bitmap), pending_ipi: k.ipi });
st('sig.clr', `清掉自己的位元後是 ${a.bitmap}，只敲 CPU0。`, {
  short: '只敲 CPU0', simple: '敲別人，不敲自己。',
  hl: { r: ['kern.ipi'], w: ['gic'], active: ['s1-gic'] },
});

T.phase('③ CPU0：挑人');
st('next.best', 'CPU0 進中斷，處理函式做完雜事後，在返回前進 <code>z_get_next_switch_handle</code> → <code>next_up</code>。<code>runq_best</code> 看到 <code>high</code>。', {
  lane: 1, short: '看清單', simple: '第一顆處理器自己去看隊伍裡最重要的是誰。',
  hl: { r: ['rq.head', 'kern.cur0'], active: ['gic-isr'] },
});
check('ipi', { cpu: 0, current: 'low' });
const curr = k.cur[0], best = k.rq[0];
assert(best.prio < curr.prio);
loc['CPU0 thread'] = best.name; loc['CPU0 _current'] = curr.name;
st('next.pre', `比優先級：${best.prio} 比 ${curr.prio} 重要；<code>low</code> 的優先級是正的（可搶占），<code>should_preempt</code> 回傳真，換。`, {
  lane: 1, short: '挑人', simple: '比較重要，而且現在這位可以被搶，就換。',
  cite: ['zephyr/kernel/include/kthread.h', 'if (thread_is_preemptible(_current) || thread_is_metairq(thread)) {'],
  ask: '如果 low 是合作式優先級（負數），還會換嗎？', answer: '不會。<code>should_preempt</code> 回傳否，<code>thread = _current</code>；<code>high</code> 要等 <code>low</code> 自己讓出。Ch14 的動手改實驗就是這個情況。',
});
runqRemove(best); best.state = 0; curr.state = QUEUED;   // next_up 的 queue_thread(_current) 只設 QUEUED，不放進 runq
st('next.deq', '<code>next_up</code> 先把 <code>low</code> 標成 QUEUED（還不放進清單），再把要上場的 <code>high</code> 從清單拿掉。', {
  lane: 1, short: '取出 high', simple: '要上場的人先離開隊伍。',
  hl: { w: ['rq.head', 'thr.hst', 'thr.lst'], active: ['s0-rq'] },
});
k.cur[0] = best;
st('handle.cur', '<code>z_sched_set_current</code>：<code>cpus[0].current</code> 改成 <code>high</code>。<code>low</code> 雖然標著 QUEUED，還沒進清單。', {
  lane: 1, short: '改 current', simple: '帳本上寫下新的現任。',
  cite: ['zephyr/kernel/include/run_q.h', 'if (should_queue_thread(thread)) {', 89],
  hl: { w: ['kern.cur0'], active: ['s0-cur'] },
});
curr.handle = 'NULL（暫存器還沒存完）'; runqAdd(curr);
st('handle.add', '<code>runq_add(old_thread)</code>：<code>low</code> 進清單。注意 <code>switch_handle</code> 是 <code>NULL</code>。', {
  lane: 1, short: '放回 low', simple: '原本那位回到隊伍，但手上的東西還沒收好。',
  hl: { w: ['rq.head', 'thr.sh'], active: ['s0-rq'], wq: 'low' },
  ask: 'low 已經在清單裡了，CPU1 可以馬上挑它來跑嗎？', answer: '挑得到，但不能馬上開始跑：換上它之前要在 <code>z_sched_switch_spin</code> 等 <code>switch_handle</code> 變成非零。',
});
const b = signalPending(0); loc['CPU0 cpu_bitmap'] = hx(b.bitmap); k.sgi.push('CPU1');
check('sgi_back', { target_list: hx(b.bitmap), pending_ipi: k.ipi });
st('handle.sig', `<code>signal_pending_ipi</code> 在 CPU0 上拿走 CPU1 留下的位元，回敲 CPU1。<code>pending_ipi</code> 歸 ${k.ipi}。`, {
  lane: 1, short: '回敲 CPU1', simple: '順手把黑板上剩下的記號也處理掉。',
  hl: { w: ['kern.ipi', 'gic'], wb: [0], active: ['s0-ipi', 's0-gic'] },
  deep: 'CPU1 收到後同樣走 <code>z_get_next_switch_handle</code>，<code>waker</code> 仍是最重要的，不換人。',
});
check('switch', { cpu: 0, new: 'high', old: 'low', low_handle_null: 1, runq_head_is_low: 1 });

T.phase('④ CPU0：把 low 收好');
st('sw.save', '<code>z_arm64_context_switch</code>（x0 = <code>high</code>、x1 = <code>low</code>）開始把 <code>low</code> 的暫存器存進它的 <code>struct k_thread</code>。', {
  lane: 1, short: '存暫存器', simple: '把原本那位手上的東西一件件收好。',
  hl: { r: ['thr.sh'] },
});
curr.handle = 'low（已存好）';
st('sw.pub', '存完才寫 <code>switch_handle</code>。在這之後，任何 CPU 都可以開始跑 <code>low</code>。', {
  lane: 1, short: '存好了', simple: '收好了，才舉牌說可以叫我了。',
  hl: { w: ['thr.sh'], active: ['low-sh'] },
});
check('high', { cpu: 0, low_finished: 0, low_queued: 1 });

T.emit(path.join(__dirname, 'handoff.html'));
