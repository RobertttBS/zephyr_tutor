// 第 10 回：mailbox 與總整理
const { chapter, r, tbl, APP, H, MB } = require('./lib.js');

chapter(10)
  .recall('pipe 在讀方等待時直接抄到他的緩衝區，沒人等時才用緩衝區。')
  .section('用一張描述單說明要送什麼', {
    goal: '知道 mailbox 傳的是「描述」，資料先不動。',
    problem: '要送的資料可能很大。收的人想先知道大小和類型，再決定收到哪裡。而且可能只想收特定人寄的。需要先交換哪些資訊？' })
  .code({ file: H, fn: 'struct k_mbox_msg {', to: 'k_tid_t tx_target_thread;', focus: { sz: { has: 'size_t size;', refs: ['d-s'] }, inf: { has: 'uint32_t info;', refs: ['d-i'] }, dat: { has: 'void *tx_data;', refs: ['d-d'] }, src: { has: 'k_tid_t rx_source_thread;', refs: ['d-t'] } } })
  .code({ file: APP, fn: 'void ipc_mbox_demo(void)', from: 'struct k_mbox_msg tx = {.info = 7,', to: 'int ret = k_mbox_put(&ipc_mbox, &tx, K_FOREVER);', title: '送的一方' })
  .p(`<b>mailbox</b> 的訊息是一個<b>描述子</b>：${r('d-s', '多大')}、${r('d-i', '一個自訂整數')}、${r('d-d', '資料在哪')}、${r('d-t', '給誰或要誰的')}。<code>K_ANY</code> 表示不挑。mailbox 本身只有兩條等待隊伍：等著送的、等著收的。`, { cite: [H, 'struct k_mbox {', 5955] })
  .fig({ type: 'struct', id: 'msg', name: 'main 的 tx 描述子', fields: [
    { id: 'd-s', name: 'size', val: '6', note: '"hello" 加結尾 0' }, { id: 'd-i', name: 'info', val: '7' },
    { id: 'd-d', name: 'tx_data', val: '&text', note: '資料仍在送方', cls: 'hot' }, { id: 'd-t', name: 'tx_target_thread', val: 'K_ANY' },
  ] })
  .p('和前面幾種相比，mailbox 能指定<b>對象</b>。semaphore 或 msgq 只要有人等就給排頭，mbox 會走訪隊伍，找第一個雙方條件都吻合的人。指定對象時，排頭不符合就跳過。', { cite: [MB, 'status = z_sched_waitq_walk(&mbox->rx_msg_queue,', 280] })
  .conclude('mailbox 沒有資料緩衝區，只有送、收兩條隊伍和雙方的描述子。', { proof: 'GDB：<code>sizeof(k_mbox)=16 sizeof(k_mbox_msg)=28</code>（<code>verify/ch08-mbox.gdb</code>）' })

  .section('送的人找到合適的收件者後仍要等', {
    goal: '看懂配對成功之後，送的人為什麼不能返回。',
    problem: '收方正在等。配對成功後，資料還在送方手上，收方也還沒抄。送方可以直接返回嗎？' })
  .code({ file: MB, fn: 'static int mbox_message_match(struct k_mbox_msg *tx_msg,', focus: { c: { has: 'if (((tx_msg->tx_target_thread == (k_tid_t)K_ANY) ||', refs: ['m-1'] }, sw: { has: 'rx_msg->info = tx_msg->info;', refs: ['m-2'] }, sz: { has: 'if (rx_msg->size > tx_msg->size) {', refs: ['m-3'] }, p: { has: 'rx_msg->tx_data = tx_msg->tx_data;', refs: ['m-4'] } } })
  .p(`配對檢查${r('m-1', '雙方指定的對象')}，通過後${r('m-2', '互換 <code>info</code>')}，${r('m-3', '大小取較小的')}，並${r('m-4', '把資料位址抄給收方')}。到這裡還沒有搬任何資料。`)
  .code({ file: MB, fn: 'static int mbox_message_put(struct k_mbox *mbox, struct k_mbox_msg *tx_msg,', from: 'if (status == SYNCHRONOUS_MATCH_FOUND) {', to: 'int ret = z_pend_curr(&mbox->lock, key, NULL, K_FOREVER);', skip: [['/*', '*/', 308]],
    focus: { pd: { has: 'int ret = z_pend_curr(&mbox->lock, key, NULL, K_FOREVER);', refs: ['m-5'] } } })
  .p(`配對成功後，送方${r('m-5', '睡下去，而且不排在任何隊伍')}（wait_q 是 <code>NULL</code>）。收方知道他是誰，之後直接叫醒。此時逾時參數不再有作用，寫死 <code>K_FOREVER</code>。`)
  .fig(tbl('match', '配對後的狀態', ['項目', '值'], [
    ['m-1', ['對象', '雙方都是 K_ANY，成立']],
    ['m-2', ['info 互換', 'rx=7、tx=99']],
    ['m-3', ['rx.size', 'min(8, 6) = 6']],
    ['m-4', ['rx.tx_data', '指向送方的 "hello"']],
    ['m-5', ['main', '睡著，不在 tx 隊伍'], 'hot'],
  ]))
  .p('沒有人在等收時，送方改排進 <code>tx_msg_queue</code>；收方來時用同一個配對函式在隊伍裡找。', { cite: [MB, 'int ret = z_pend_curr(&mbox->lock, key, &mbox->tx_msg_queue, timeout);', 342] })
  .p('配對函式兩個方向都用：送方來時掃收方隊伍，收方來時掃送方隊伍。兩種情況傳進去的參數順序一樣，第一個永遠是送的描述子、第二個是收的描述子。')
  .aside('像面交：兩邊先傳訊息確認身分和東西大小，約好之後，東西到對方手上才算完成，賣家在那之前不能走。', { kind: 'analogy', limit: '面交是雙方同時在場才搬；mbox 收方可以先拿描述、過一陣子才搬，這段時間賣家只是睡著。' })
  .conclude('配對只交換描述，資料還沒搬，所以送方要繼續等。', { proof: 'GDB：<code>rx queue empty=1 tx queue empty=1 out=0</code>：收方已離開隊伍、緩衝區還沒有資料' })

  .section('收的人開口時才搬資料、放送的人走', {
    goal: '看到資料在收方呼叫 data_get 時才抄，送方這時才醒。',
    problem: '收方拿到描述子，知道大小是 6。接著他要怎麼取資料，送方又怎麼知道可以重用自己的緩衝區了？' })
  .code({ file: APP, fn: 'static void mbox_receiver(void *p1, void *p2, void *p3)', title: '收的一方：先看描述，30 ms 後才取',
    focus: { g: { has: 'k_mbox_get(&ipc_mbox, &rx, NULL, K_FOREVER);', refs: ['t-1'] }, d: { has: 'k_mbox_data_get(&rx, mbox_out);', refs: ['t-3'] } } })
  .code({ file: MB, fn: 'void k_mbox_data_get(struct k_mbox_msg *rx_msg, void *buffer)', focus: { cp: { has: '(void)memcpy(buffer, rx_msg->tx_data, rx_msg->size);', refs: ['t-3'] }, dp: { has: 'mbox_message_dispose(rx_msg);', refs: ['t-4'], near: 402 } } })
  .p(`<code>k_mbox_get</code> 的緩衝區參數給 <code>NULL</code>，表示${r('t-1', '只拿描述')}。決定好之後呼叫 <code>k_mbox_data_get</code>：${r('t-3', '直接從送方的緩衝區抄過來')}，然後${r('t-4', '<code>dispose</code>')}：把實際收到的大小寫回送方的描述子，叫醒送方。`, { cite: [MB, 'tx_msg->size = rx_msg->size;', 178] })
  .fig(tbl('tl', '時間軸（B11）', ['步驟', '收方', '送方'], [
    ['t-1', ['get：拿到描述', '醒著', '睡著']],
    ['t-2', ['睡 30 ms', '—', '仍睡著'], 'hot'],
    ['t-3', ['data_get：抄 6 B', 'out = hello', '仍睡著']],
    ['t-4', ['dispose', '—', '醒，回傳 0'], 'ok'],
  ]))
  .p('資料只抄一次。緩衝區給非 NULL 時，<code>k_mbox_get</code> 會當場做完抄和 dispose。丟棄訊息則呼叫 <code>k_mbox_data_get(&amp;rx, NULL)</code>，送方看到的 size 是 0。')
  .aside('<code>k_mbox_async_put</code> 讓送方不必等。核心用一個「假執行緒」結構代替送方去排隊，收完後可以 give 一個 semaphore 通知。假執行緒的數量由 <code>CONFIG_NUM_MBOX_ASYNC_MSGS</code> 決定，B11 是 10。', { kind: 'deep' })
  .p('送方成功返回（回傳 0）時有兩個保證：對方已經把資料取走（或丟棄），而且 <code>tx.info</code> 和 <code>tx.size</code> 已經換成對方的資訊。所以 mbox 也能當一次「問答」：送出請求，返回時從 <code>info</code> 讀到對方的簡短回應。範例裡 main 讀到的 99，就是收方事先寫在自己描述子裡的值。')
  .p('注意收方在 get 和 data_get 之間<b>不要拖太久</b>。這段時間送方一直睡著，它的緩衝區也不能動。')
  .conclude('k_mbox_data_get 抄資料並叫醒送方，送方返回代表對方已經收完。', { proof: '輸出 <code>mbox: ret=0 waited=40ms rx_info=7 tx_info=99 tx_size=6 data=hello</code>：收方睡 30 ms，送方就等了約 40 ms（10 ms tick）' })

  .section('回頭看：同一套等待機制', {
    goal: '用一張表收齊八種物件。',
    problem: '八種 API 看起來很不同。它們各自在 wait queue 之外多放了什麼？' })
  .p('每個物件都是「等待隊伍」加上一點自己的狀態。睡下去幾乎都走 <code>z_pend_curr</code>，叫醒則是取出隊伍中的人、寫好回傳值、放回 ready queue。')
  .fig(tbl('all', 'Ch8 的八種物件', ['物件', '隊伍', '自己的狀態', '有人等時'], [
    ['z-s', ['k_sem', '1 條', 'count、limit', '名額直接給他']],
    ['z-m', ['k_mutex', '1 條', 'owner、lock_count', '換他當主人']],
    ['z-c', ['k_condvar', '1 條', '無', '叫醒']],
    ['z-e', ['k_event', '1 條', '32 位元', '逐一判斷']],
    ['z-f', ['k_fifo / lifo', '1 條', '串列', '指標交給他']],
    ['z-q', ['k_msgq', '1 條（送或收）', '環形緩衝區', '直接抄']],
    ['z-p', ['k_pipe', '2 條', '位元組環', '直接抄']],
    ['z-b', ['k_mbox', '2 條', '無', '配對，稍後抄']],
  ]))
  .p('選用時可以照這個順序想：只要通知用 semaphore 或 event；要保護資料用 mutex；等條件用 condvar；傳指標用 fifo；抄固定大小用 msgq；傳位元組流用 pipe；要指定對象、或資料大到不想抄兩次，用 mailbox。')
  .conclude('八種物件共用 wait queue，差別只在「自己記什麼」和「叫醒時順手做什麼」。', { proof: '第 1–10 回的每一項都有 <code>verify/ch08-*.gdb</code> 的量測' })

  .verify('<p>整章的範例一次跑完：</p>', { fig: tbl('v', 'B11 序列埠的最後兩行', ['輸出', '說明'], [
    ['v1', ['<code>mbox: ret=0 waited=40ms rx_info=7 tx_info=99 tx_size=6 data=hello</code>', '配對、延後抄、放行']],
    ['v2', ['<code>ipc done</code>', '各段範例都返回']],
  ]) })
  .emit();
