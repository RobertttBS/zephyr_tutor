// 第 4 回：把等待的執行緒依優先級排好
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'apps/lab/src/main.c';
const K = 'zephyr/include/zephyr/kernel.h';
const KS = 'zephyr/include/zephyr/kernel_structs.h';
const TH = 'zephyr/include/zephyr/kernel/thread.h';
const SCH = 'zephyr/kernel/sched.c';
const PQ = 'zephyr/kernel/include/priority_q.h';
const KC = 'zephyr/kernel/Kconfig';

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>k_sched_lock</code> 擋其他執行緒，<code>irq_lock</code> 連中斷一起擋。兩者都是「不想被打斷」時用的。這一回換成相反的情況：執行緒發現條件不成立，自己要讓出 CPU 去等。')

  // ── 1 ────────────────────────────────────────────────
  .section('給每個等待對象一份名單', {
    goal: '每個 semaphore 自己帶著一條串列，記錄誰在等它。',
    problem: '執行緒呼叫 <code>k_sem_take</code>，但計數是 0。它讓出 CPU 之後，將來有人 give 時，核心必須找得到它。' +
      '如果只有一份全系統的等待名單，每次 give 都要從頭找「誰在等這一個 semaphore」。比較好的做法是：<b>等誰，就記在誰身上</b>。' })
  .code({
    file: K, fn: 'struct k_sem {', near: 4015,
    skip: [['/**', '*/'], ['#ifdef CONFIG_OBJ_CORE_SEM', '*/']],
    focus: { wq: { has: '_wait_q_t wait_q;', refs: ['e-h', 'e-t'] }, cnt: { has: 'unsigned int count;', refs: ['e-c'] } },
  })
  .p(`第一個欄位就是名單，型別是 <code>_wait_q_t</code>。mutex、message queue 這些會讓人等待的核心物件，裡面也都有同一種欄位（Ch8）。它的內容：`,
     { cite: [[K, '/** Mutex wait queue */'], [K, '/** Message queue wait queue */']] })
  .code({
    file: KS, fn: 'typedef struct {', near: 329, end: '#define Z_WAIT_Q_INIT(wait_q) { SYS_DLIST_STATIC_INIT(&(wait_q)->waitq) }',
    title: '_wait_q_t（節錄）',
    focus: { l: { has: 'sys_dlist_t waitq;', refs: ['e-h', 'e-t'] } },
  })
  .p('<code>sys_dlist_t</code> 是 Ch5 第 4 回看過的雙向串列，只有 <code>head</code> 和 <code>tail</code> 兩個指標，共 8 B。沒有人等的時候，兩個指標都<b>指回自己</b>，這就是「空」的意思。')
  .fig({
    type: 'struct', id: 'empty', name: 'lab_sem（還沒有人等，GDB，B10）',
    fields: [
      { id: 'e-h', name: 'wait_q.waitq.head', type: 'sys_dnode_t *', val: '&lab_sem.wait_q', note: '指回自己 = 空', cls: 'hot' },
      { id: 'e-t', name: 'wait_q.waitq.tail', type: 'sys_dnode_t *', val: '&lab_sem.wait_q', note: '指回自己 = 空', cls: 'hot' },
      { id: 'e-c', name: 'count', type: 'unsigned int', val: '0', note: '沒有名額，take 就要等' },
      { id: 'e-m', name: 'limit', type: 'unsigned int', val: '2', note: '計數上限' },
    ],
    caption: 'lab_sem 用 K_SEM_DEFINE(lab_sem, 0, 2) 定義，開機時 head 和 tail 就已經指回自己。',
  })
  .conclude('每個 semaphore 的第一個欄位 wait_q 是 8 B 的雙向串列，只記等這個 semaphore 的執行緒；沒有人等時 head 和 tail 指回自己。',
    { proof: 'GDB 停在 <code>lab_wait_queue</code>：<code>head is self=1 tail is self=1 sizeof(_wait_q_t)=8</code>（<code>verify/ch07-wait.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓執行緒從一個隊伍走到另一個隊伍', {
    goal: '等待中的執行緒離開 ready queue，進入 wait queue，排程器不會再選到它。',
    problem: '光是記進 wait queue 還不夠。如果它還留在 ready queue，排程器下一次選人又會選到它。所以要同時做三件事：從 ready queue 拿掉、標記狀態、接到 wait queue。' })
  .code({
    file: SCH, fn: 'static void add_to_waitq_locked(struct k_thread *thread, _wait_q_t *wait_q)', near: 263,
    focus: {
      un:  { has: 'unready_thread(thread);', refs: ['m-bit', 'm-q'] },
      pe:  { has: 'z_mark_thread_as_pending(thread);', refs: ['m-st'] },
      on:  { has: 'thread->base.pended_on = wait_q;', refs: ['m-on'] },
      add: { has: '_priq_wait_add(&wait_q->waitq, thread);', refs: ['m-q'] },
    },
  })
  .p(`依序是：${r('m-bit', '離開 ready queue')}、${r('m-st', '狀態改成 PENDING')}（等待中，bit 1，值是 <code>0x02</code>）、${r('m-on', '記下在等誰')}，最後${r('m-q', '接上 wait queue')}。函式名稱的 <code>_locked</code> 表示呼叫者必須已經拿著排程器的鎖。`)
  .p('接上去用的是哪一個節點？答案在 <code>struct _thread_base</code> 的第一個欄位：')
  .code({
    file: TH, fn: 'union {', near: 49, end: '_wait_q_t *pended_on;', title: 'struct _thread_base（節錄）',
    focus: { n: { has: 'sys_dnode_t qnode_dlist;', refs: ['m-q'] }, on: { has: '_wait_q_t *pended_on;', refs: ['m-on'] } },
  })
  .p('就是 <code>qnode_dlist</code>，和接 ready queue 用的<b>是同一個節點</b>。一個節點不可能同時接在兩條串列上，所以執行緒不會同時在兩個隊伍裡。這也省了記憶體：不管系統有幾個 semaphore，每個執行緒都只需要一組指標。')
  .aside('原始碼註解說 <code>pended_on</code> 只有樹狀的 wait queue 才需要，但 <code>B10</code> 用串列，一樣會讀它：逾時叫醒時，核心用它判斷執行緒是不是還在隊伍裡（第 6 回第 4 節的程式碼會看到）。', { kind: 'note', title: 'pended_on 的註解和程式不同' })
  .fig({
    type: 'struct', id: 'move', title: 'wait_high（優先級 5）開始等待的前後（GDB，B10）',
    structs: [
      { name: '進入 z_pend_curr 時', fields: [
        { id: 'm-st0', name: 'thread_state', val: '0x80', note: 'QUEUED：在 ready queue' },
        { id: 'm-q0', name: 'qnode_dlist', val: '接在 ready queue 的第 21 格', note: '格號 = 5 + 16' },
        { id: 'm-b0', name: 'ready queue 的 bitmask', val: '0x200000', note: '只有第 21 位是 1' },
      ] },
      { name: '等待中', fields: [
        { id: 'm-st', name: 'thread_state', val: '0x02', note: 'PENDING：在等', cls: 'hot' },
        { id: 'm-q', name: 'qnode_dlist', val: '接在 lab_sem.wait_q', note: '同一個節點，換一條串列', cls: 'hot' },
        { id: 'm-bit', name: 'ready queue 的 bitmask', val: '0x0', note: '第 21 位清掉了' },
        { id: 'm-on', name: 'pended_on', val: '&lab_sem.wait_q', note: '在等誰', cls: 'meta' },
      ] },
    ],
    caption: 'bitmask 變成 0，是因為 main 這時正在 k_msleep，也不在 ready queue。沒有人能跑，所以接下來換上 idle。',
  })
  .conclude('add_to_waitq_locked 把執行緒從 ready queue 移到 wait queue，用的是同一個節點 qnode_dlist；狀態從 0x80 變成 0x02，排程器不會再選到它。',
    { proof: 'GDB：<code>z_pend_curr</code> 開頭 <code>high state=0x80 bitmask=0x200000</code>；PendSV 時 <code>high state=0x2 bitmask=0x0</code>；give 之前 <code>pended_on is wait_q=1</code>（<code>verify/ch07-lab.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('依重要程度插隊', {
    goal: '後到但比較重要的執行緒，排在先到的前面。',
    problem: '範例讓兩個執行緒等同一個 semaphore：<code>wait_low</code>（優先級 6）先等，main 睡 20 ms 之後才啟動 <code>wait_high</code>（優先級 5）。如果依先來後到，low 會先被叫醒，比較重要的 high 反而要等它。' +
      '所以加入隊伍時不能直接接在尾端，要先找到正確的位置。' })
  .code({
    file: APP, fn: 'void lab_wait_queue(void)', title: 'lab_wait_queue（節錄）', to: 'k_sem_give(&lab_sem);', toNear: 73,
    focus: { l: { has: 'k_thread_start(wait_low);', refs: ['q-low'] }, h: { has: 'k_thread_start(wait_high);', refs: ['q-high'] } },
  })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_simple_add(sys_dlist_t *pq, struct k_thread *thread)',
    focus: {
      cmp: { has: 'if (z_sched_prio_cmp(thread, t) > 0) {', refs: ['q-high'] },
      ins: { has: 'sys_dlist_insert(&t->base.qnode_dlist, &thread->base.qnode_dlist);', refs: ['q-high'], state: 'wq:high 加入後' },
      app: { has: 'sys_dlist_append(pq, &thread->base.qnode_dlist);' },
    },
  })
  .p('<code>_priq_wait_add</code> 在 <code>B10</code> 就是這個函式。Ch5 第 3 回看過它，當時當作 SIMPLE ready queue 的加入函式；規則完全一樣，只是換了一條串列。它從頭走過每個等待者 <code>t</code>。<code>z_sched_prio_cmp(thread, t)</code> 大於 0 表示「新來的比 <code>t</code> 重要」，這時就插在 <code>t</code> 前面。走完都沒有比誰重要，就接在尾端。',
     { cite: [PQ, 'z_priq_simple_add', 55] })
  .fig({
    type: 'memory', id: 'wq', title: 'lab_sem 的 wait queue（左邊是排頭）',
    states: [
      { name: 'low 加入後', note: '只有 low，head 和 tail 都是它', regions: [
        { id: 'q-low', label: 'wait_low', sub: '優先級 6', w: 6, cls: 'data' },
      ], ptrs: [ { id: 'q-hd', label: 'head', at: 'q-low' }, { id: 'q-tl', label: 'tail', at: 'q-low:end' } ] },
      { name: 'high 加入後', note: '5 比 6 重要，high 插到 low 前面', regions: [
        { id: 'q-high', label: 'wait_high', sub: '優先級 5 · 後到', w: 6, cls: 'hot' },
        { id: 'q-low', label: 'wait_low', sub: '優先級 6 · 先到', w: 6, cls: 'data' },
      ], ptrs: [ { id: 'q-hd', label: 'head', at: 'q-high' }, { id: 'q-tl', label: 'tail', at: 'q-low:end' } ] },
    ],
    caption: '點上方按鈕切換。兩格畫在一起只表示順序，實際上兩個 struct k_thread 各在自己的位置，用指標互相連接。',
  })
  .p(`${r('q-low', 'low')} 先到，但 ${r('q-high', 'high')} 排在前面。那麼兩個人優先級<b>相同</b>呢？比較結果是 0，不大於 0，所以不會插隊，走到尾端排隊：同優先級才是先來後到。`)
  .conclude('加入 wait queue 時依優先級插入：low（6）先到、high（5）後到，排頭仍是 high；優先級相同時才依先後順序。',
    { proof: 'GDB：low 等待時 <code>head is low=1 tail is low=1</code>；第一次 give 之前 <code>head is high=1 tail is low=1</code>。不接 GDB 印出 <code>wait_queue: order=HL</code>。把 low 也改成優先級 5 重新執行，印出 <code>order=LH</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('讓叫醒的人不用找', {
    goal: '知道叫醒時只看排頭，以及為什麼 wait queue 不需要像 ready queue 那麼複雜。',
    problem: 'Ch5 的 ready queue 用了 32 條串列加一個 bitmask，就是為了不必走訪。wait queue 卻只有一條串列，加入時還要一個一個比。這樣不會太慢嗎？' })
  .p(`先看叫醒的那一邊。既然插入時已經排好順序，要找最重要的人，${r('c-best', '取排頭')}就好：`)
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE struct k_thread *z_priq_simple_best(sys_dlist_t *pq)',
    focus: { h: { has: 'sys_dnode_t *n = sys_dlist_peek_head(pq);', refs: ['c-best'] } },
  })
  .p(`代價集中在${r('c-add', '加入時')}：最差要比過每一個已經在等的人。這是一個取捨：同時等「同一個」物件的執行緒通常很少，用一條串列最省記憶體。Kconfig 的說明也是這樣建議的，預計等待者很多時，才改用平衡樹版本 <code>CONFIG_WAITQ_SCALABLE</code>。`,
     { cite: [KC, 'a few threads blocked on any single IPC primitive.'] })
  .fig({
    type: 'table', id: 'cmp', title: 'B10 的兩種隊伍',
    cols: ['', 'ready queue（Ch5）', 'wait queue'],
    rows: [
      { id: 'c-n', cells: ['全系統有幾個', '1 個', '每個等待對象 1 個'] },
      { id: 'c-size', cells: ['大小', '264 B（32 條串列 + bitmask + 格號）', '8 B（1 條串列）'], cls: 'hot' },
      { id: 'c-add', cells: ['加入', '固定步數', '最差要比過每一個等待者'] },
      { id: 'c-best', cells: ['取最重要的人', '固定步數', '固定步數：取排頭'], cls: 'ok' },
      { id: 'c-node', cells: ['用執行緒的哪個節點', '<code>qnode_dlist</code>', '<code>qnode_dlist</code>（同一個）'] },
    ],
    caption: '每個 semaphore、mutex 都帶一個 wait queue，數量可能很多，所以 8 B 和 264 B 的差別很重要。',
  })
  .conclude('叫醒時取排頭就是最重要的等待者，步數固定；代價是加入時要逐一比較，換來每個等待對象只需要 8 B。',
    { proof: '<code>build-lab/zephyr/.config</code>：<code>CONFIG_WAITQ_SIMPLE=y</code>、<code># CONFIG_WAITQ_SCALABLE is not set</code>；<code>sizeof(_wait_q_t)=8</code>' })

  .verify('<p><code>verify/run.sh ch07-wait ch07-lab</code> 依序停在每一步，讀 <code>lab_sem.wait_q</code>：</p>',
    { fig: {
      type: 'table', id: 'vt', title: '兩個執行緒依序開始等（GDB，B10）',
      cols: ['時間點', 'head', 'tail', 'high 的狀態'],
      rows: [
        { id: 'v1', cells: ['還沒有人等', '自己', '自己', '還沒啟動'] },
        { id: 'v2', cells: ['low 開始等', 'low', 'low', '還沒啟動'] },
        { id: 'v3', cells: ['high 也開始等', '<b>high</b>', 'low', '<code>0x02</code>'], cls: 'hot' },
      ],
      caption: 'low 先到、high 後到，排頭是 high。',
    } })
  .next('隊伍排好了，但有一個細節被跳過：從「看到 count 是 0」到「排進隊伍」之間，要花好幾條指令。如果剛好在這個空檔有人 give，會怎樣？下一回故意寫一個錯誤的版本，把這個空檔放大來看。')
  .emit();
