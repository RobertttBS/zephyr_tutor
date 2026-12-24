// 第 8 回：message queue
const { chapter, r, tbl, APP, H, MQ } = require('./lib.js');

const slot = (id, label, cls) => ({ id, label, cls });

chapter(8)
  .recall('上回的 fifo 只傳指標，資料要一直活著。')
  .section('用一塊固定大小的陣列繞圈放', {
    goal: '知道 k_msgq 記了哪些指標。',
    problem: '要傳固定大小的小訊息，並且抄一份，讓送的人立刻能改自己的變數。緩衝區大小固定。取走前面的格子之後，怎麼讓那些空間再被使用，又不用搬資料？' })
  .code({ file: H, fn: 'struct k_msgq {', to: 'uint32_t used_msgs;', focus: { s: { has: 'size_t msg_size;', refs: ['q-s'] }, r: { has: 'char *read_ptr;', refs: ['q-r'] }, w: { has: 'char *write_ptr;', refs: ['q-w'] }, u: { has: 'uint32_t used_msgs;', refs: ['q-u'] } } })
  .p(`<b>環形緩衝區</b>（ring buffer）就是把陣列的頭尾想成接在一起。${r('q-w', '<code>write_ptr</code>')} 指向下一筆要寫的格子，${r('q-r', '<code>read_ptr</code>')} 指向下一筆要讀的格子，走到尾端就跳回開頭。光看兩個指標相等，分不出是全空還是全滿，所以另外用 ${r('q-u', '<code>used_msgs</code>')} 記筆數。`)
  .code({ file: APP, fn: 'void ipc_msgq_demo(void)', from: 'for (v = 0x11; v <= 0x33; v += 0x11) {', to: 'k_msgq_put(&ipc_msgq, &v, K_NO_WAIT); /* 繞回第 0 格 */', title: '範例：3 格、每格 4 B' })
  .fig({ type: 'struct', id: 'mq', name: 'ipc_msgq（B11）', fields: [
    { id: 'q-s', name: 'msg_size', val: '4', note: '每筆 4 B' }, { id: 'q-m', name: 'max_msgs', val: '3' },
    { id: 'q-r', name: 'read_ptr', val: '第 0 格' }, { id: 'q-w', name: 'write_ptr', val: '第 0 格' }, { id: 'q-u', name: 'used_msgs', val: '0', cls: 'hot' },
  ] })
  .p('緩衝區由 <code>K_MSGQ_DEFINE(ipc_msgq, sizeof(uint32_t), 3, 4)</code> 在編譯時配好：每筆 4 B、最多 3 筆、以 4 B 對齊。執行期不配置任何記憶體，所以用量在建置時就知道。', { cite: ['apps/ipc/src/main.c', 'K_MSGQ_DEFINE(ipc_msgq, sizeof(uint32_t), 3, 4);', 270] })
  .aside('像旋轉壽司的圓形軌道，固定幾個盤位，放的人和拿的人各沿著同一個方向往前走。', { kind: 'analogy', limit: '壽司軌道會自己轉、盤子沒拿會繼續繞；這裡什麼都不動，只有讀寫指標前進，滿了就不能再放。' })
  .p('每筆大小固定是關鍵限制：格子的位置只要用指標加減就能算出來，不需要記每筆多長，也不會產生碎片。想傳長度不定的資料，要改用第 9 回的 pipe，或把指標當訊息傳。')
  .conclude('k_msgq 是一塊 3×4 B 的緩衝區，加上讀、寫指標和筆數。', { proof: 'GDB：<code>msg_size=4 max=3 buf=12</code>；起始 <code>R=0 W=0 used=0</code>（<code>verify/ch08-msgq.gdb</code>）' })

  .section('放進去：抄一份，寫指標前進', {
    goal: '看懂 put 在緩衝區沒滿時做什麼。',
    problem: '緩衝區有空格。要寫到哪一格？寫完指標要怎麼走？走到陣列尾端呢？' })
  .code({ file: MQ, fn: 'static inline int put_msg_in_queue(struct k_msgq *msgq, const void *data,', from: 'slot = msgq->write_ptr;', to: '(void)memcpy(slot, data, msg_size);',
    skip: [['} else {', 'msgq->read_ptr = slot;', 218]],
    focus: { s: { has: 'slot = msgq->write_ptr;', refs: ['p-1'] }, wrap: { has: 'if (next == msgq->buffer_end) {', refs: ['p-3'] }, adv: { has: 'msgq->write_ptr = next;', refs: ['p-2', 'p-3'] }, cp: { has: '(void)memcpy(slot, data, msg_size);', refs: ['p-1'] } } })
  .p(`記下${r('p-1', '要寫的格子')}，${r('p-2', '把寫指標往後一格')}，${r('p-3', '到尾端就跳回開頭')}，增加筆數，最後用 <code>memcpy</code> 把資料抄進去。中斷此時關著，沒有人能看到只寫一半的狀態。`)
  .fig({ type: 'memory', id: 'ring', title: '3 格的緩衝區', states: [
    { name: '放 3 筆', note: '寫指標繞回第 0 格；used=3（滿）', regions: [ { id: 'p-1', label: '0x11', w: 1, cls: 'data' }, { id: 'p-2', label: '0x22', w: 1, cls: 'data' }, { id: 'p-3', label: '0x33', w: 1, cls: 'data' } ], ptrs: [ { id: 'rp', label: 'read', at: 'p-1' }, { id: 'wp', label: 'write', at: 'p-1' } ] },
    { name: '取 1 筆', note: '讀指標到第 1 格；0x11 還在記憶體裡，但已不算資料', regions: [ { id: 'p-1', label: '（0x11）', w: 1, cls: 'dim' }, { id: 'p-2', label: '0x22', w: 1, cls: 'data' }, { id: 'p-3', label: '0x33', w: 1, cls: 'data' } ], ptrs: [ { id: 'rp', label: 'read', at: 'p-2' }, { id: 'wp', label: 'write', at: 'p-1' } ] },
    { name: '再放 0x44', note: '寫到第 0 格，蓋掉舊值；used=3', regions: [ { id: 'p-1', label: '0x44', w: 1, cls: 'hot' }, { id: 'p-2', label: '0x22', w: 1, cls: 'data' }, { id: 'p-3', label: '0x33', w: 1, cls: 'data' } ], ptrs: [ { id: 'rp', label: 'read', at: 'p-2' }, { id: 'wp', label: 'write', at: 'p-2' } ] },
  ], caption: '按按鈕看三個狀態。讀取順序是 0x22、0x33、0x44：從 read 開始繞一圈。' })
  .p('滿了又不願意等的 put 直接回傳 <code>-ENOMSG</code>，不會覆蓋舊資料。', { cite: [MQ, 'result = -ENOMSG;', 239] })
  .p('和 fifo 最大的不同是<b>抄內容</b>。put 返回後，送方的變數可以立刻改掉或離開作用域，佇列裡是獨立的副本。代價是每筆要抄一到兩次，訊息越大越貴；大資料通常改傳指標。')
  .p('另有 <code>k_msgq_put_front</code>，插到最前面：它把<b>讀指標往回退一格</b>再寫，原始碼中被略過的 else 分支就是在做這件事。')
  .p('取出的一方做鏡像的事：從 <code>read_ptr</code> 抄出、指標前進、筆數減 1。取走只移動指標，舊內容留在原地，直到下一次寫入蓋掉。')
  .conclude('put 把訊息抄進 write_ptr 那一格再前進，到尾端繞回開頭。', { proof: '輸出 <code>msgq: full_put=-35 first=0x11 used=3</code>；GDB：<code>wrap: R=1 W=1 used=3 slots=44,22,33</code>' })

  .section('滿了就睡，收的人代他放進去', {
    goal: '看到取走一筆時，等待的送方資料被補進空格。',
    problem: '緩衝區滿了，送的人願意等。等有空位時叫醒他、讓他自己再寫一次？這中間別人可能又把空位占走。' })
  .code({ file: MQ, fn: 'int z_impl_k_msgq_get(struct k_msgq *msgq, void *data, k_timeout_t timeout)', from: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', to: 'z_sched_ready_locked(pending_thread);',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_msgq, get, msgq, timeout);', 'SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_msgq, get, msgq, timeout);']],
    focus: { t: { has: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', refs: ['g-1'] }, cp: { has: '(void)memcpy(slot, pending_thread->base.swap_data, msg_size);', refs: ['g-2'] }, rd: { has: 'z_sched_ready_locked(pending_thread);', refs: ['g-3'] } } })
  .p(`送方睡之前把<b>訊息的位址</b>放在自己的 <code>swap_data</code>。收方取走一筆後，${r('g-1', '取出等待的送方')}，${r('g-2', '親自把他的訊息抄進緩衝區')}，再${r('g-3', '叫醒他')}。送方醒來時事情已經做完，回傳 0。`, { cite: [MQ, '_current->base.swap_data = (void *) data;', 248] })
  .fig(tbl('full', '滿的緩衝區上，送方在等（值 0x55）', ['步驟', 'read／write', '內容'], [
    ['g-0', ['送方睡著', '1／1', '44, 22, 33']],
    ['g-1', ['main 取走 0x22', '2／1', '44, （空）, 33']],
    ['g-2', ['代放 0x55', '2／2', '44, <b>55</b>, 33'], 'hot'],
    ['g-3', ['送方醒來', '2／2', '回傳 0'], 'ok'],
  ], '這裡的「內容」是第 0、1、2 格。'))
  .p('送方和收方共用同一條 <code>wait_q</code>。這不會混淆：佇列滿的時候只可能有送方在等，空的時候只可能有收方在等。所以核心取出排頭時，不需要另外記他是哪一種。')
  .p('代放還保住了順序：新訊息接在既有訊息的後面，而不是插隊到最前面。')
  .p('送方也可以帶逾時。時間到了還沒有人取走，<code>k_msgq_put</code> 回傳 <code>-EAGAIN</code>，訊息沒有進佇列，呼叫端要自己決定丟掉還是重試。在中斷處理函式裡只能用 <code>K_NO_WAIT</code>，滿了就是拿到 <code>-ENOMSG</code>。')
  .conclude('收方在同一段鎖裡把等待送方的訊息補進空格，送方醒來時已經送達。', { proof: 'GDB：<code>sender-waiting: R=1 W=1</code> → <code>after-refill: R=2 W=2 used=3 slots=44,55,33</code>' })

  .section('空的時候有人在等，直接抄到他手上', {
    goal: '看到訊息完全不經過緩衝區。',
    problem: '收方在空的佇列上睡著。送方來了，訊息要先放進緩衝區，再讓收方抄出來嗎？' })
  .code({ file: MQ, fn: 'static inline int put_msg_in_queue(struct k_msgq *msgq, const void *data,', from: 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);', to: 'z_sched_ready_locked(pending_thread);',
    focus: { cp: { has: '(void)memcpy(pending_thread->base.swap_data, data,', refs: ['d-1'] }, rd: { has: 'z_sched_ready_locked(pending_thread);', refs: ['d-2'] } } })
  .p(`收方睡之前把<b>接收位置</b>放在 <code>swap_data</code>。送方找到他，就${r('d-1', '直接抄過去')}再${r('d-2', '叫醒')}。指標和 <code>used_msgs</code> 都沒動。兩邊的 <code>swap_data</code> 用途相反：送方存來源，收方存目的地。`)
  .fig(tbl('dir', '收方等待時 put 0x66', ['步驟', 'used_msgs', '收方的變數'], [
    ['d-0', ['收方睡著', '0', '0']],
    ['d-1', ['抄到收方堆疊上', '0', '<b>0x66</b>'], 'hot'],
    ['d-2', ['叫醒', '0', '0x66'], 'ok'],
  ]))
  .p('直接抄的動作放在排程器的鎖裡。原始碼註解說明：要避免收方的逾時處理同時把他叫醒，讓他在資料抄完之前就跑起來。', { cite: [MQ, 'directly to the longest-waiting receiver, atomically', 174] })
  .p('想查看最舊的一筆但不取走，可以用 <code>k_msgq_peek</code>：它只做抄出，不移動 <code>read_ptr</code>，也不改筆數。')
  .p('回頭看這一回的四種情況：有空格且沒人等，抄進緩衝區；有收方在等，直接抄給他；滿了，送方睡著；取走一筆時有送方在等，代他放進去。四種都在同一把 <code>msgq-&gt;lock</code> 裡完成。')
  .conclude('有收方在等時只抄一次，緩衝區和指標都不變。', { proof: '輸出 <code>msgq_empty: used_after_put=0 receiver=0x66</code>；GDB：<code>dest on its stack=1 used=0</code>' })

  .verify('<p>三行輸出對應三種狀況：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>msgq: full_put=-35 first=0x11 used=3</code>', '滿了拒收；繞回第 0 格']],
    ['v2', ['<code>msgq_full: got=0x22 sender=0 used=3 rest=0x33,0x44,0x55</code>', '代放']],
    ['v3', ['<code>msgq_empty: used_after_put=0 receiver=0x66</code>', '直接抄']],
  ]) })
  .next('msgq 一次一筆、大小固定。如果資料是長度不定的<b>位元組流</b>呢？')
  .emit();
