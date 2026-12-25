// 第 4 回：把執行緒放進自己優先級的那一格
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const PQ = 'zephyr/kernel/include/priority_q.h';
const RQ = 'zephyr/kernel/include/run_q.h';
const SCHR = 'zephyr/kernel/scheduler.c';
const TH = 'zephyr/include/zephyr/kernel/thread.h';

// 四個時間點的 ready queue（GDB 實測）
const Q = (q16, q23, bm, idx) => [
  { id: 'q16', label: 'queues[16]', sub: q16, w: 6, cls: q16 === '空' ? 'free' : 'data' },
  { id: 'q23', label: 'queues[23]', sub: q23, w: 8, cls: q23 === '空' ? 'free' : 'data' },
  { id: 'q31', label: 'queues[31]', sub: '空', w: 4, cls: 'free' },
  { id: 'bm', label: 'bitmask', sub: bm, w: 6, cls: 'meta' },
  { id: 'ci', label: 'cached_queue_index', sub: idx, w: 6, cls: 'info' },
];

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>B7</code> 的 ready queue 是 MULTIQ：<code>struct _priq_mq</code> 有 32 條串列 <code>queues[]</code>、一個 32 位元的 <code>bitmask</code>、一個 <code>cached_queue_index</code>，共 264 B，在 <code>0x200003f4</code>。' +
          '骨架有了，現在把執行緒放進去。')

  // ── 1 ────────────────────────────────────────────────
  .section('準備好 32 條空串列', {
    goal: '開機時 ready queue 的 32 條串列都是空的，快取的格號指向最後一格。',
    problem: '<code>_kernel</code> 在 <code>.bss</code>，開機清成 0。但雙向串列的「空」不是全 0：Zephyr 的 <code>sys_dlist_t</code> 空的時候，head 和 tail 都指向串列自己。' +
      '另外 <code>cached_queue_index</code> 也不能是 0：放進執行緒時，只有格號比它小才會更新它（第 3 節）。0 已經是最小的，放進 main（第 16 格）也不會更新，選人就會一直看空的第 0 格。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_mq_init(struct _priq_mq *q)',
    focus: {
      init: { has: 'sys_dlist_init(&q->queues[i]);', refs: ['i-q0'] },
      idx:  { has: 'q->cached_queue_index = K_NUM_THREAD_PRIO - 1;', refs: ['i-ci'] },
    },
  })
  .p(`每一條串列${r('i-q0', '指回自己')}，表示空。${r('i-ci', '快取的格號設成 31')}，也就是最後一格（優先級 15，idle 的優先級）。這個函式由 <code>z_sched_init</code> 在開機時透過 <code>_priq_run_init</code> 呼叫一次。`,
     { cite: [SCHR, '_priq_run_init(&_kernel.ready_q.runq);'] })
  .fig({
    type: 'struct', id: 'init', name: 'z_sched_init 前後（GDB）',
    fields: [
      { id: 'i-q0', name: 'queues[0].head', val: '0 → 0x200003f4', note: '0x200003f4 就是 queues[0] 自己的位址' },
      { id: 'i-bm', name: 'bitmask[0]', val: '0 → 0', note: '沒有任何一格有人' },
      { id: 'i-ci', name: 'cached_queue_index', val: '0 → 31', cls: 'hot' },
    ],
    caption: '空雙向串列的 head 指回串列頭自己的位址（不是 NULL），cached_queue_index 則停在保底的第 31 格。',
  })
  .conclude('z_priq_mq_init 讓 32 條串列都指回自己、bitmask 為 0、cached_queue_index 為 31。',
    { proof: '停在 <code>z_cstart</code>：<code>bitmask</code> = 0、<code>cached_queue_index</code> = 0；<code>z_sched_init</code> 返回後：<code>cached_queue_index</code> = 31，<code>queues[0]</code> head = tail = <code>0x200003f4</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('從優先級算出格號和位元', {
    goal: '給一個優先級，馬上算出它在第幾條串列、bitmask 的第幾個字和第幾個位元。',
    problem: '優先級是 -16 到 15，陣列的索引是 0 到 31，差一個位移。bitmask 是 <code>unsigned long</code> 陣列，優先級多於 32 個時會有好幾個字，所以還要算「第幾個字的第幾個位元」。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE struct prio_info get_prio_info(int8_t old_prio)',
    focus: {
      off: { has: 'ret.offset_prio = old_prio - K_HIGHEST_THREAD_PRIO;', refs: ['g-main'] },
      idx: { has: 'ret.idx = ret.offset_prio / NBITS;', refs: ['g-main'] },
      bit: { has: 'ret.bit = ret.offset_prio % NBITS;', refs: ['g-main'] },
    },
  })
  .p(`${r('g-main', '格號')}（<code>offset_prio</code>）是優先級減去最高優先級 -16，也就是加 16。<code>NBITS</code> 在 32 位元機器是 32，所以${r('g-main', '字的編號')}（<code>idx</code>）是格號除以 32、${r('g-main', '位元')}（<code>bit</code>）是餘數。<code>B7</code> 只有一個字，字的編號永遠是 0，位元就等於格號。` +
     '這一步也做好了關鍵對應：<b>優先級數字越小越重要 → 加 16 後格號越小越重要 → 對應到 bitmask 越靠右邊的低位元</b>，為下一回「找最低位的 1」鋪好路。',
     { cite: [PQ, '#define NBITS          32'] })
  .fig({
    type: 'table', id: 'calc', title: 'B7 四個執行緒的 prio_info',
    cols: ['執行緒', 'prio', 'offset_prio（格號）', 'idx', 'bit'],
    rows: [
      { id: 'g-main', cells: ['main', '0', '0 + 16 = <b>16</b>', '0', '16'], cls: 'hot' },
      { id: 'g-ab', cells: ['thread_a、thread_b', '7', '7 + 16 = <b>23</b>', '0', '23'] },
      { id: 'g-idle', cells: ['idle（不進佇列）', '15', '15 + 16 = 31', '0', '31'] },
    ],
    caption: '開機建立 idle 之後，沒有人把它放進佇列（Ch4 第 2 回），所以它的優先級對到的第 31 格一直是空的。cached_queue_index 從最大的格號 31 開始，放進任何一個執行緒，格號都比它小，就會更新。',
  })
  .conclude('get_prio_info 把優先級加 16 得到格號，除以 32 和取餘數得到字和位元；main 是第 16 格，thread_a、thread_b 是第 23 格。',
    { proof: 'GDB 停在 <code>main</code>：<code>queues[16]</code> head = <code>&amp;z_main_thread</code>（<code>0x20000250</code>）、<code>queues[23]</code> head = <code>&amp;_k_thread_obj_thread_b</code>（<code>0x20000060</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('放進那一格並點亮位元', {
    goal: '執行緒接到自己那一格的尾端，對應的位元變成 1，必要時更新快取的格號。',
    problem: '格號算出來之後要做三件事：接進串列（接尾端，同優先級才會先來先排）、把位元設成 1（讓之後找人的程式知道這格有人）、如果新來的比目前快取的最好那格還重要，就更新 <code>cached_queue_index</code>。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_mq_add(struct _priq_mq *pq,',
    focus: {
      app: { has: 'sys_dlist_append(&pq->queues[pos.offset_prio], &thread->base.qnode_dlist);', refs: ['q23'] },
      bit: { has: 'pq->bitmask[pos.idx] |= BIT(pos.bit);', refs: ['bm'] },
      ci:  { has: 'pq->cached_queue_index = pos.offset_prio;', refs: ['ci'] },
    },
    note: '<code>#ifndef CONFIG_SMP</code> 在單核的 <code>B7</code> 成立（<code>.config</code> 未出現 <code>CONFIG_SMP</code>），最後的快取格號更新會編進去。',
  })
  .p(`${r('q23', '接到尾端')}用的是 <code>base.qnode_dlist</code>：Ch4 第 1 回看過，排隊用的節點嵌在執行緒自己身上，所以不必配置記憶體。${r('bm', '<code>|= BIT(bit)</code>')} 把那一位設 1；` +
     `新格號比 ${r('ci', '<code>cached_queue_index</code>')} 小（更重要）才更新它。`)
  .p('<code>B7</code> 放進三個執行緒的順序：main 在開機時（<code>bg_thread_main</code> 之前）、thread_b 在 <code>bg_thread_main</code> 啟動靜態執行緒時、thread_a 在 <code>main</code> 呼叫 <code>k_thread_start</code> 時。點下面的按鈕看每一步之後的樣子：')
  .fig({
    type: 'memory', id: 'rq', title: '_kernel.ready_q.runq 的變化（GDB 實測）',
    states: [
      { name: '開機（z_sched_init 後）', note: '全空，格號 31。', regions: Q('空', '空', '0x0', '31') },
      { name: 'main 放進後', note: 'bg_thread_main 入口：第 16 位亮起，格號 31 → 16。', regions: Q('main', '空', '0x10000', '16') },
      { name: 'thread_b 放進後', note: 'main 入口：第 23 位亮起；23 不比 16 小，格號不變。', regions: Q('main', 'thread_b', '0x810000', '16') },
      { name: 'thread_a 放進後', note: 'main 呼叫 k_thread_start 之後：thread_a 接在 thread_b 後面；第 23 位本來就亮，bitmask 不變。', regions: Q('main', 'thread_b → thread_a', '0x810000', '16') },
    ],
    caption: '寬度只是示意。bitmask 0x810000 = 第 16 位和第 23 位是 1。',
  })
  .aside('呼叫 <code>z_priq_mq_add</code> 的是 <code>run_q.h</code> 的 <code>queue_thread</code>：它先設 QUEUED 位元（Ch4 第 2 回），單核時再呼叫 <code>runq_add</code> → <code>_priq_run_add</code>。idle 不走這條路：開機時 <code>kernel/init.c</code> 的 <code>init_idle_thread</code> 只建立它，沒有呼叫 <code>z_ready_thread</code> 把它放進佇列。<code>runq_add</code> 裡也有檢查 idle 的 <code>__ASSERT_NO_MSG</code>，但 <code>B7</code> 沒開 <code>CONFIG_ASSERT</code>，這個檢查不會執行。',
     { kind: 'deep', title: '進階（可跳過）：誰呼叫 z_priq_mq_add' })
  .conclude('z_priq_mq_add 把執行緒接到那一格的尾端、點亮位元、必要時更新快取格號；三個執行緒放進後 bitmask 是 0x810000，queues[23] 是 thread_b → thread_a，格號 16。',
    { proof: '<code>bg_thread_main</code> 入口：<code>bitmask</code> = <code>0x10000</code>、格號 16；<code>main</code> 入口：<code>0x810000</code>、16；<code>main.c</code> 的 <code>return 0;</code>：<code>queues[23]</code> head = thread_b、tail = thread_a（<code>0x20000100</code>）',
      cite: [RQ, '__ASSERT_NO_MSG(!z_is_idle_thread_object(thread));', 53] })

  // ── 4 ────────────────────────────────────────────────
  .section('拿掉時，那一格空了才熄燈', {
    goal: '執行緒離開 ready queue 後，只有那一格真的沒人時，位元才變 0，快取的格號跟著更新。',
    problem: '拿掉一個執行緒很簡單：雙向串列可以 O(1) 拆掉自己的節點。難的是位元：同一格可能還有別人（thread_a、thread_b 共用第 23 格），這時位元必須保持 1。' +
      '還有，如果拿掉的是快取的最好那格的最後一人，<code>cached_queue_index</code> 就過期了，要重新算。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE void z_priq_mq_remove(struct _priq_mq *pq,',
    focus: {
      deq:   { has: 'sys_dlist_dequeue(&thread->base.qnode_dlist);', refs: ['q16'] },
      empty: { has: 'if (unlikely(sys_dlist_is_empty(&pq->queues[pos.offset_prio]))) {', refs: ['q16'] },
      clr:   { has: 'pq->bitmask[pos.idx] &= ~BIT(pos.bit);', refs: ['bm'] },
      re:    { has: 'pq->cached_queue_index = z_priq_mq_best_queue_index(pq);', refs: ['ci'] },
    },
  })
  .p(`${r('q16', '拆掉節點')}之後，只有那一格變空才 ${r('bm', '清掉位元')}，並 ${r('ci', '重新算最好的格號')}（<code>z_priq_mq_best_queue_index</code>，第 5 回的主角）。格子還有人就什麼都不用改。<code>unlikely</code> 只是告訴編譯器這個條件很少成立，讓常見的路徑排在前面，不改變結果。`)
  .p('<code>B7</code> 依序發生兩次拿掉：main 返回後結束（Ch4 看過 <code>halt_thread</code> 移出佇列），第 16 格變空；thread_b 去等 <code>thread_b_sem</code>（Ch1 看過的 semaphore；<code>add_to_waitq_locked</code> 先呼叫 <code>unready_thread</code>），第 23 格還有 thread_a。',
     { cite: ['zephyr/kernel/sched.c', 'unready_thread(thread);', 268] })
  .fig({
    type: 'memory', id: 'rm', title: '兩次拿掉（GDB 實測）',
    states: [
      { name: '拿掉前', note: 'main.c 的 return 0;', regions: Q('main', 'thread_b → thread_a', '0x810000', '16') },
      { name: 'main 結束後', note: 'thread_b 入口：第 16 格空了，位元 16 清掉，格號重算成 23。', regions: Q('空', 'thread_b → thread_a', '0x800000', '23') },
      { name: 'thread_b 去等 semaphore 後', note: 'thread_a 入口：第 23 格還有 thread_a，位元保持 1，格號不變。', regions: Q('空', 'thread_a', '0x800000', '23') },
    ],
    caption: '點上方按鈕切換三個時間點：只有某個優先級的最後一個人離開時，對應的 bitmask 位元才會清 0 並觸發格號重算。',
  })
  .p('thread_b 離開 ready queue 之後，它的 <code>qnode_dlist</code> 改掛到 <code>thread_b_sem</code> 的等待佇列上：同一個節點，不同時間放在不同串列（<code>thread.h</code> 裡 <code>qnode_dlist</code> 和 <code>qnode_rb</code> 共用一個 union）。',
     { cite: [TH, 'sys_dnode_t qnode_dlist;'] })
  .conclude('z_priq_mq_remove 只在那一格變空時清位元並重算格號：main 結束後 bitmask 0x810000 → 0x800000、格號 16 → 23；thread_b 去等 semaphore 後第 23 格還有 thread_a，bitmask 不變。',
    { proof: 'thread_b 入口：<code>bitmask</code> = <code>0x800000</code>、<code>cached_queue_index</code> = 23、<code>queues[16]</code> 指回自己；thread_a 入口：<code>0x800000</code>、23、<code>queues[23]</code> = {thread_a}、thread_b <code>pended_on</code> = <code>0x20000050</code>' })

  .verify('從開機到 thread_a 開始跑，ready queue 的每一次變化都在 GDB 量到：' +
    '<ol><li>格號：main 16、thread_a 和 thread_b 23（優先級加 16）。</li>' +
    '<li>放進：bitmask <code>0x0</code> → <code>0x10000</code> → <code>0x810000</code>；thread_a 加入時第 23 位已亮，不變；queues[23] 是 thread_b → thread_a。</li>' +
    '<li>拿掉：main 結束 → <code>0x800000</code>；thread_b 去等 → 仍是 <code>0x800000</code>。</li>' +
    '<li><code>cached_queue_index</code>：31 → 16 → 16 → 16 → 23 → 23。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: 'bitmask 與快取格號（B7，GDB）',
      cols: ['停在哪裡', 'bitmask', 'cached_queue_index', '發生了什麼'],
      rows: [
        { id: 'v0', cells: ['<code>z_sched_init</code> 返回', '<code>0x0</code>', '31', '初始化'] },
        { id: 'v1', cells: ['<code>bg_thread_main</code>', '<code>0x10000</code>', '16', 'main 放進第 16 格'] },
        { id: 'v2', cells: ['<code>main</code>', '<code>0x810000</code>', '16', 'thread_b 放進第 23 格'] },
        { id: 'v3', cells: ['<code>return 0;</code>', '<code>0x810000</code>', '16', 'thread_a 接在 thread_b 後面'] },
        { id: 'v4', cells: ['<code>thread_b_entry_point</code>', '<code>0x800000</code>', '23', 'main 結束，第 16 格清空'], cls: 'hot' },
        { id: 'v5', cells: ['<code>thread_a_entry_point</code>', '<code>0x800000</code>', '23', 'thread_b 去等，第 23 格還有人'] },
      ],
    } })
  .next('放進和拿掉都是固定步數，唯一的例外藏在拿掉時那一行：<code>z_priq_mq_best_queue_index</code> 要在 32 個位元裡找出最低的 1。下一回看它怎麼用兩條指令做到，以及 <code>next_up</code> 為什麼平常連這兩條都不用跑。')
  .emit();
