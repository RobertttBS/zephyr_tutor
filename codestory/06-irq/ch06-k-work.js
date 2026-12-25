// 第 6 回：把做不完的事交給執行緒（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-work/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'zephyr/samples/subsys/tracing/basic/src/main.c';
const KH = 'zephyr/include/zephyr/kernel.h';
const WORK = 'zephyr/kernel/work.c';
const SWQ = 'zephyr/kernel/system_work_q.c';
const SCHED = 'zephyr/kernel/sched.c';
const TRC = 'zephyr/include/zephyr/tracing/tracing.h';
const WQD = 'zephyr/doc/kernel/services/threads/workqueue.rst';
const TICK = 'zephyr/drivers/timer/cortex_m_systick.c';

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，direct ISR 讓向量表那一格直接指向 ISR，由回傳值決定要不要呼叫 <code>z_arm_int_exit</code>。不管哪一種 ISR 都不能等待：<code>k_sem_take</code> 在 ISR 裡只能用 <code>K_NO_WAIT</code>，<code>z_pend_curr</code> 在 ISR 裡直接 <code>k_panic</code>。' +
          '可是驅動常常要在中斷之後做很多事，中間還要等。這回看 Zephyr 的做法：把「之後要做的事」包成一個 <code>k_work</code>，交給一個專門的執行緒。這回改用 <code>B9</code>，由 <code>thread_a</code>（優先級 7）送出工作。')

  // ── 1 ────────────────────────────────────────────────
  .section('把「之後要做的事」包成一個物件', {
    goal: 'demo_work 是一個 16 B 的物件，裡面記著要呼叫的 handler。',
    problem: '要讓別的執行緒替我們做事，就要把「做什麼」交出去。C 語言裡「做什麼」就是一個函式指標。' +
      '另外還要能把很多件工作排成一列，並記住每件工作現在的狀態（排隊中、執行中）。' })
  .code({
    file: APP, fn: 'static void demo_work_handler(struct k_work *work)', end: 'K_WORK_DEFINE(demo_work, demo_work_handler);',
    focus: {
      h: { has: 'k_sem_give(&work_done);', refs: ['w-h'] },
      d: { has: 'K_WORK_DEFINE(demo_work, demo_work_handler);', refs: ['w-h'] },
    },
  })
  .p(`範例的 handler 只做一件事：對一個 semaphore 做 give，讓等待的 <code>thread_a</code> 知道工作做完了（<code>sys_trace_named_event</code> 是空的，因為 <code>B9</code> 關掉了 tracing）。${r('w-h', '<code>K_WORK_DEFINE</code>')} 定義一個全域的 <code>struct k_work</code>，把 handler 填進去：`,
     { cite: [[KH, 'struct k_work work = Z_WORK_INITIALIZER(work_handler)'], [TRC, '#define sys_trace_named_event(name, arg0, arg1)']] })
  .code({
    file: KH, fn: 'struct k_work {', near: 4926,
    skip: [['/* State of the work item.', '*/']],
    focus: {
      n: { has: 'sys_snode_t node;', refs: ['w-n'] },
      h: { has: 'k_work_handler_t handler;', refs: ['w-h'] },
      q: { has: 'struct k_work_q *queue;', refs: ['w-q'] },
      f: { has: 'uint32_t flags;', refs: ['w-f'] },
    },
  })
  .p(`四個欄位各 4 B：${r('w-n', '<code>node</code>')} 是單向串列的「下一個」指標，用來排隊；${r('w-h', '<code>handler</code>')} 是要呼叫的函式；${r('w-q', '<code>queue</code>')} 記住最後送去哪個工作佇列；${r('w-f', '<code>flags</code>')} 是狀態位元。` +
     '這回會看到兩個位元：bit 2 <code>QUEUED</code>（在佇列裡排隊）和 bit 0 <code>RUNNING</code>（handler 正在執行）。',
     { cite: [KH, 'K_WORK_QUEUED_BIT = 2,'] })
  .fig({
    type: 'struct', id: 'w0', name: 'demo_work，送出之前（GDB，B9）',
    fields: [
      { id: 'w-n', name: 'node.next', val: '0x0' },
      { id: 'w-h', name: 'handler', val: '0xed', note: 'demo_work_handler + 1（Thumb）', cls: 'hot' },
      { id: 'w-q', name: 'queue', val: '0x0', note: '還沒送出過' },
      { id: 'w-f', name: 'flags', val: '0x0', note: '不在排隊，也沒在執行' },
    ],
    caption: '靜態定義剛完成時只有 handler 填好函式位址（+1 為 Thumb 標記），其餘排隊指標與狀態旗標都是 0。',
  })
  .conclude('K_WORK_DEFINE 產生一個 16 B 的 struct k_work，handler 欄位指向 demo_work_handler，其他欄位都是 0。',
    { proof: '<code>run_tracing_workload</code> 斷點：<code>p/x demo_work</code> → <code>{node = {next = 0x0}, handler = 0xed, queue = 0x0, flags = 0x0}</code>；<code>sizeof(struct k_work)</code> = 16' })

  // ── 2 ────────────────────────────────────────────────
  .section('準備一個專門等工作的執行緒', {
    goal: '開機後有一個優先級 -1 的執行緒 sysworkq，平常睡在 notifyq 上等工作。',
    problem: '工作要有人做。Zephyr 準備了一個「系統工作佇列」<code>k_sys_work_q</code>：一個串列放排隊的工作，加上一個執行緒負責一件一件拿出來做。' +
      '沒有工作時，這個執行緒不能空轉浪費 CPU，要睡著；有工作時，要有人把它叫醒。' })
  .code({ file: SWQ, fn: 'static void sys_work_q_init(void)',
    focus: { st: { has: 'k_work_queue_start(&k_sys_work_q,', refs: ['q-t'] },
             pr: { has: 'CONFIG_SYSTEM_WORKQUEUE_PRIORITY, &cfg);', refs: ['q-p'] } } })
  .p(`${r('q-t', '<code>k_work_queue_start</code>')} 用 <code>sys_work_q_stack</code>（1024 B）建立一個名叫 <code>sysworkq</code> 的執行緒，優先級是 ${r('q-p', '<code>CONFIG_SYSTEM_WORKQUEUE_PRIORITY</code>')}，<code>B9</code> 是 -1，比 <code>thread_a</code> 的 7 重要。` +
     '<code>sys_work_q_init</code> 由 <code>K_KERNEL_INIT_POST</code> 登記，在開機初始化時執行。工作佇列的結構：',
     { cite: [SWQ, 'K_KERNEL_INIT_POST(sys_work_q_init);'] })
  .code({
    file: KH, fn: 'struct k_work_q {', near: 5124,
    skip: [['#if defined(CONFIG_WORKQUEUE_WORK_TIMEOUT)', '#endif /* defined(CONFIG_WORKQUEUE_WORK_TIMEOUT) */'], ['/* All the following fields must be accessed only while the', '*/']],
    focus: {
      th: { has: 'struct k_thread thread;', refs: ['q-t'] },
      p: { has: 'sys_slist_t pending;', refs: ['q-pend'] },
      n: { has: '_wait_q_t notifyq;', refs: ['q-nq'] },
      f: { has: 'uint32_t flags;', near: 5150, refs: ['q-f'] },
    },
  })
  .p(`最前面的 ${r('q-t', '<code>thread</code>')} 就是 sysworkq 這個執行緒的結構，<code>thread_id</code> 指回它，所以兩者位址相同。${r('q-pend', '<code>pending</code>')} 是排隊的工作串列，${r('q-nq', '<code>notifyq</code>')} 是一個等待佇列（<code>_wait_q_t</code>），空閒的工作執行緒就睡在這裡。執行緒的主迴圈每一圈先看 <code>pending</code>，拿不到工作時這樣睡：`)
  .code({
    file: WORK, fn: 'static void work_queue_main(void *workq_ptr, void *p2, void *p3)', from: 'if (work == NULL) {', to: '}', toNear: 744,
    skip: [["/* Nothing's had a chance to add work since we took", '*/']],
    focus: { w: { has: '(void)z_sched_wait(&work_lock, key, &queue->notifyq,', refs: ['q-st', 'q-nq'] } },
  })
  .p(`${r('q-st', '<code>z_sched_wait</code>')} 把自己放進 <code>notifyq</code>、狀態設成 PENDING，然後換別人跑。等有人叫醒它，就 <code>continue</code> 回到迴圈開頭，再看一次 <code>pending</code>。`)
  .fig({
    type: 'struct', id: 'q0', name: 'k_sys_work_q，送出之前（GDB，B9）',
    fields: [
      { id: 'q-t', name: 'thread_id', val: '&k_sys_work_q.thread', note: '執行緒結構就嵌在佇列最前面' },
      { id: 'q-p', name: 'thread.base.prio', val: '-1', cls: 'hot' },
      { id: 'q-st', name: 'thread.base.thread_state', val: '0x2', note: '_THREAD_PENDING：睡著' },
      { id: 'q-nq', name: 'thread.base.pended_on', val: '&k_sys_work_q.notifyq' },
      { id: 'q-pend', name: 'pending', val: '{head = 0x0, tail = 0x0}', note: '沒有工作' },
      { id: 'q-f', name: 'flags', val: '0x1', note: 'bit 0 STARTED' },
    ],
    caption: 'struct k_work_q 開頭直接內嵌 struct k_thread，因此佇列的位址同時也是 sysworkq 執行緒本身的位址。',
  })
  .conclude('開機時 sys_work_q_init 建立優先級 -1 的 sysworkq；沒有工作時它在 work_queue_main 裡呼叫 z_sched_wait，睡在 notifyq 上。',
    { proof: '<code>run_tracing_workload</code> 斷點：<code>k_sys_work_q.thread.base.thread_state</code> = <code>0x2</code>、<code>pended_on</code> = <code>0x2000055c</code>（<code>&amp;k_sys_work_q.notifyq</code>）、<code>pending</code> 為空、<code>flags</code> = <code>0x1</code>、<code>prio</code> = -1' })

  // ── 3 ────────────────────────────────────────────────
  .section('把工作排進佇列，叫醒工作執行緒', {
    goal: 'k_work_submit 之後，demo_work 在 pending 串列上、flags 是 QUEUED，sysworkq 變成可以執行。',
    problem: '送出工作要做三件事：把 <code>demo_work</code> 接到 <code>pending</code> 串列尾端、在它身上記「排隊中」、把睡在 <code>notifyq</code> 上的執行緒叫醒。' +
      '還要擋掉一個情況：同一件工作已經在排隊，又被送一次，不能在串列上出現兩次。' })
  .code({ file: WORK, fn: 'int k_work_submit(struct k_work *work)',
    focus: { s: { has: 'int ret = z_work_submit_to_queue(&k_sys_work_q, work);', refs: ['s-q'] } } })
  .p(`<code>k_work_submit</code> 就是「送到 ${r('s-q', '<code>k_sys_work_q</code>')}」。<code>B9</code> 沒開 TRACING，前後兩行是空的。往下一層，<code>submit_to_queue_locked</code> 先看工作的狀態：`)
  .code({
    file: WORK, fn: 'static int submit_to_queue_locked(struct k_work *work,', from: 'if (flag_test(&work->flags, K_WORK_CANCELING_BIT)) {', to: '}', toNear: 358,
    skip: [['/* Disallowed */', 'ret = -EBUSY;'], ['/* If no queue specified resubmit to last queue.', '}'], ['/* If the work is currently running we have to use the', '}']],
    focus: {
      chk: { has: '} else if (!flag_test(&work->flags, K_WORK_QUEUED_BIT)) {', refs: ['s-f'] },
      sub: { has: 'int rc = queue_submit_locked(*queuep, work);', refs: ['s-pend'] },
      set: { has: 'flag_set(&work->flags, K_WORK_QUEUED_BIT);', refs: ['s-f'] },
      q:   { has: 'work->queue = *queuep;', refs: ['s-q'] },
    },
  })
  .p(`${r('s-f', '只有 <code>QUEUED</code> 還沒設')}才真的送出；已經在排隊就什麼都不做，回傳 0。送出成功後設 <code>QUEUED</code>、把 ${r('s-q', '<code>queue</code>')} 記成 <code>k_sys_work_q</code>。中間略過的兩段處理「沒指定佇列」和「工作正在執行」的情況。真正接上串列的是 <code>queue_submit_locked</code>：`)
  .code({
    file: WORK, fn: 'static inline int queue_submit_locked(struct k_work_q *queue,', from: 'if (!flag_test(&queue->flags, K_WORK_QUEUE_STARTED_BIT)) {', to: '}', toNear: 289,
    focus: {
      ap: { has: 'sys_slist_append(&queue->pending, &work->node);', refs: ['s-pend'] },
      nt: { has: '(void)notify_queue_locked(queue);', refs: ['s-st'] },
    },
  })
  .p(`佇列要已經啟動、沒有在排空（drain）或被塞住（plug）。通過後 ${r('s-pend', '<code>sys_slist_append</code>')} 把 <code>demo_work.node</code> 接到 <code>pending</code> 尾端，然後 ${r('s-st', '<code>notify_queue_locked</code>')} 叫醒等的人：`)
  .code({ file: WORK, fn: 'static inline bool notify_queue_locked(struct k_work_q *queue)',
    focus: { wk: { has: 'rv = z_sched_wake(&queue->notifyq, 0, NULL);', refs: ['s-st'] } } })
  .p(`<code>z_sched_wake</code> 從 <code>notifyq</code> 取出第一個等待的執行緒，讓它變成可以執行，放進 ready queue。sysworkq 的優先級比 <code>thread_a</code> 高，所以 <code>ready_q.cache</code> 變成 sysworkq。`)
  .fig({
    type: 'struct', id: 'q1', name: '送出後、z_reschedule 之前（GDB，work.c:390）',
    fields: [
      { id: 's-f', name: 'demo_work.flags', val: '0x4', note: 'bit 2 QUEUED', cls: 'hot' },
      { id: 's-q', name: 'demo_work.queue', val: '&k_sys_work_q' },
      { id: 's-pend', name: 'k_sys_work_q.pending', val: 'head = tail = &demo_work.node', note: '唯一一件', cls: 'hot' },
      { id: 's-st', name: 'sysworkq 的 thread_state', val: '0x80', note: '_THREAD_QUEUED：在 ready queue 裡；pended_on = 0x0' },
      { id: 's-c', name: '_kernel.ready_q.cache', val: 'sysworkq' },
      { id: 's-cur', name: '_kernel.cpus[0].current', val: 'thread_a（prio 7）' },
    ],
    caption: '這是呼叫 z_reschedule 前一刻的快照：sysworkq 已被叫醒並寫進 ready_q.cache，但處理器還在低優先級的 thread_a 手上。',
  })
  .conclude('submit_to_queue_locked 設 QUEUED、queue_submit_locked 把 demo_work 接到 pending 尾端並叫醒 sysworkq；這時 sysworkq 已在 ready queue，cache 指向它，但 CPU 還在 thread_a。',
    { proof: '<code>work.c:390</code> 斷點：<code>demo_work.flags</code> = <code>0x4</code>、<code>pending</code> = <code>{0x20000008, 0x20000008}</code>、sysworkq <code>thread_state</code> = <code>0x80</code>、<code>pended_on</code> = <code>0x0</code>、<code>cache</code> = <code>0x20000498</code>、<code>current</code> = <code>0x200000d0</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('換工作執行緒上場，呼叫 handler', {
    goal: 'thread_a 還在 k_work_submit 裡，sysworkq 就搶到 CPU，取出 demo_work、設 RUNNING、呼叫 handler。',
    problem: '上一節結束時，比較重要的 sysworkq 已經能跑，CPU 卻還在 <code>thread_a</code>。要有人檢查「該不該換人」，然後 sysworkq 要從 <code>z_sched_wait</code> 醒來，拿到那件工作。' })
  .code({
    file: WORK, fn: 'int z_work_submit_to_queue(struct k_work_q *queue,', from: 'int ret = submit_to_queue_locked(work, &queue);', to: '}', toNear: 393,
    focus: { rs: { has: 'z_reschedule(&work_lock, key);', refs: ['h-sw'] } },
  })
  .p(`送出成功時 <code>ret</code> 大於 0：一般是 1；如果工作正在執行時又被送一次，是 2。這次是 1，所以呼叫 ${r('h-sw', '<code>z_reschedule</code>')}。上回看過它裡面的 <code>resched</code>：不在 ISR 裡、中斷沒鎖，而且 cache ≠ current，所以呼叫 <code>z_swap</code>，經過 Ch4 的 PendSV 換成 sysworkq。` +
     'sysworkq 從 <code>z_sched_wait</code> 返回，<code>continue</code> 回到迴圈開頭：',
     { cite: [[WORK, 'ret = 2;'], [SCHED, 'if (resched(key.key) && need_swap()) {']] })
  .code({
    file: WORK, fn: 'static void work_queue_main(void *workq_ptr, void *p2, void *p3)', from: 'node = sys_slist_get(&queue->pending);', to: '}', toNear: 732,
    skip: [['} else if (flag_test_and_clear(&queue->flags,', ';', 709, 731], ['/* Mark that there\'s some work active that\'s', '*/'], ['/* Static code analysis tool can raise a false-positive violation', '*/']],
    focus: {
      g:  { has: 'node = sys_slist_get(&queue->pending);', refs: ['h-pend'] },
      b:  { has: 'flag_set(&queue->flags, K_WORK_QUEUE_BUSY_BIT);', refs: ['h-qf'] },
      rn: { has: 'flag_set(&work->flags, K_WORK_RUNNING_BIT);', refs: ['h-f'] },
      cq: { has: 'flag_clear(&work->flags, K_WORK_QUEUED_BIT);', refs: ['h-f'] },
    },
  })
  .p(`${r('h-pend', '<code>sys_slist_get</code>')} 從串列頭拿出 <code>demo_work.node</code>；<code>CONTAINER_OF</code> 從 <code>node</code> 的位址算回整個 <code>struct k_work</code>（<code>node</code> 是第一個欄位，所以位址相同）。接著${r('h-f', '設 <code>RUNNING</code>、清 <code>QUEUED</code>')}，佇列也${r('h-qf', '設 <code>BUSY</code>')}。略過的是佇列正在排空或要停止時走的分支。放開鎖之後才呼叫 handler：`)
  .code({
    file: WORK, fn: 'static void work_queue_main(void *workq_ptr, void *p2, void *p3)', from: '__ASSERT_NO_MSG(handler != NULL);', to: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_work, handler, work);',
    focus: { c: { has: 'handler(work);', refs: ['h-bt'] } },
  })
  .p(`${r('h-bt', '<code>handler(work)</code>')} 是在 sysworkq 這個執行緒裡執行的：IPSR 是 0，這裡可以等待、可以拿 mutex（互斥鎖，一次只讓一個執行緒持有，Ch8 詳講）。<b>但等待有代價</b>：整個佇列只有 sysworkq 這一個執行緒，handler 返回之前，排在後面的工作都不能執行，而所有用 <code>k_work_submit</code> 的程式都共用這個佇列。handler 返回後，迴圈清掉 <code>RUNNING</code> 和 <code>BUSY</code>，再回去看 <code>pending</code>；空了就又睡回 <code>notifyq</code>。`,
     { cite: [WQD, 'its queue until the handler function finishes executing.'] })
  .fig({
    type: 'struct', id: 'h1', name: 'demo_work_handler 斷點（GDB，B9）',
    fields: [
      { id: 'h-sw', name: '_kernel.cpus[0].current', val: 'sysworkq', cls: 'hot' },
      { id: 'h-f', name: 'demo_work.flags', val: '0x1', note: 'bit 0 RUNNING；QUEUED 已清', cls: 'hot' },
      { id: 'h-pend', name: 'k_sys_work_q.pending', val: '{head = 0x0, tail = 0x0}', note: '已被取走' },
      { id: 'h-qf', name: 'k_sys_work_q.flags', val: '0x3', note: 'STARTED | BUSY' },
      { id: 'h-bt', name: 'IPSR', val: '0', note: '執行緒模式，不是 ISR' },
    ],
    caption: '換上 sysworkq 後，IPSR 為 0（一般執行緒模式），demo_work 已從 pending 取下並改標 RUNNING。handler 內可以呼叫會等待的 API，但後面的工作會跟著一起等。',
  })
  .conclude('z_reschedule 讓優先級 -1 的 sysworkq 搶到 CPU；work_queue_main 取出 demo_work、設 RUNNING、清 QUEUED，在執行緒模式呼叫 demo_work_handler。',
    { proof: '<code>demo_work_handler</code> 斷點：<code>demo_work.flags</code> = <code>0x1</code>、<code>pending</code> 為空、<code>k_sys_work_q.flags</code> = <code>0x3</code>、IPSR = 0、<code>current</code> = <code>0x20000498</code>；<code>bt</code>：<code>demo_work_handler</code> ← <code>work_queue_main (work.c:754)</code> ← <code>z_thread_entry</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('從中斷到 handler：把整章接起來', {
    goal: '看清楚一個驅動怎麼把這 6 回串起來：硬體中斷 → ISR 只做最少的事 → k_work_submit → 工作執行緒做剩下的事。',
    problem: '<code>B9</code> 的範例從執行緒送出工作。真實驅動通常是在 ISR 裡送出：ISR 讀完硬體、清掉中斷，把後續交給 <code>k_work</code>。在 ISR 裡呼叫 <code>k_work_submit</code> 時，上一節的 <code>z_reschedule</code> 會怎麼做？這一節改用本教材的範例 <code>B10</code>，它在計時器 ISR 裡送出工作。' })
  .code({
    file: 'apps/lab/src/main.c', fn: 'void lab_timer_isr(struct k_timer *timer)',
    focus: { sub: { has: 'submit_ret = k_work_submit(&lab_work);', refs: ['f-isr'] } },
  })
  .code({
    file: WORK, fn: 'static inline int queue_submit_locked(struct k_work_q *queue,', from: 'bool chained = (_current == queue->thread_id) && !k_is_in_isr();', to: 'bool chained = (_current == queue->thread_id) && !k_is_in_isr();',
    focus: { ch: { has: 'bool chained = (_current == queue->thread_id) && !k_is_in_isr();', refs: ['f-isr'] } },
  })
  .p(`工作佇列的程式碼本身就考慮到 ISR：判斷「是不是工作執行緒自己送的」時，要先排除 ${r('f-isr', '<code>k_is_in_isr()</code>')}，因為${r('f-hw', '硬體中斷')}經${r('f-vt', '向量表')}與 ${r('f-wr', '<code>_isr_wrapper</code>')} 進來執行 ISR 時，<code>_current</code> 是被打斷的執行緒，可能剛好就是工作執行緒。` +
     `<code>k_work_submit</code> 這條路上只有 spinlock（一種很短的鎖：拿鎖時關中斷，拿不到也不會睡著），沒有任何等待，所以 ISR 可以呼叫它。上回看過，<code>resched</code> 在 ISR 裡回傳 false，<code>z_reschedule</code> 不當場換人；ISR 結束時 ${r('f-ex', '<code>z_arm_exc_exit</code>')} 看到 cache ≠ current，設 PendSV，等所有 ISR 返回後才換成 ${r('f-wq', '<code>sysworkq</code>')} 呼叫 ${r('f-h', '<code>handler(work)</code>')}。`)
  .p('<code>B10</code> 的入口和上面說的有一點不同。它用的是 SysTick（例外 15），不是外部中斷：向量表第 15 格直接放 <code>sys_clock_isr</code>，不經過 <code>_isr_wrapper</code>。<code>sys_clock_isr</code> 呼叫計時器的到期函式 <code>lab_timer_isr</code>，最後自己呼叫 <code>z_arm_int_exit</code>（上回說過，就是 <code>z_arm_exc_exit</code>）。從 <code>k_work_submit</code> 開始，兩種入口走的路完全相同。',
     { cite: [TICK, '__attribute__((interrupt("IRQ"))) void sys_clock_isr(void)'] })
  .fig({
    type: 'table', id: 'cmp', title: '同一個 k_work_submit，從執行緒送和從 ISR 送',
    cols: ['', 'thread_a 送出（B9）', '計時器 ISR 送出（B10）'],
    rows: [
      { cells: ['<code>k_is_in_isr()</code>', '0（IPSR = 0）', '1（IPSR = 15，SysTick）'] },
      { cells: ['<code>resched()</code>', 'true', 'false'] },
      { cells: ['<code>z_reschedule</code>', '呼叫 <code>z_swap</code>，當場換人', '不換人，直接返回'] },
      { cells: ['誰讓工作執行緒上場', '<code>z_swap</code>', 'ISR 收尾的 <code>z_arm_exc_exit</code>：cache ≠ current 時設 PendSV'], cls: 'hot' },
      { cells: ['handler 什麼時候跑', '<code>k_work_submit</code> 返回之前', '所有 ISR 都返回之後'] },
    ],
    caption: '執行緒送出時當場透過 z_swap 讓位；ISR 送出時只改好 ready_q.cache，把真正的換人留給中斷收尾的 PendSV。B10 的 IPSR、cache、current 是 GDB 讀到的，其他由原始碼得出。',
  })
  .p('從 ISR 送出時，事情分散在三個地方發生。照時間排開，每一列是 <code>B10</code> 上一個 GDB 停點：')
  .fig({
    type: 'table', id: 'when', title: '從 ISR 送出一件工作的時間順序（B10，GDB）',
    cols: ['停在哪裡', 'CPU 正在處理', 'current', '接下來發生的事'],
    rows: [
      { cells: ['① <code>lab_timer_isr</code>', '例外 15（SysTick）', 'idle', '呼叫 <code>k_work_submit</code>：工作排進佇列、叫醒 sysworkq'] },
      { cells: ['② <code>z_arm_exc_exit</code>', '還在同一個 ISR', 'idle；<code>cache</code> 已是 sysworkq', '<code>lab_work.flags</code> 已是 <code>0x4</code>（QUEUED）。cache ≠ current，所以設 PendSV'], cls: 'hot' },
      { cells: ['③ <code>z_arm_pendsv</code>', '例外 14（PendSV）', 'idle，正要換掉', '存下 idle 的暫存器，換成 sysworkq（Ch4）'], cls: 'hot' },
      { cells: ['④ <code>lab_work_handler</code>', '沒有例外（IPSR = 0）', 'sysworkq', '在執行緒模式做剩下的事'] },
    ],
    caption: '①② 是同一個 ISR，③ 換人，④ 才是執行緒。工作在 ① 就送出了，卻要到 ④ 才開始做。③ 的 current 沒有單獨量，由 ② 和 Ch4 的程式碼推得。',
  })
  .fig({
    type: 'flow', id: 'all', title: '一個中斷的後續工作怎麼被執行（第 1–6 回）',
    nodes: [
      { id: 'f-hw', label: 'IRQ n 發生', sub: 'NVIC pending', kind: 'hw', col: 0, row: 0 },
      { id: 'f-vt', label: '向量表第 16+n 格', sub: '第 1–3 回', kind: 'mem', col: 1, row: 0 },
      { id: 'f-wr', label: '_isr_wrapper', sub: '查 _sw_isr_table（第 4 回）', kind: 'code', col: 2, row: 0 },
      { id: 'f-isr', label: 'ISR', sub: 'k_work_submit；不能等待', kind: 'code', col: 2, row: 1 },
      { id: 'f-ex', label: 'z_arm_exc_exit', sub: 'cache ≠ current → PendSV', kind: 'code', col: 1, row: 1 },
      { id: 'f-wq', label: 'sysworkq', sub: 'work_queue_main 取出 work', kind: 'code', col: 0, row: 1 },
      { id: 'f-h', label: 'handler(work)', sub: '執行緒模式，可以等待', kind: 'ok', col: 0, row: 2 },
    ],
    edges: [
      { from: 'f-hw', to: 'f-vt', kind: 'pass' },
      { from: 'f-vt', to: 'f-wr', kind: 'call' },
      { from: 'f-wr', to: 'f-isr', kind: 'call' },
      { from: 'f-isr', to: 'f-ex', kind: 'pass' },
      { from: 'f-ex', to: 'f-wq', kind: 'pass' },
      { from: 'f-wq', to: 'f-h', kind: 'call' },
    ],
    caption: '上半部（前五格）在中斷模式快速收尾，下半部（後兩格）切回執行緒模式慢慢做完可等待的工作。',
  })
  .conclude('ISR 只做讀硬體和 k_work_submit；submit 不會等待，ISR 裡也不當場換人，而是由 z_arm_exc_exit 設 PendSV，返回後由工作執行緒呼叫 handler。',
    { proof: '<code>B10</code>，計時器 ISR 呼叫 <code>k_work_submit</code>：ISR 裡 IPSR=15、current 是 idle。到 <code>z_arm_exc_exit</code>：<code>lab_work.flags</code>=<code>0x4</code>（QUEUED）、cache 已是 sysworkq、current 仍是 idle。接著進入 PendSV（VECTACTIVE=14）。handler 裡 IPSR=0、current 是 sysworkq' })

  .verify('<code>thread_a</code> 呼叫一次 <code>k_work_submit(&amp;demo_work)</code>，回傳值是 1；四個時間點在 GDB 量到：',
    { fig: {
      type: 'table', id: 'tl', title: 'demo_work 與 sysworkq 的狀態（B9）',
      cols: ['時間點', 'demo_work.flags', 'pending', 'sysworkq', '誰在跑'],
      rows: [
        { cells: ['送出之前', '<code>0x0</code>', '空', 'PENDING（<code>0x2</code>）睡在 notifyq', 'thread_a'] },
        { cells: ['<code>z_reschedule</code> 之前', '<code>0x4</code> QUEUED', '<code>demo_work</code>', '在 ready queue（<code>0x80</code>），cache 指向它', 'thread_a'], cls: 'hot' },
        { cells: ['handler 裡', '<code>0x1</code> RUNNING', '空', '執行中，IPSR = 0', 'sysworkq'], cls: 'hot' },
        { cells: ['<code>k_sem_take</code> 返回後', '<code>0x0</code>', '空', 'PENDING（<code>0x2</code>）又睡回 notifyq', 'thread_a'] },
      ],
    } })
  .emit();
