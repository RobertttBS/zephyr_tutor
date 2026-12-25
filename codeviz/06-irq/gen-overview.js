// overview：B9 thread_a 呼叫 k_work_submit(&demo_work)，到 demo_work_handler 執行完畢。所有步驟為 narr；數值是 GDB 實測。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch6 k_work 總覽：送出一件工作，到 handler 被執行',
  gist: '送出工作就是把它接到工作佇列的串列上並叫醒專門的執行緒；那個執行緒比較重要，所以馬上搶到處理器，取出工作並呼叫它的函式。',
  lanes: ['thread_a', 'sysworkq'],
  variant: 'B9：qemu_cortex_m3 / samples/subsys/tracing/basic（TRACING=n、SEMIHOST=n），Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-work/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的值是在 QEMU 上用 GDB 讀到的真實值。',
  notes: [
    '數值來源：arm-zephyr-eabi-gdb 停在 run_tracing_workload、work.c:390（z_reschedule 之前）、demo_work_handler、k_sem_take 返回後（main.c:100）。中間幾步（例如 z_sched_wake 剛返回）沒有單獨停下，方框上的值沿用下一個量測點，已在該步說明。',
    '這裡由 thread_a 送出工作。從 ISR 送出時 z_reschedule 不當場換人，改由 z_arm_exc_exit 設 PendSV；這條路見連載第 6 回第 5 節（B10）。',
    '不涵蓋：k_work_delayable、cancel、flush、drain/plug、CONFIG_WORKQUEUE_WORK_TIMEOUT（B9 沒開）。',
    '文字詳解見連載第 6 回（左上角的連結）。',
  ],
});

const WORK = 'zephyr/kernel/work.c';
T.fn('init', { file: 'zephyr/kernel/system_work_q.c', name: 'sys_work_q_init()', start: 22 })
 .fn('main', { file: WORK, name: 'work_queue_main()', start: 671 })
 .fn('app', { file: 'zephyr/samples/subsys/tracing/basic/src/main.c', name: 'run_tracing_workload()', start: 86 })
 .fn('ks', { file: WORK, name: 'k_work_submit()', start: 410 })
 .fn('stq', { file: WORK, name: 'submit_to_queue_locked()', start: 320 })
 .fn('qsl', { file: WORK, name: 'queue_submit_locked()', start: 260 })
 .fn('nq', { file: WORK, name: 'notify_queue_locked()', start: 230 })
 .fn('zws', { file: WORK, name: 'z_work_submit_to_queue()', start: 378 });

T.anchors({
  'init.start': ['init', 31, 'k_work_queue_start(&k_sys_work_q,'],
  'main.wait':  ['main', 741, '(void)z_sched_wait(&work_lock, key, &queue->notifyq,'],
  'app.sub':    ['app', 96, 'k_work_submit(&demo_work);'],
  'ks.call':    ['ks', 414, 'int ret = z_work_submit_to_queue(&k_sys_work_q, work);'],
  'stq.chk':    ['stq', 328, '} else if (!flag_test(&work->flags, K_WORK_QUEUED_BIT)) {'],
  'qsl.app':    ['qsl', 286, 'sys_slist_append(&queue->pending, &work->node);'],
  'nq.wake':    ['nq', 235, 'rv = z_sched_wake(&queue->notifyq, 0, NULL);'],
  'stq.set':    ['stq', 353, 'flag_set(&work->flags, K_WORK_QUEUED_BIT);'],
  'zws.rs':     ['zws', 390, 'z_reschedule(&work_lock, key);'],
  'main.get':   ['main', 686, 'node = sys_slist_get(&queue->pending);'],
  'main.call':  ['main', 754, 'handler(work);'],
  'main.clr':   ['main', 781, 'flag_clear(&work->flags, K_WORK_RUNNING_BIT);'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '方框上的值是 GDB 在 B9 上讀到的值。實線外框 = 這一步寫入。程式方框的值是它當時的狀態。' });

// 開機建立當下：thread_a 還沒開始跑，sysworkq 剛建立、還沒睡；_kernel 這兩格本頁不在這時量測，不顯示。
const v = {
  ta: '', sub: '', sch: '', wt: '剛建立', hd: '',
  'work.n': '0x0', 'work.h': '0xed', 'work.q': '0x0', 'work.f': '0x0',
  'wq.tid': '0x20000498', 'wq.pend': '空', 'wq.nq': '空', 'wq.f': '',
  'kern.cur': '', 'kern.cache': '',
};
const set = (o) => Object.assign(v, o);
function st(anchor, text, o) {
  const values = {};
  for (const [k, x] of Object.entries(v)) if (x !== '') values[k] = (o.hw || []).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, {
    lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer,
    P: { map: { active: o.active || [], focus: o.focus || [], values } },
  });
}

// ── ① 準備 ──────────────────────────────────────────
T.phase('① 開機：工作執行緒睡在 notifyq 上');
st('init.start', '開機初始化時 <code>sys_work_q_init</code> 呼叫 <code>k_work_queue_start</code>，建立名叫 <code>sysworkq</code> 的執行緒，優先級是 <code>CONFIG_SYSTEM_WORKQUEUE_PRIORITY</code>（B9 是 -1），比 thread_a 的 7 重要。', {
  lane: 1, short: '建立工作執行緒', simple: '開機時先準備好一個專門替別人做事的執行緒，它比一般執行緒重要。',
  focus: ['wq', 'wt'], deep: '<code>k_sys_work_q</code> 是 216 B 的 <code>struct k_work_q</code>，執行緒結構嵌在最前面，所以 <code>thread_id</code> 就是佇列本身的位址 <code>0x20000498</code>。',
});
set({ wt: 'PENDING（0x2）', 'wq.nq': 'sysworkq', 'wq.f': '0x1' });
st('main.wait', 'sysworkq 進入 <code>work_queue_main</code>，<code>pending</code> 是空的，就呼叫 <code>z_sched_wait</code> 睡在 <code>notifyq</code> 上。在 <code>run_tracing_workload</code> 開頭量到：thread_state = 0x2（PENDING）、<code>pended_on</code> = <code>0x2000055c</code>（= &amp;<code>notifyq</code>）、佇列 <code>flags</code> = 0x1（STARTED）。', {
  lane: 1, short: '睡著等工作', simple: '沒有工作時，這個執行緒睡在一個等待隊伍裡，不佔處理器。',
  focus: ['wq.nq', 'wq.pend', 'wt'], hw: ['wq.nq'],
});

// ── ② 送出 ──────────────────────────────────────────
T.phase('② thread_a 送出 demo_work');
set({ ta: '執行中', sub: 'k_work_submit', 'kern.cur': 'thread_a', 'kern.cache': 'thread_a' });
st('app.sub', 'thread_a 在 <code>run_tracing_workload</code> 裡呼叫 <code>k_work_submit(&amp;demo_work)</code>。<code>demo_work</code> 是 16 B 的 <code>struct k_work</code>：<code>handler</code> = 0xed（<code>demo_work_handler</code> + 1），其他欄位都是 0。', {
  short: '呼叫 k_work_submit', simple: '一個一般執行緒把「之後要做的事」交出去。',
  focus: ['ta', 'work'], active: ['a-s'],
});
st('ks.call', '<code>k_work_submit</code> 只是指定佇列：呼叫 <code>z_work_submit_to_queue(&amp;k_sys_work_q, work)</code>。它拿住 <code>work_lock</code>，交給 <code>submit_to_queue_locked</code>。', {
  short: '指定系統佇列', simple: '沒有指定交給誰時，就交給系統準備好的那一個佇列。',
  focus: ['sub'],
});
set({ sub: 'submit_to_queue_locked' });
st('stq.chk', '<code>submit_to_queue_locked</code> 先看 <code>flags</code>：<code>QUEUED</code>（bit 2）還沒設，才真的送出。已經在排隊的話什麼都不做，回傳 0，所以同一件工作不會在串列上出現兩次。', {
  short: '檢查 QUEUED', simple: '先確認這件工作還沒在排隊，避免排兩次。',
  focus: ['work.f'],
  ask: '如果 handler 執行到一半去等待，thread_a 趁機又呼叫 k_work_submit(&demo_work)（這時 flags 是 RUNNING，沒有 QUEUED），會怎樣？',
  answer: '<b>會再排一次，回傳 2</b>：<code>QUEUED</code> 是 0，所以照樣送出；<code>RUNNING</code> 是 1，<code>submit_to_queue_locked</code> 強制用它正在跑的那個佇列，避免同一個 handler 在兩個工作執行緒同時執行。handler 返回後，迴圈會再取出它、再呼叫一次。',
  cite: [[WORK, 'ret = 2;'], [WORK, 'if (flag_test(&work->flags, K_WORK_RUNNING_BIT)) {']],
});
set({ sub: 'queue_submit_locked', 'wq.pend': '0x20000008' });
st('qsl.app', '<code>queue_submit_locked</code> 確認佇列已啟動、沒有在排空或被塞住，然後 <code>sys_slist_append</code> 把 <code>demo_work.node</code> 接到 <code>pending</code> 尾端：head = tail = <code>0x20000008</code>。', {
  short: '接到串列', simple: '把這件工作接到佇列的等待清單最後面。',
  focus: ['wq.pend'], active: [], hw: ['wq.pend'],
  deep: '<code>node</code> 是 <code>struct k_work</code> 的第一個欄位，所以 <code>&amp;demo_work.node</code> 和 <code>&amp;demo_work</code> 是同一個位址。',
});
set({ sch: 'z_sched_wake', 'wq.nq': '空', wt: '在 ready queue（0x80）', 'kern.cache': 'sysworkq' });
st('nq.wake', '<code>notify_queue_locked</code> 呼叫 <code>z_sched_wake(&amp;queue-&gt;notifyq)</code>：取出睡在 <code>notifyq</code> 上的 sysworkq，放進 ready queue。它的優先級 -1 比 thread_a 的 7 重要，所以 <code>ready_q.cache</code> 變成 sysworkq（此時還在 <code>work_lock</code> 鎖內，<code>demo_work</code> 的 <code>QUEUED</code> 與 <code>queue</code> 下一步返回後才填上）。這一步沒有單獨停下，值是在 work.c:390 量到的（thread_state 0x80、<code>pended_on</code> 0x0、cache <code>0x20000498</code>）。', {
  short: '叫醒工作執行緒', simple: '把睡著的工作執行緒叫醒；因為它比較重要，它成了下一個該跑的人。',
  focus: ['wq.nq', 'kern.cache'], active: ['w-wk', 'w-c'], hw: ['wq.nq', 'kern.cache'],
});
set({ sub: 'submit_to_queue_locked', sch: '', 'work.f': '0x4', 'work.q': '0x20000498' });
st('stq.set', '回到 <code>submit_to_queue_locked</code>：送出成功，設 <code>QUEUED</code>，<code>flags</code> = 0x4；<code>queue</code> 記成 <code>k_sys_work_q</code>。這時 CPU 還在 thread_a：<code>current</code> = thread_a，<code>cache</code> = sysworkq。', {
  short: '記下 QUEUED', simple: '在工作身上記下「排隊中」和「排在哪個佇列」。',
  focus: ['work.f', 'work.q'], active: ['s-f'], hw: ['work.f', 'work.q'],
});

// ── ③ 換人與執行 ────────────────────────────────────
T.phase('③ 換成 sysworkq，執行 handler');
set({ sub: 'z_work_submit_to_queue', sch: 'z_reschedule' });
st('zws.rs', '<code>z_work_submit_to_queue</code> 收到回傳 1，呼叫 <code>z_reschedule</code>。不在 ISR 裡、中斷沒鎖，而且 <code>cache</code> ≠ <code>current</code>，所以呼叫 <code>z_swap</code>，經過 PendSV 換成 sysworkq。thread_a 停在 <code>k_work_submit</code> 裡面，還沒返回。', {
  short: '換人', simple: '送出的一方發現有更重要的人能跑了，就把處理器讓給它。',
  focus: ['kern.cur', 'kern.cache'], active: ['w-sw'],
  ask: '如果 sysworkq 的優先級是 10（比 thread_a 的 7 不重要），z_reschedule 會換人嗎？handler 什麼時候執行？',
  answer: '<b>不會換人</b>：<code>z_sched_wake</code> 之後 <code>cache</code> 仍是 thread_a，<code>cache</code> = <code>current</code>。<code>k_work_submit</code> 先返回；等 thread_a 自己去等待（例如 <code>k_sem_take</code>）時，sysworkq 才有機會被選上。',
});
set({ ta: '被換下', sub: '', sch: '', wt: '執行中', 'kern.cur': 'sysworkq',
      'wq.pend': '空', 'work.f': '0x1', 'wq.f': '0x3' });
st('main.get', 'sysworkq 從 <code>z_sched_wait</code> 返回，回到迴圈開頭：<code>sys_slist_get</code> 取出 <code>demo_work.node</code>，佇列設 <code>BUSY</code>（<code>flags</code> 0x3），工作設 <code>RUNNING</code>、清 <code>QUEUED</code>（<code>flags</code> 0x1）。值在 <code>demo_work_handler</code> 斷點量到。', {
  lane: 1, short: '取出工作', simple: '工作執行緒醒來，從清單拿走這件工作，記下「正在做」。',
  focus: ['wq.pend', 'work.f', 'wq.f'], active: ['t-p'], hw: ['kern.cur', 'wq.pend', 'work.f', 'wq.f'],
  deep: '<code>CONTAINER_OF(node, struct k_work, node)</code> 從 <code>node</code> 的位址算回整個 <code>struct k_work</code>；偏移是 0，位址不變。',
});
set({ hd: '執行中，IPSR = 0' });
st('main.call', '放開 <code>work_lock</code> 之後呼叫 <code>handler(work)</code>：<code>demo_work_handler</code> 在 sysworkq 這個執行緒裡執行，IPSR = 0，可以等待。但它返回之前，排在後面的工作都不能執行：整個佇列只有這一個執行緒。<code>bt</code>：<code>demo_work_handler</code> ← <code>work_queue_main</code>（work.c:754）← <code>z_thread_entry</code>。', {
  lane: 1, short: '呼叫 handler', simple: '工作執行緒呼叫那件工作的函式；這是一般執行緒，不是中斷，所以可以等待，但後面的工作會跟著等。',
  focus: ['hd'], active: ['t-h'],
});
set({ hd: '', 'wq.f': '0x1', 'work.f': '0x0' });
st('main.clr', 'handler 返回後，sysworkq 清掉工作的 <code>RUNNING</code>（work.c:781）和佇列的 <code>BUSY</code>（work.c:789）：<code>demo_work.flags</code> = 0x0、佇列 <code>flags</code> = 0x1，<code>queue</code> 仍是 <code>0x20000498</code>。這時還在 sysworkq 裡。這一步沒有單獨停下，值是在 thread_a 的 <code>k_sem_take</code> 返回後量到的。', {
  lane: 1, short: '清掉記號', simple: '做完後，工作執行緒清掉「正在做」的記號。',
  focus: ['work.f', 'wq.f'], hw: ['work.f', 'wq.f'],
});
set({ wt: 'PENDING（0x2）', 'wq.nq': 'sysworkq', ta: '執行中', 'kern.cur': 'thread_a', 'kern.cache': 'thread_a' });
st('main.wait', '迴圈回到開頭，<code>pending</code> 空了，sysworkq 又呼叫 <code>z_sched_wait</code> 睡回 <code>notifyq</code>，排程器換回 thread_a；thread_a 從 <code>k_work_submit</code> 返回，回傳 1。在 <code>k_sem_take</code> 返回後量到：sysworkq thread_state 0x2、<code>pended_on</code> = <code>0x2000055c</code>、<code>current</code> = thread_a。', {
  lane: 1, short: '再睡回去', simple: '沒有工作了，工作執行緒回去睡，處理器還給送出的一方。',
  focus: ['wq.nq', 'wt', 'kern.cur'], hw: ['wq.nq', 'kern.cur', 'kern.cache'],
});

T.emit(__dirname + '/overview.html');
