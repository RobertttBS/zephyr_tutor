// 第 6 回：叫醒一個人，或等到逾時（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'apps/lab/src/main.c';
const SCH = 'zephyr/kernel/sched.c';
const SEM = 'zephyr/kernel/sem.c';
const KSH = 'zephyr/kernel/include/ksched.h';
const TQ = 'zephyr/kernel/include/timeout_q.h';
const TO = 'zephyr/kernel/timeout.c';

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，執行緒帶著鎖排進 wait queue，換人的那一刻才打開中斷，所以叫醒不會落空。睡著之前，<code>arch_swap</code> 已經把回傳值寫成 <code>-EAGAIN</code>。現在輪到叫醒的一方。')

  // ── 1 ────────────────────────────────────────────────
  .section('把名額直接交給等待的人', {
    goal: '有人在等時，give 不改計數，直接叫醒排頭。',
    problem: '<code>wait_high</code> 和 <code>wait_low</code> 都在等 <code>lab_sem</code>，現在 main 呼叫 <code>k_sem_give</code>。如果只把 <code>count</code> 加 1，等 high 醒來再自己減 1，中間這個名額可能被別的執行緒先拿走，high 就白醒了。' })
  .code({
    file: SEM, fn: 'void z_impl_k_sem_give(struct k_sem *sem)',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem);', 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem);']],
    focus: {
      w: { has: 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {', refs: ['g-w'] },
      c: { has: 'sem->count += (sem->count != sem->limit) ? 1U : 0U;', refs: ['g-c'] },
      r: { has: 'z_reschedule(lock, key);' },
    },
  })
  .p(`兩條路只走一條：${r('g-w', '有人在等')}，就叫醒他；${r('g-c', '沒有人在等')}，才把計數加 1。所以名額是<b>直接交接</b>的，不會先放回架上讓大家搶。`)
  .fig({
    type: 'table', id: 'give', title: 'k_sem_give 的兩條路',
    cols: ['wait queue', '做什麼', 'count'],
    rows: [
      { id: 'g-w', cells: ['有人', '叫醒排頭，名額給他', '維持 0'], cls: 'hot' },
      { id: 'g-c', cells: ['空的', '沒有人可以叫醒', '加 1，最多到 limit'] },
    ],
    caption: '範例走第一列：第一次 give 前後 count 都是 0。',
  })
  .conclude('有人在等時，k_sem_give 直接叫醒排頭，count 維持 0；沒有人在等，才把 count 加 1。',
    { proof: 'GDB：give 之前 <code>count=0</code>，第一次 give 的 <code>z_sched_wake</code> 之後 <code>count=0</code>（<code>verify/ch07-lab.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('叫醒時改三個地方', {
    goal: '看懂 z_sched_wake 怎麼讓一個睡著的執行緒重新能跑，並知道自己成功了。',
    problem: '睡著時改了什麼，叫醒就要還原什麼：離開 wait queue、清掉 PENDING、回到 ready queue。另外還要告訴它「你是被叫醒的，不是等太久」。睡著的執行緒不能執行程式，這句話要寫在哪裡給它？' })
  .code({
    file: KSH, fn: 'static ALWAYS_INLINE bool z_sched_wake(_wait_q_t *wait_q, int swap_retval, void *swap_data)',
    focus: {
      u: { has: 'thread = z_unpend_first_thread_locked(wait_q);', refs: ['w-q', 'w-st'] },
      v: { has: 'z_thread_return_value_set_with_data(thread,', refs: ['w-ret'] },
      r: { has: 'z_sched_ready_locked(thread);', refs: ['w-rq'] },
    },
  })
  .p(`三個動作：${r('w-q', '取出排頭')}（順便取消它的逾時計時）、${r('w-ret', '寫好回傳值')}、${r('w-rq', '放回 ready queue')}。`,
     { cite: [KSH, '(void)z_try_abort_thread_timeout(thread);', 337] })
  .p('回傳值寫在執行緒結構的 <code>arch.swap_return_value</code>，也就是上一回 <code>arch_swap</code> 預先寫入 <code>-EAGAIN</code>（-11）的那個欄位。high 醒來時，從 <code>arch_swap</code> 的最後一行繼續執行，讀到的就是現在寫的 0。這個值一路往上傳，成為 <code>k_sem_take</code> 的回傳值。')
  .fig({
    type: 'struct', id: 'wake', title: '第一次 give 的 z_sched_wake 前後（GDB，B10）',
    structs: [
      { name: '叫醒前', fields: [
        { id: 'w-ret0', name: 'high：swap_return_value', val: '-11', note: '-EAGAIN，睡前預先寫好' },
        { id: 'w-st0', name: 'high：thread_state', val: '0x02', note: 'PENDING' },
        { id: 'w-q0', name: 'wait queue 排頭', val: 'high', note: '後面是 low' },
        { id: 'w-rq0', name: 'ready queue 的 bitmask', val: '0x10000', note: '只有 main（第 16 格）' },
      ] },
      { name: '叫醒後', fields: [
        { id: 'w-ret', name: 'high：swap_return_value', val: '0', note: '改成「成功」', cls: 'hot' },
        { id: 'w-st', name: 'high：thread_state', val: '0x80', note: 'QUEUED：能跑了', cls: 'hot' },
        { id: 'w-q', name: 'wait queue 排頭', val: 'low', note: 'high 離開了', cls: 'hot' },
        { id: 'w-rq', name: 'ready queue 的 bitmask', val: '0x210000', note: '多了 high（第 21 格）', cls: 'hot' },
      ] },
    ],
    caption: '格號 = 優先級 + 16：main 是 0 + 16，high 是 5 + 16。',
  })
  .conclude('z_sched_wake 取出排頭、把回傳值從 -11 改成 0、放回 ready queue；high 之後醒來，k_sem_take 就回傳 0。',
    { proof: 'GDB：<code>high swap_ret=-11</code> → <code>0</code>，<code>high state=0x2</code> → <code>0x80</code>，<code>bitmask=0x10000</code> → <code>0x210000</code>；序列埠 <code>order=HL ret=0,0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('叫醒之後，不一定馬上換人', {
    goal: '分清楚「能跑了」和「正在跑」。',
    problem: 'high 已經回到 ready queue，但 CPU 還在 main 手上。give 的最後一步 <code>z_reschedule</code> 要決定：現在就換過去，還是讓 main 繼續？' })
  .code({
    file: SCH, fn: 'static void reschedule(struct k_spinlock *lock, k_spinlock_key_t key)',
    title: 'z_reschedule（實體是 reschedule）',
    focus: {
      c: { has: 'if (resched(key.key) && need_swap()) {', refs: ['n-main', 'n-low'] },
      s: { has: 'z_swap(lock, key);', refs: ['n-low'] },
      u: { has: 'k_spin_unlock(lock, key);', refs: ['n-main'] },
    },
  })
  .p('條件和 Ch6 第 5 回看過的一樣，三個都成立才換人。前兩個由 <code>resched</code> 確認：解鎖後中斷會是開的，而且現在不在 ISR。第三個由 <code>need_swap</code> 確認：<code>ready_q.cache</code> 和目前的執行緒不同。（這裡的 <code>resched</code> 是函式，和第 1 節 <code>k_sem_give</code> 裡的同名變數無關。）',
     { cite: [[SCH, 'return arch_irq_unlocked(key) && !arch_is_in_isr();'], [SCH, 'return new_thread != _current;']] })
  .fig({
    type: 'table', id: 'need', title: '同樣叫醒 high（優先級 5），誰會先跑',
    cols: ['呼叫 give 的人', 'cache 是誰', '結果'],
    rows: [
      { id: 'n-main', cells: ['main（優先級 0），範例的情況', 'main', '不換人，main 繼續做第二次 give'], cls: 'hot' },
      { id: 'n-low', cells: ['優先級 7 的執行緒', 'high', '當場換成 high'] },
      { id: 'n-isr', cells: ['ISR', 'high（假設被打斷的人比較不重要）', '這裡不換，中斷返回時才換（Ch6 第 4 回）'] },
    ],
    caption: '第一列是 GDB 實測；第二、三列依原始碼的條件推得。',
  })
  .p('所以範例裡 main 連續做完兩次 give，把 high 和 low 都叫醒，直到自己 <code>k_msleep</code>，才輪到 high，再輪到 low。')
  .conclude('叫醒只是放回 ready queue；z_reschedule 發現最該跑的仍是 main（優先級 0），就只解鎖、不換人。',
    { proof: 'GDB 停在第一次 give 的 <code>z_reschedule</code>：<code>cache is main=1 high state=0x80</code>（<code>verify/ch07-wait.gdb</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('時間到了，自己醒來', {
    goal: '沒有人 give 時，計時器把執行緒叫醒，k_sem_take 回傳 -EAGAIN。',
    problem: '現在兩個等待者都走了，<code>count</code> 是 0。main 改用 <code>K_MSEC(20)</code> 等同一個 semaphore，但再也沒有人會 give。誰來叫醒它？' })
  .code({
    file: APP, fn: 'void lab_wait_timeout(void)',
    focus: { t: { has: 'timeout_ret = k_sem_take(&lab_sem, K_MSEC(20));', refs: ['o-1'] } },
  })
  .p('答案在上一回的 <code>pend_locked</code>：排進 wait queue 之後，它還呼叫了 <code>z_add_thread_timeout</code>，把執行緒也登記到計時器的清單，並附上時間到時要呼叫的函式 <code>z_thread_timeout</code>。用 <code>K_FOREVER</code> 等待時不會登記。',
     { cite: [[SCH, 'z_add_thread_timeout(thread, timeout);'], [TQ, 'return z_add_timeout(&thread->base.timeout, z_thread_timeout, ticks);'], [TO, 'if (K_TIMEOUT_EQ(timeout, K_FOREVER)) {', 180]] })
  .code({
    file: SCH, fn: 'void z_thread_timeout(struct _timeout *timeout)',
    skip: [['/* A concurrent waker', '*/']],
    focus: { w: { has: 'z_sched_wake_thread_locked(thread);', refs: ['o-3'] } },
  })
  .p('真正叫醒的是它呼叫的 <code>z_sched_wake_thread_locked</code>：')
  .code({
    file: SCH, fn: 'void z_sched_wake_thread_locked(struct k_thread *thread)',
    focus: {
      u: { has: 'unpend_thread_no_timeout(thread);', refs: ['o-3'] },
      r: { has: 'ready_thread(thread);', refs: ['o-3'] },
    },
  })
  .p('做的事和第 2 節幾乎一樣：離開 wait queue、放回 ready queue。但從頭到尾<b>少了一件</b>：沒有任何一行寫回傳值。')
  .fig({
    type: 'table', id: 'to', title: 'main 等 20 ms 直到逾時（GDB，B10）',
    cols: ['時間點', 'main 的狀態', '在 lab_sem 的隊伍裡', 'swap_return_value'],
    rows: [
      { id: 'o-1', cells: ['睡著時', '<code>0x02</code> PENDING', '是，同時掛著 timeout', '-11（預先寫好）'] },
      { id: 'o-2', cells: ['SysTick 裡，進入 <code>z_thread_timeout</code>', '<code>0x02</code> PENDING', '是', '-11'] },
      { id: 'o-3', cells: ['<code>z_thread_timeout</code> 做完', '<code>0x80</code> QUEUED', '否，隊伍空了', '-11（沒有人改過）'], cls: 'hot' },
    ],
    caption: '輸出 wait_timeout: ret=-11。睡著時的 -11 是依 arch_swap 的程式碼寫出，第二列是 GDB 讀到的值。',
  })
  .p('所以 Ch4 第 6 回的規則在這裡用上了：「失敗」是預設答案，只有真的被叫醒，才會有人把它改成 0。這樣逾時的路徑不必多寫一行程式，也不可能忘記寫。')
  .conclude('逾時由計時器中斷呼叫 z_thread_timeout：把執行緒移回 ready queue，但不改回傳值，所以 k_sem_take 回傳預先寫好的 -11（-EAGAIN）。',
    { proof: 'GDB 停在 <code>z_thread_timeout</code>：<code>ipsr=15 main state=0x2 on lab_sem=1 swap_ret=-11</code>；完成後 <code>state=0x80 on lab_sem=0</code>；序列埠 <code>wait_timeout: ret=-11</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('把六回串成一次完整的等待', {
    goal: '從 k_sem_take 走到它返回，說出每一步由哪一個機制負責。',
    problem: '每一回都只看了一小段。現在把它們接起來，跟著 high 從頭走到尾，另外標出逾時的那條路。' })
  .fig({
    type: 'flow', id: 'all', title: '一次等待的兩種結局（第 1–6 回）',
    nodes: [
      { id: 'f-lk', label: 'k_spin_lock', sub: '關中斷（第 1、2 回）', kind: 'code', col: 0, row: 0 },
      { id: 'f-pd', label: 'z_pend_curr', sub: '排隊、換人（第 5 回）', kind: 'code', col: 1, row: 0 },
      { id: 'f-wq', label: 'wait_q', sub: '依優先級排（第 4 回）', kind: 'mem', col: 2, row: 0 },
      { id: 'f-wk', label: 'z_sched_wake', sub: '有人 give：寫 0', kind: 'ok', col: 1, row: 1 },
      { id: 'f-to', label: 'z_thread_timeout', sub: '時間到：保持 -11', kind: 'bad', col: 2, row: 1 },
      { id: 'f-rq', label: 'ready queue', sub: '等排程器選中（Ch5）', kind: 'mem', col: 1, row: 2 },
      { id: 'f-rt', label: 'k_sem_take 返回', sub: '0 或 -EAGAIN', kind: 'ok', col: 0, row: 2 },
    ],
    edges: [
      { from: 'f-lk', to: 'f-pd', kind: 'call' },
      { from: 'f-pd', to: 'f-wq', kind: 'data' },
      { from: 'f-wq', to: 'f-wk', kind: 'pass' },
      { from: 'f-wq', to: 'f-to', kind: 'drop' },
      { from: 'f-wk', to: 'f-rq', kind: 'data' },
      { from: 'f-to', to: 'f-rq', kind: 'data' },
      { from: 'f-rq', to: 'f-rt', kind: 'pass' },
    ],
    caption: '兩條路都回到 ready queue，差別只有回傳值。',
  })
  .p(`${r('f-lk', '鎖')} 保證檢查和${r('f-pd', '排隊')}之間沒有空檔，${r('f-wq', '隊伍')}決定先叫醒誰，最後由${r('f-wk', '別人')}或${r('f-to', '計時器')}送回 ${r('f-rq', 'ready queue')}。`)
  .p('這套機制不只給 semaphore 用。mutex、message queue 的等待也呼叫 <code>z_pend_curr</code>，差別只在各自檢查什麼條件、叫醒時交出什麼東西。這就是 Ch8 的內容。',
     { cite: [['zephyr/kernel/mutex.c', 'int got_mutex = z_pend_curr(&mutex_lock, key, &mutex->wait_q, timeout);'], ['zephyr/kernel/msg_q.c', 'result = z_pend_curr(&msgq->lock, key, &msgq->wait_q, timeout);', 250]] })
  .aside('照初學者順序（Ch1 → Ch3 → … → Ch7）讀到這裡的人，還沒讀的是 Ch2：它講設定檔怎麼變成 C 巨集。照章號順序讀的人，接著讀 Ch8。', { kind: 'note', title: '接下來讀哪一章' })
  .conclude('等待的共用流程是：上鎖檢查、排進 wait queue、換人，再由 z_sched_wake 或 z_thread_timeout 放回 ready queue；回傳值說明是哪一種結局。',
    { proof: '同一次執行的兩種結局：<code>wait_queue: order=HL ret=0,0</code> 和 <code>wait_timeout: ret=-11</code>（<code>verify/serial.sh</code>）' })

  .verify('<p>執行 <code>verify/serial.sh</code>，同一個 <code>lab_sem</code> 出現兩種結局：</p>', { fig: {
    type: 'table', id: 'vt', title: '兩種醒來的方式',
    cols: ['', '被 give 叫醒（high、low）', '等到逾時（main）'],
    rows: [
      { id: 'v-who', cells: ['誰放回 ready queue', '<code>z_sched_wake</code>', '<code>z_thread_timeout</code>（SysTick 裡）'] },
      { id: 'v-ret', cells: ['回傳值', '<b>0</b>', '<b>-11</b>（-EAGAIN）'], cls: 'hot' },
      { id: 'v-out', cells: ['輸出', '<code>order=HL ret=0,0</code>', '<code>wait_timeout: ret=-11</code>'] },
    ],
  } })
  .emit();
