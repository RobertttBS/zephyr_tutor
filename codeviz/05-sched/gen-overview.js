// overview：B7 從開機到 idle，ready queue（MULTIQ）的每一次變化與選人。所有步驟為 narr；停點上的數值是 GDB 實測，停點之間的（見 notes）由原始碼推得。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch5 選人總覽：三個執行緒進出 ready queue',
  gist: '執行緒變成能跑就排進自己優先級的隊伍並點亮一盞燈，離開時隊伍空了才熄燈；選人只看記下的最好那一格的排頭。',
  lanes: ['開機與 main', 'thread_b / thread_a', 'idle'],
  variant: 'B7：qemu_cortex_m3 / samples/synchronization，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-sync/zephyr/.config 灰化；SCHED_MULTIQ=y、多核（SMP）沒開',
  scale: '不是玩具規模：方框上的值來自 B7。停點上的值用 GDB 讀到，停點之間的值由原始碼推得（哪幾步見下面的說明）。',
  notes: [
    '數值來源：arm-zephyr-eabi-gdb 停在 z_cstart、z_sched_init 返回、bg_thread_main、main、main.c 的 return 0;、thread_b_entry_point、thread_a_entry_point、z_time_slice、idle。',
    '沒有停下來量、由原始碼推得的：第 1、2 步的 current（_thread_dummy）；第 6 步（位元已清、格號還沒重算）；第 7 步（格號已重算、還沒選人）。',
    '這是正常執行的順序：thread_b 一開始跑就去等 semaphore，所以 thread_a 和 thread_b 之間沒有發生時間片輪轉（GDB 誘發的輪轉見連載第 6 回）。',
    '不涵蓋：多核（SMP）、CPU mask、Meta-IRQ（B7 是 0）、cooperative 執行緒和 sched_lock 擋下的情況。',
    '文字詳解見連載第 2、4、5、6 回。',
  ],
});

const SCH = 'zephyr/kernel/sched.c';
T.fn('init', { file: 'zephyr/kernel/scheduler.c', name: 'z_sched_init()', start: 16 })
 .fn('ready', { file: SCH, name: 'ready_thread()', start: 101 })
 .fn('upd', { file: SCH, name: 'update_cache()', start: 76 })
 .fn('wake', { file: 'zephyr/kernel/thread.c', name: 'z_impl_k_wakeup()', start: 1746 })
 .fn('halt', { file: SCH, name: 'halt_thread()', start: 606 })
 .fn('unready', { file: SCH, name: 'unready_thread()', start: 131 })
 .fn('rem', { file: 'zephyr/kernel/include/priority_q.h', name: 'z_priq_mq_remove()', start: 331 })
 .fn('next', { file: SCH, name: 'next_up()', start: 53 })
 .fn('slice', { file: 'zephyr/kernel/timeslicing.c', name: 'z_time_slice()', start: 152 });

T.anchors({
  'init.rq':    ['init', 23, '_priq_run_init(&_kernel.ready_q.runq);'],
  'ready.q':    ['ready', 113, 'queue_thread(thread);'],
  'wake.ready': ['wake', 1755, 'z_sched_ready_locked(thread);'],
  'upd.pre':    ['upd', 87, 'if (should_preempt(thread, preempt_ok)) {'],
  'halt.deq':   ['halt', 618, 'dequeue_thread(thread);'],
  'rem.ci':     ['rem', 340, 'pq->cached_queue_index = z_priq_mq_best_queue_index(pq);'],
  'next.best':  ['next', 55, 'struct k_thread *thread = runq_best();'],
  'unready.deq': ['unready', 136, 'dequeue_thread(thread);'],
  'slice.mv':   ['slice', 199, 'move_current_to_end_of_prio_q();'],
  'next.idle':  ['next', 65, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '方框上的值來自 B7：停點上的由 GDB 讀到，第 6、7 步和第 1、2 步的 current 由原始碼推得。實線外框 = 這一步寫入。執行緒那一欄的值是 thread_state。' });

const D = 'ctz.html';
const v = {
  'thr.main': '—', 'thr.tb': '—', 'thr.ta': '—', 'thr.idle': '—',
  evt: '', add: '', rem: '', ctz: '', next: '',
  'runq.q16': '0', 'runq.q23': '0', 'runq.q31': '0', 'runq.bm': '0x0', 'runq.ci': '0',
  'kern.cur': '_thread_dummy', 'kern.cache': '—',
};
const set = (o) => Object.assign(v, o);
function st(anchor, text, o) {
  const values = {};
  for (const [k, x] of Object.entries(v)) if (x !== '') values[k] = (o.hw || []).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, {
    lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill,
    P: { map: { active: o.active || [], focus: o.focus || [], values } },
  });
}

// ── ① 開機 ──────────────────────────────────────────
T.phase('① 開機：空佇列，放進 main 和 thread_b');
set({ 'runq.q16': '空', 'runq.q23': '空', 'runq.q31': '空', 'runq.ci': '31', evt: 'z_sched_init' });
st('init.rq', '開機時 <code>z_sched_init</code> 呼叫 <code>_priq_run_init</code>（在 <code>B7</code> 就是 <code>z_priq_mq_init</code>）：32 條串列都空，bitmask 0，<code>cached_queue_index</code> 設成 31。', {
  short: '初始化', simple: '開機時每一條隊伍都是空的，「目前最好的一格」先指向最後一格。',
  hw: ['runq.q16', 'runq.q23', 'runq.q31', 'runq.ci'], focus: ['runq'],
  deep: 'GDB：停在 <code>z_cstart</code> 時格號是 0（.bss 清 0），<code>z_sched_init</code> 返回後是 31；queues[0] 的 head、tail 都是 <code>0x200003f4</code>，也就是它自己。',
});
set({ 'thr.main': '0x80', 'runq.q16': 'main', 'runq.bm': '0x10000', 'runq.ci': '16', evt: 'main 建立後 ready', add: '格號 16', 'kern.cache': 'main' });
st('ready.q', 'main 執行緒變成能跑：<code>ready_thread</code> → <code>queue_thread</code> → <code>z_priq_mq_add</code>。prio 0 加 16 是第 16 格，第 16 位亮起，格號 31 → 16，cache 寫入 main。這時還沒有換人，<code>current</code> 仍是假的 <code>_thread_dummy</code>。', {
  short: 'main 進第 16 格', simple: '優先級加 16 就是格號，執行緒排到那一格的隊尾。',
  active: ['a-q16', 'a-bm'], focus: ['thr.main', 'add'], hw: ['thr.main', 'runq.q16', 'runq.bm', 'runq.ci', 'kern.cache'],
  deep: '<code>z_cstart</code> 先把 <code>current</code> 設成 <code>_thread_dummy</code>。GDB：換到 main 之後，<code>bg_thread_main</code> 入口 bitmask = <code>0x10000</code>、格號 16、cache = current = main（<code>0x20000250</code>）。',
  cite: ['zephyr/kernel/init.c', 'z_dummy_thread_init(&_thread_dummy);'],
  drill: { page: D, short: 'main 進第 16 格', label: 'add：格號、點燈、更新格號' },
});
set({ 'thr.tb': '0x80', 'runq.q23': 'thread_b', 'runq.bm': '0x810000', evt: '啟動 thread_b', add: '格號 23', 'kern.cur': 'main' });
st('ready.q', 'thread_b 是 <code>K_THREAD_DEFINE</code> 的靜態執行緒。CPU 已經換到 main 執行緒，由它的 <code>bg_thread_main</code> 啟動 thread_b。prio 7 → 第 23 格，第 23 位亮起，bitmask = <code>0x810000</code>；23 不比 16 小，格號不變。', {
  short: 'thread_b 進第 23 格', lane: 1, simple: '比較不重要的人進來，只亮它的燈，最好的一格不變。',
  active: ['a-q', 'a-bm'], focus: ['thr.tb'], hw: ['thr.tb', 'runq.q23', 'runq.bm', 'kern.cur'],
  deep: 'GDB：<code>main</code> 入口 bitmask = <code>0x810000</code>、格號 16；thread_b state = <code>0x80</code>（QUEUED）。',
});

// ── ② main 啟動 thread_a ─────────────────────────────
T.phase('② main 啟動 thread_a：不換人');
set({ 'thr.ta': '0x80', 'runq.q23': 'b → a', evt: '啟動 thread_a', add: '格號 23' });
st('wake.ready', '<code>k_thread_start</code> 就是 <code>k_wakeup</code>：清掉 SLEEPING，<code>z_sched_ready_locked</code> 把 thread_a 接在 queues[23] 的 thread_b 後面。第 23 位本來就亮，bitmask 不變。', {
  short: 'thread_a 排在 b 後', simple: '同一格已經有人，新人排到他後面；燈本來就亮著，位元圖不變。',
  active: ['e-add', 'a-q'], focus: ['thr.ta', 'evt'], hw: ['thr.ta', 'runq.q23'],
  deep: 'GDB：<code>main.c</code> 的 <code>return 0;</code>：queues[23] head = thread_b（<code>0x20000060</code>）、tail = thread_a（<code>0x20000100</code>）。',
});
set({ next: 'main', add: '' });
st('upd.pre', '<code>update_cache(0)</code>：<code>next_up</code> 讀格號 16、取排頭，還是 main；main 可搶佔，<code>should_preempt</code> 放行，cache 寫入的仍是 main。cache 等於 current，不換人。', {
  short: '選人仍是 main', simple: '選人只看最好那一格的排頭，還是正在跑的主程式。',
  active: ['n-cache'], focus: ['next', 'kern.cache'], hw: ['kern.cache'],
  ask: 'thread_a 加入後，會馬上換它上場嗎？',
  answer: '不會：格號是 16，queues[16] 的排頭是 main，所以 cache 仍是 main，和 current 相同。thread_a（7）不比 main（0）重要。',
});

// ── ③ main 結束 ─────────────────────────────────────
T.phase('③ main 結束：第 16 格清空，重算格號');
set({ 'thr.main': '0x08', 'runq.q16': '空', 'runq.bm': '0x800000', evt: 'main 返回 → halt_thread', rem: '第 16 格空了', next: '' });
st('halt.deq', 'main 返回後結束，<code>halt_thread</code> 標成 DEAD 並 <code>dequeue_thread</code>。<code>z_priq_mq_remove</code> 拆下 main：第 16 格空了，清第 16 位，bitmask = <code>0x800000</code>。格號還沒重算，仍是 16。', {
  short: 'main 離開', simple: '主程式結束、離開隊伍，它那一格變空、燈熄掉。',
  active: ['e-rem', 'r-bm'], focus: ['thr.main', 'rem'], hw: ['thr.main', 'runq.q16', 'runq.bm'],
});
set({ 'runq.ci': '23', ctz: '0x800000 → 23' });
st('rem.ci', '格子拿空了，<code>cached_queue_index</code> 要重算：<code>z_priq_mq_best_queue_index</code> 找 bitmask 最低位的 1，Cortex-M3 用 <code>rbit</code> + <code>clz</code> 兩條指令，得到 23。', {
  short: 'rbit + clz = 23', simple: '把位元前後顛倒，再從第 31 位往下數有幾個 0，就是最低那盞亮燈的位置。',
  active: ['r-ctz', 'c-ci'], focus: ['ctz', 'runq.ci'], hw: ['runq.ci'],
  deep: 'objdump：<code>0x15b0 rbit r3, r3</code>、<code>0x15b4 clz r3, r3</code>、<code>0x15b8 str.w r3, [r0, #284]</code>。',
  drill: { page: D, short: 'rbit + clz = 23', label: 'remove 時怎麼重算格號' },
});
set({ next: 'thread_b', 'kern.cache': 'thread_b', 'kern.cur': 'thread_b', ctz: '', rem: '' });
st('next.best', '<code>next_up</code> 讀格號 23、取 queues[23] 的排頭：thread_b。cache 和 current 不同，經 PendSV 換人（Ch4），thread_b 開始跑。', {
  short: '選出 thread_b', lane: 1, simple: '選人只讀記下的位置，取那一格排第一的人。',
  active: ['n-cache'], focus: ['next', 'kern.cache'], hw: ['kern.cache', 'kern.cur'],
  ask: 'main 結束後，下一個跑的是 thread_a 還是 thread_b？',
  answer: 'thread_b：格號 23，queues[23] 的排頭是 thread_b（比 thread_a 先加入）。GDB 在 <code>thread_b_entry_point</code> 讀到 cache = <code>0x20000060</code>。',
  drill: { page: D, short: '選出 thread_b', label: 'next_up 取排頭' },
});

// ── ④ thread_b 去等、thread_a 跑 ───────────────────────
T.phase('④ thread_b 去等、thread_a 跑到睡著');
set({ 'thr.tb': '0x02', 'runq.q23': 'thread_a', evt: 'thread_b：k_sem_take', rem: '第 23 格還有人', next: 'thread_a', 'kern.cache': 'thread_a', 'kern.cur': 'thread_a' });
st('unready.deq', 'thread_b 等 <code>thread_b_sem</code>（初值 0），<code>unready_thread</code> 把它移出 ready queue。queues[23] 還有 thread_a，所以<b>不清位元、不重算</b>；選出 thread_a。', {
  short: 'thread_b 去等', lane: 1, simple: '同一格還有人，燈就繼續亮著，什麼都不用重算。',
  active: ['e-rem', 'r-q23'], focus: ['thr.tb', 'rem'], hw: ['thr.tb', 'runq.q23', 'kern.cache', 'kern.cur'],
  deep: 'GDB：<code>thread_a_entry_point</code>：bitmask = <code>0x800000</code>、格號 23、queues[23] = {thread_a}；thread_b <code>pended_on</code> = <code>0x20000050</code>（<code>thread_b_sem</code>）。',
});
set({ evt: 'SysTick：時間片到期', rem: '', next: 'thread_a' });
st('slice.mv', 'thread_a 在 <code>k_busy_wait</code> 忙等，2 tick 的時間片到期 4 次。每次 <code>z_time_slice</code> 把它移到 queues[23] 的隊尾，但這一格只有它，移完還是排頭，cache 不變，只重新計時。', {
  short: '時間片：只有自己', lane: 1, simple: '時間到了要讓給同級的人，可是同一格只有自己，所以繼續跑。',
  focus: ['runq.q23', 'kern.cache'],
  deep: 'GDB：<code>z_time_slice</code> 條件斷點（<code>slice_expired[0] != 0</code>）命中 4 次，每次 current = thread_a、queues[23] head = tail = thread_a。',
});
set({ 'thr.ta': '0x04', 'runq.q23': '空', 'runq.bm': '0x0', 'runq.ci': '31', evt: 'thread_a：k_msleep', rem: '全空', next: 'NULL → idle', 'kern.cache': 'idle', 'kern.cur': 'idle' });
st('next.idle', 'thread_a 去睡，queues[23] 空了，bitmask = 0，格號回到 31。queues[31] 永遠沒人，<code>z_priq_mq_best</code> 回傳 NULL，<code>next_up</code> 換成 idle。', {
  short: '交給 idle', lane: 2, simple: '所有燈都熄了，取不到人就交給閒置執行緒。',
  active: ['r-bm', 'n-cache'], focus: ['thr.idle', 'kern.cache'], hw: ['thr.ta', 'runq.q23', 'runq.bm', 'runq.ci', 'kern.cache', 'kern.cur'],
  deep: 'GDB：停在 <code>idle</code>：bitmask = 0、格號 31、cache = <code>0x200001b0</code>；thread_a state <code>0x4</code>（SLEEPING）、thread_b <code>0x2</code>（PENDING）。',
  drill: { page: D, short: '交給 idle', label: '全空時的路徑' },
});

T.emit(__dirname + '/overview.html');
