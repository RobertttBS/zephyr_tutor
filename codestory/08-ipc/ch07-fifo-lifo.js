// 第 7 回：fifo 與 lifo
const { chapter, r, tbl, APP, H, Q, KS } = require('./lib.js');

chapter(7)
  .recall('前六回傳的只是「通知」：名額、鎖、旗標。從這一回開始，要把<b>資料</b>交給另一個執行緒。')
  .section('同一個佇列，兩種放法', {
    goal: '知道 fifo 和 lifo 其實是同一個東西。',
    problem: '一邊產生工作，一邊處理工作。有時要先到先做（FIFO），有時要最新的先做（LIFO）。兩者差在哪？需要寫兩套程式嗎？' })
  .code({ file: H, fn: 'struct k_fifo {', to: 'struct k_queue _queue;', focus: { q: { has: 'struct k_queue _queue;', refs: ['f-q'] } } })
  .code({ file: H, fn: '#define k_fifo_put(fifo, data) \\', end: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_fifo, put, fifo, _data); \\', from: 'k_queue_append(&(fifo)->_queue, _data); \\', to: 'k_queue_append(&(fifo)->_queue, _data); \\', title: 'k_fifo_put 展開後', focus: { a: { has: 'k_queue_append(', refs: ['f-a'] } } })
  .code({ file: H, fn: '#define k_lifo_put(lifo, data) \\', end: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_lifo, put, lifo, _data); \\', from: 'k_queue_prepend(&(lifo)->_queue, _data); \\', to: 'k_queue_prepend(&(lifo)->_queue, _data); \\', title: 'k_lifo_put 展開後', focus: { p: { has: 'k_queue_prepend(', refs: ['f-p'] } } })
  .p(`<code>k_fifo</code> 和 <code>k_lifo</code> 只是在 ${r('f-q', '<code>k_queue</code>')} 外面包一層。差別只有放的位置：fifo ${r('f-a', '接在尾端')}，lifo ${r('f-p', '插在最前面')}。取的一方都從最前面拿。<b>巨集</b>是編譯前的文字替換，呼叫它不會多一層函式。`)
  .fig(tbl('who', '放三筆 A、B、C', ['物件', '放的位置', '取出順序'], [
    ['f-q', ['底下都是 <code>k_queue</code>', '—', '從頭取']],
    ['f-a', ['<code>k_fifo</code>', '尾端', 'A B C'], 'ok'],
    ['f-p', ['<code>k_lifo</code>', '最前面', 'C B A'], 'hot'],
  ]))
  .p('中斷處理函式可以放資料，也可以用 <code>K_NO_WAIT</code> 取。常見的用法是：中斷收到資料後 <code>k_fifo_put</code>，工作執行緒用 <code>K_FOREVER</code> 等。')
  .p('這兩個名字描述的是<b>取出的順序</b>。FIFO（first in, first out）像排隊結帳，先到的先服務；LIFO（last in, first out）像一疊盤子，最後放上去的先拿走。LIFO 常用在「最新的狀態最重要」的地方，但舊的項目可能很久都輪不到。')
  .p('<code>k_queue</code> 裡有三樣東西：存資料的串列 <code>data_q</code>、一把 spinlock，以及等資料的人排的 <code>wait_q</code>。它沒有 limit 欄位，所以 put 永遠不需要等空位，和下一回的 msgq 不同。', { cite: [H, 'struct k_queue {', 2353] })
  .aside('像兩種收件匣：一種新信壓在最下面，照到達順序看；另一種新信放最上面。', { kind: 'analogy', limit: '收件匣可以自己抽中間那封；k_fifo 和 k_lifo 只從開頭拿。要移除中間某一筆得另外呼叫 k_queue_remove。' })
  .conclude('fifo 和 lifo 是同一個 k_queue，只差插在尾端或開頭。', { proof: '輸出 <code>queue: fifo=ABC lifo=CBA …</code>（<code>verify/serial.sh ~/zephyrproject/build-ipc/zephyr/zephyr.elf</code>）' })

  .section('拿資料自己當串列節點', {
    goal: '看懂為什麼放資料不需要配置記憶體。',
    problem: '要排成一串，每筆得記「下一筆是誰」。核心事先不知道會有幾筆，也不想臨時配置記憶體。這個指標要放哪？' })
  .code({ file: APP, fn: 'struct item {', to: 'char name;', title: '範例的資料結構', focus: { r: { has: 'void *reserved;', refs: ['n-a'] } } })
  .code({ file: Q, fn: 'static int32_t queue_insert(struct k_queue *queue, void *prev, void *data,', from: 'if (alloc) {', to: 'sys_sflist_insert(&queue->data_q, prev, data);',
    focus: { init: { has: 'sys_sfnode_init(data, 0x0);', refs: ['n-a'] }, ins: { has: 'sys_sflist_insert(&queue->data_q, prev, data);', refs: ['n-b', 'n-c'] } } })
  .p(`你交給核心的是一個指標。核心<b>直接把它當串列節點</b>，在資料開頭的那一格${r('n-a', '寫入「下一筆」的位址')}。所以結構的第一個欄位必須留給核心，而且同一筆資料在被取出前<b>不能再放一次</b>。`)
  .fig({ type: 'chain', id: 'list', title: '放完 A、B、C 之後', items: [
    { id: 'n-h', fn: 'data_q.head', depth: 0, note: '指向 A' },
    { id: 'n-a', fn: 'item_a', depth: 1, note: 'reserved → item_b', cls: 'hot' },
    { id: 'n-b', fn: 'item_b', depth: 2, note: 'reserved → item_c' },
    { id: 'n-c', fn: 'item_c', depth: 3, note: '最後一筆，tail 指向它' },
  ] })
  .p('放資料只改幾個指標，所以時間固定，和資料大小無關。代價是生命週期由你管理：放進去後，不能在別人取走之前釋放它或讓它離開作用域。區域變數尤其危險。')
  .aside('另有 <code>k_queue_alloc_append</code>，它替你配置一個外殼節點再串起來，所以資料不用留欄位。代價是要有 heap，且可能回傳 <code>-ENOMEM</code>。串列節點指標的最低位元被拿來分辨這兩種。', { kind: 'deep' })
  .p('這種做法叫<b>侵入式串列</b>（intrusive list）：鏈結欄位住在使用者的資料裡面。上一章的 wait queue 也是同樣的手法，節點就在執行緒結構裡。好處是核心完全不用管記憶體，資料可以是任意大小、任意型別。')
  .conclude('資料自己就是串列節點，第一個指標欄位交給核心寫「下一筆」。', { proof: 'GDB：<code>head is A=1 A.next is B=1 B.next is C=1 tail is C=1</code>（<code>verify/ch08-queue.gdb</code>）' })

  .section('取資料：有就拿，沒有再決定要不要等', {
    goal: '看懂 k_fifo_get 和 k_lifo_get 共用的取法。',
    problem: '取的一方可能發現串列是空的。中斷處理函式不能等，執行緒通常想等。函式要怎麼回報「沒拿到」？' })
  .code({ file: Q, fn: 'void *z_impl_k_queue_get(struct k_queue *queue, k_timeout_t timeout)', from: 'if (likely(!sys_sflist_is_empty(&queue->data_q))) {', to: 'return NULL;', toNear: 380,
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_queue, get, queue, timeout, data);', 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_queue, get, queue, timeout, data);']],
    focus: { g: { has: 'node = sys_sflist_get_not_empty(&queue->data_q);', refs: ['k-1'] }, d: { has: 'data = z_queue_node_peek(node, true);', refs: ['k-1'] }, n: { has: 'if (K_TIMEOUT_EQ(timeout, K_NO_WAIT)) {', refs: ['k-2'] } } })
  .p(`串列有東西就${r('k-1', '摘下第一個節點')}，換算回資料指標。空的而且不願等，${r('k-2', '回傳 NULL')}。願意等就排進 <code>wait_q</code>，下一節看他拿到什麼。`)
  .fig(tbl('get', 'get 的三條路', ['情況', '回傳'], [
    ['k-1', ['串列有資料', '第一筆的指標'], 'ok'],
    ['k-2', ['空的，<code>K_NO_WAIT</code>', '<code>NULL</code>'], 'bad'],
    ['k-3', ['空的，願意等', '等到的指標；逾時是 <code>NULL</code>']],
  ]))
  .p('回傳型別是 <code>void *</code>，所以呼叫端自己轉回原本的結構型別。分不出型別是這個介面的限制：同一個佇列裡最好只放一種資料。')
  .p('加入、移除都只動頭尾指標，不需要走訪整條串列，所以就算排了很多筆，成本也不變。上鎖時間短，對中斷的延遲影響小。')
  .p('哪一種放法放在中斷裡都安全，因為 <code>k_fifo_put</code> 不會睡覺。')
  .conclude('get 有資料就回傳第一筆；沒有時回傳 NULL 或睡下去等。', { proof: '輸出 <code>queue: fifo=ABC …</code>：範例用 <code>K_NO_WAIT</code> 連取 3 次' })

  .section('有人在等，就直接交給他', {
    goal: '看到有等待者時資料完全不進串列。',
    problem: '消費者已經在睡著等。生產者放入資料時，先串進串列再叫他起來拿，多走了兩步，還可能被第三者搶走。' })
  .code({ file: Q, fn: 'static int32_t queue_insert(struct k_queue *queue, void *prev, void *data,', from: 'if (z_sched_wake(&queue->wait_q, 0, data)) {', to: 'goto out;', toNear: 177,
    focus: { w: { has: 'if (z_sched_wake(&queue->wait_q, 0, data)) {', refs: ['h-1'] }, g: { has: 'goto out;', refs: ['h-2'] } } })
  .code({ file: Q, fn: 'void *z_impl_k_queue_get(struct k_queue *queue, k_timeout_t timeout)', from: 'int ret = z_pend_curr(&queue->lock, key, &queue->wait_q, timeout);', to: 'return (ret != 0) ? NULL : _current->base.swap_data;',
    focus: { pd: { has: 'int ret = z_pend_curr(&queue->lock, key, &queue->wait_q, timeout);', refs: ['h-0'] }, rt: { has: 'return (ret != 0) ? NULL : _current->base.swap_data;', refs: ['h-3'] } } })
  .p(`每個執行緒結構有一格 <code>swap_data</code>，是叫醒的人留東西給他的地方。<code>z_sched_wake</code> ${r('h-1', '把資料指標寫進排頭的那一格')}，然後${r('h-2', '跳過串列操作')}。被叫醒的人${r('h-3', '從自己的那一格取出')}回傳。`, { cite: [KS, 'z_thread_return_value_set_with_data(thread,', 376] })
  .fig(tbl('hand', 't_mid 在等時 main 放入 item_d', ['步驟', 'data_q', 't_mid 的 swap_data'], [
    ['h-0', ['t_mid 睡著', '空的', '—']],
    ['h-1', ['main 呼叫 put', '空的', '<code>&amp;item_d</code>'], 'hot'],
    ['h-2', ['put 返回', '<b>仍是空的</b>', '<code>&amp;item_d</code>']],
    ['h-3', ['t_mid 醒來', '空的', '回傳 <code>&amp;item_d</code>'], 'ok'],
  ]))
  .p('這個模式等下還會出現在 msgq 和 pipe：<b>有人在等，就不經過中間的儲存</b>。')
  .p('多個消費者一起等時，wait queue 依優先級排序，所以資料交給最重要的那一個，不一定是最早開始等的。放一次只叫醒一個人；想叫醒等待者但不給資料，可以呼叫 <code>k_queue_cancel_wait</code>，對方的 get 會回傳 <code>NULL</code>。', { cite: [Q, 'void z_impl_k_queue_cancel_wait(struct k_queue *queue)', 128] })
  .conclude('有等待者時，資料指標直接寫給他，串列保持空的。', { proof: '輸出 <code>queue_handoff: list_empty_after_put=1 waiter_got=D</code>；GDB：<code>list head=0 swap_data is D=1</code>' })

  .verify('<p>兩行輸出：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>queue: fifo=ABC lifo=CBA a_next_is_b=1</code>', '順序不同；A 的第一格指向 B']],
    ['v2', ['<code>queue_handoff: list_empty_after_put=1 waiter_got=D</code>', '直接交接']],
  ]) })
  .next('fifo 傳的是指標，資料本體還在原處。如果想把<b>內容抄一份</b>過去，讓送的人馬上可以重用自己的變數呢？')
  .emit();
