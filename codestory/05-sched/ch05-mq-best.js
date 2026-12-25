// 第 5 回：用兩條指令找出最重要的那一格
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const PQ = 'zephyr/kernel/include/priority_q.h';
const MX = 'zephyr/include/zephyr/sys/math_extras_impl.h';
const SCH = 'zephyr/kernel/sched.c';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，<code>B7</code> 的三個執行緒放進 ready queue 後，bitmask 是 <code>0x810000</code>（第 16、23 位），queues[23] 是 thread_b → thread_a；' +
          'main 結束後第 16 格清空，bitmask 變成 <code>0x800000</code>，<code>cached_queue_index</code> 從 16 重算成 23。這一回看「重算」怎麼做，以及 <code>next_up</code> 怎麼用它選人。')

  // ── 1 ────────────────────────────────────────────────
  .section('在 bitmask 裡找最低的那個 1', {
    goal: '給一個 bitmask，回傳有人的格子裡格號最小（最重要）的那一格。',
    problem: '格號越小越重要，所以要找的是 bitmask 裡<b>最低位的 1</b>。逐位檢查最多要 32 次。' +
      '這個問題有個名字：count trailing zeros（ctz，從最低位往上數有幾個 0）。最低位的 1 在第 k 位，ctz 就是 k，剛好就是格號。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE unsigned int z_priq_mq_best_queue_index(struct _priq_mq *pq)',
    focus: {
      chk:  { has: 'if (likely(pq->bitmask[i])) {', refs: ['b-chk'] },
      ctz:  { has: 'return i * NBITS + TRAILING_ZEROS(pq->bitmask[i]);', refs: ['b-ctz'] },
      none: { has: 'return K_NUM_THREAD_PRIO - 1;', refs: ['b-none'] },
    },
  })
  .p(`迴圈走過 bitmask 的每一個字。${r('b-chk', '這個字不是 0')}，就用 ${r('b-ctz', '<code>TRAILING_ZEROS</code>')} 找出最低的 1，加上前面字的位元數。` +
     `<code>B7</code> 只有一個字，所以迴圈只跑一次，結果就是 ctz。全部都是 0 時回傳 ${r('b-none', '31')}，也就是 idle 優先級那一格。`)
  .p('方向很容易弄反，先看一張尺。左邊是第 31 位，<b>越靠右，格號越小，越重要</b>，所以要找的是最靠右的那個 1：')
  .fig({
    type: 'memory', id: 'ruler', title: 'bitmask = 0x810000 的 32 個位元（左邊是第 31 位）',
    regions: [
      { id: 'u-31', label: '第 31 位', sub: '0（idle 那格）', w: 5, cls: 'free' },
      { id: 'u-h', label: '第 30–24 位', sub: '0', w: 5, cls: 'free' },
      { id: 'u-23', label: '第 23 位', sub: '1（thread_a、b）', w: 6, cls: 'data' },
      { id: 'u-m', label: '第 22–17 位', sub: '0', w: 5, cls: 'free' },
      { id: 'u-16', label: '第 16 位', sub: '1（main）', w: 5, cls: 'hot' },
      { id: 'u-lo', label: '第 15–0 位', sub: '16 個 0', w: 8, cls: 'ok' },
    ],
    spans: [ { id: 'u-ctz', label: 'ctz = 16', from: 'u-lo', to: 'u-lo', side: 'bottom' } ],
    caption: '最靠右的 1 是第 16 位，它右邊有 16 個 0，所以 ctz = 16，就是 main 的格號。寬度只是示意。',
  })
  .fig({
    type: 'table', id: 'ex', title: 'B7 的三個 bitmask 值',
    cols: ['bitmask', '二進位（第 31 位 … 第 0 位）', '最低的 1', '回傳的格號'],
    rows: [
      { id: 'b-ctz', cells: ['<code>0x810000</code>', '…<b>1</b>000 000<b>1</b> 0000 0000 0000 0000', '第 16 位', '<b>16</b>（main）'] },
      { id: 'b-chk', cells: ['<code>0x800000</code>', '…<b>1</b>000 0000 0000 0000 0000 0000', '第 23 位', '<b>23</b>（thread_a、thread_b）'], cls: 'hot' },
      { id: 'b-none', cells: ['<code>0x0</code>', '全 0', '沒有', '<b>31</b>（空格，交給 idle）'] },
    ],
    caption: '二進位左邊是高位（第 31 位）、右邊是低位（第 0 位）；越靠右邊的 1 格號越小、優先級越高。',
  })
  .conclude('z_priq_mq_best_queue_index 回傳 bitmask 最低的 1 所在的位元，就是最重要的格號；全 0 時回傳 31。B7 看到的三個值是 16、23、31。',
    { proof: 'GDB：bitmask <code>0x810000</code> 時 <code>cached_queue_index</code> = 16；main 結束後 <code>0x800000</code> → 23；idle 入口 <code>0x0</code> → 31' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓硬體一次算出最低的 1', {
    goal: 'ctz 不用迴圈，編譯成固定幾條 CPU 指令。',
    problem: '上一節把問題縮成一個 ctz，但 ctz 本身如果用迴圈一位一位數，最壞還是 32 次。很多 CPU 有現成的指令可以直接算，問題是 C 語言沒有 ctz 運算子，得想辦法讓編譯器知道要用那條指令。' })
  .code({
    file: MX, fn: 'static inline int u32_count_trailing_zeros(uint32_t x)', near: 233,
    focus: { b: { has: 'return (x == 0) ? 32 : __builtin_ctz(x);', refs: ['i-rbit', 'i-clz'] } },
    note: '<code>NBITS</code> 是 32 時，<code>TRAILING_ZEROS</code> 就是這個函式。編譯器不支援 <code>__builtin_ctz</code> 時，同一個檔案還有一個用迴圈的版本。',
  })
  .p('<code>__builtin_ctz</code> 是 GCC 的內建函式，不是真的函式呼叫：編譯器直接換成目標 CPU 最好的指令。<code>x == 0</code> 要先擋掉，因為 <code>__builtin_ctz(0)</code> 的結果沒有定義。')
  .p(`Cortex-M3 沒有 ctz 指令，但有兩條可以組出來：${r('i-rbit', '<code>rbit</code>')}（reverse bits）把 32 個位元前後顛倒，最低位變最高位；${r('i-clz', '<code>clz</code>')}（count leading zeros）數最高位往下有幾個 0。` +
     '先顛倒、再數前面的 0，就等於數原本後面的 0。下面是 <code>B7</code> 實際的機器碼，編譯器把 <code>z_priq_mq_remove</code> 直接內聯（inline，把被呼叫函式的指令展開貼進呼叫處、省去跳轉）進 <code>z_sched_halt_thread_locked</code>，在 main 結束、第 16 格清空時跑這一段：')
  .fig({
    type: 'table', id: 'asm', title: 'objdump：z_sched_halt_thread_locked 裡內聯的 remove（B7）',
    cols: ['指令', '做什麼', '對應原始碼'],
    rows: [
      { id: 'i-bic', cells: ['<code>bic.w r3, r3, r6</code>', 'bitmask 清掉第 16 位', '<code>bitmask[idx] &amp;= ~BIT(bit)</code>'] },
      { id: 'i-cbz', cells: ['<code>cbz r3, 15be</code>', 'bitmask 是 0 就跳去放 31', '<code>if (likely(pq-&gt;bitmask[i]))</code>'] },
      { id: 'i-rbit', cells: ['<code>rbit r3, r3</code>', '<code>0x800000</code> → <code>0x100</code>', '<code>__builtin_ctz</code>'], cls: 'hot' },
      { id: 'i-clz', cells: ['<code>clz r3, r3</code>', '<code>0x100</code> → 23', '<code>__builtin_ctz</code>'], cls: 'hot' },
      { id: 'i-str', cells: ['<code>str.w r3, [r0, #284]</code>', '寫進 <code>cached_queue_index</code>', '<code>pq-&gt;cached_queue_index = …</code>'] },
    ],
    caption: '<code>x == 0</code> 的檢查和迴圈的檢查是同一件事，編譯器只留下一條 cbz（原始碼註解預告過這件事）。<code>bic.w</code> 只改暫存器；它和 <code>cbz</code> 之間還有一條 <code>str r3, [r2, #24]</code>，把新的 bitmask 寫回記憶體，表裡省略。offset 284 是 <code>cached_queue_index</code> 在 <code>_kernel</code> 裡的位置。',
  })
  .p('用 main 結束時的 <code>0x800000</code> 走一次：它只有第 23 位是 1，後面有 23 個 0。<code>rbit</code> 把第 k 位搬到第 31−k 位，那個 1 移到第 8 位，原本後面的 23 個 0 變成前面的 23 個 0；<code>clz</code> 數到的就是 23。')
  .fig({
    type: 'memory', id: 'flip', title: '32 個位元在 rbit 前後（左邊是第 31 位）',
    states: [
      { name: 'rbit 前：0x800000', note: '要的答案是「最低位往上有幾個 0」：第 22 位到第 0 位，共 23 個。', regions: [
        { id: 'f-hi', label: '第 31–24 位', sub: '8 個 0', w: 8, cls: 'data' },
        { id: 'f-one', label: '第 23 位', sub: '1', w: 3, cls: 'hot' },
        { id: 'f-lo', label: '第 22–0 位', sub: '23 個 0', w: 23, cls: 'ok' },
      ], spans: [ { id: 'f-want', label: 'ctz = 後面 23 個 0', from: 'f-lo', to: 'f-lo', side: 'bottom' } ] },
      { name: 'rbit 後：0x100', note: '顛倒後，原本在右邊的 23 個 0 跑到最左邊，clz 從第 31 位往下數，數到 23。', regions: [
        { id: 'f-lo', label: '第 31–9 位', sub: '23 個 0', w: 23, cls: 'ok' },
        { id: 'f-one', label: '第 8 位', sub: '1', w: 3, cls: 'hot' },
        { id: 'f-hi', label: '第 7–0 位', sub: '8 個 0', w: 8, cls: 'data' },
      ], spans: [ { id: 'f-want', label: 'clz = 前面 23 個 0', from: 'f-lo', to: 'f-lo', side: 'bottom' } ] },
    ],
    caption: '綠色的 23 個 0 在兩個狀態裡是同一批位元，只是位置對調。',
  })
  .aside('如果是 0x810000（第 16、23 位），<code>rbit</code> 後是第 15、8 位，<code>0x8100</code>，<code>clz</code> = 16。',
     { kind: 'deep', title: '進階（可跳過）：一步一步算 rbit 和 clz' })
  .conclude('u32_count_trailing_zeros 用 __builtin_ctz，在 Cortex-M3 編譯成 rbit + clz 兩條指令；main 結束時它把 0x800000 算成 23，寫進 cached_queue_index。',
    { proof: '<code>objdump -d -l</code>：<code>0x15b0 rbit r3, r3</code>、<code>0x15b4 clz r3, r3</code>（<code>math_extras_impl.h:235</code>）、前兩條在 <code>0x15a8</code> 和 <code>0x15ae</code>、<code>0x15b8 str.w r3, [r0, #284]</code>，284 = <code>0x200004f8</code> − <code>0x200003dc</code>；同樣的兩條也在 <code>0x136e</code>（<code>z_sched_unready_locked</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('把答案記下來，選人時直接用', {
    goal: 'next_up 每次選人只讀一個格號、取一個串列頭，連 rbit 和 clz 都不跑。',
    problem: '<code>next_up</code> 很常被呼叫：每次有執行緒進出 ready queue 都會（第 2 回）。如果每次都重算 ctz，雖然只有兩條指令，還是多做了。' +
      '其實最好的格號只在兩種時候會變：放進一個更重要的人，或最好的那一格被拿空。上回看過，這兩個時候都已經更新了 <code>cached_queue_index</code>。' })
  .code({
    file: PQ, fn: 'static ALWAYS_INLINE struct k_thread *z_priq_mq_best(struct _priq_mq *pq)',
    focus: {
      ci:   { has: 'unsigned int index = pq->cached_queue_index;', refs: ['c-ci'] },
      head: { has: 'sys_dnode_t *n = sys_dlist_peek_head(&pq->queues[index]);', refs: ['c-head'] },
      ret:  { has: 'return CONTAINER_OF(n, struct k_thread, base.qnode_dlist);', refs: ['c-ret'] },
    },
    note: '單核的 <code>B7</code> 沒有定義 <code>CONFIG_SMP</code>，所以編譯 <code>#else</code> 那一行，直接讀 <code>cached_queue_index</code>。<code>#ifdef CONFIG_SMP</code> 那一行每次重算，不編譯。',
  })
  .p(`單核時（<code>B7</code> 沒有 <code>CONFIG_SMP</code>）直接讀 ${r('c-ci', '<code>cached_queue_index</code>')}，取那一格的 ${r('c-head', '串列頭')}。` +
     `串列頭是嵌在 <code>struct k_thread</code> 裡的 <code>qnode_dlist</code>，用 ${r('c-ret', '<code>CONTAINER_OF</code>')} 減掉它在結構裡的位置，就回到執行緒本身。多核（SMP）時沒有快取，每次都呼叫 <code>z_priq_mq_best_queue_index</code>。`)
  .fig({
    type: 'struct', id: 'pick', name: 'thread_b 入口時 next_up 走的三步（GDB）',
    fields: [
      { id: 'c-ci', name: 'cached_queue_index', val: '23', note: '直接讀，不算 ctz' },
      { id: 'c-head', name: 'queues[23].head', val: '&_k_thread_obj_thread_b.base.qnode_dlist', note: '串列第一個節點' },
      { id: 'c-ret', name: 'CONTAINER_OF(…)', val: '&_k_thread_obj_thread_b', note: 'qnode_dlist 在 k_thread 開頭，位址相同', cls: 'hot' },
    ],
    caption: '單核選人固定三步：讀快取格號 → 看該格串列頭 → 換回 k_thread 位址，完全不必掃描 32 條串列。',
  })
  .p('同一格有兩個人時取第一個：thread_b 比 thread_a 先放進第 23 格，所以先選 thread_b。這就是第 1 回說的「同優先級先來先跑」。')
  .conclude('z_priq_mq_best 讀 cached_queue_index、取那一格的串列頭，再用 CONTAINER_OF 換回執行緒；thread_b 入口時它回傳 thread_b，ready_q.cache 也是 thread_b。',
    { proof: 'thread_b 入口：<code>cached_queue_index</code> = 23、<code>queues[23]</code> head = <code>0x20000060</code>、<code>_kernel.ready_q.cache</code> = <code>0x20000060 &lt;_k_thread_obj_thread_b&gt;</code>；<code>p &amp;_k_thread_obj_thread_b.base.qnode_dlist</code> = <code>0x20000060</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('佇列全空時交給 idle', {
    goal: '所有應用執行緒都睡著或在等時，next_up 回傳 idle，而且這條路不需要特別判斷。',
    problem: 'idle 不進 ready queue（第 4 回）。所以佇列空的時候，<code>z_priq_mq_best</code> 必須回傳「沒有人」，再由別人補上 idle。問題是全空時 <code>cached_queue_index</code> 指向哪裡？' })
  .p(`第 1 節看過，bitmask 全 0 時格號是 31。第 31 格是優先級 15，只有 idle 用這個優先級，而 idle 從來不進佇列，所以 ${r('e-q31', '第 31 格永遠是空的')}。` +
     `<code>sys_dlist_peek_head</code> 在空串列回傳 NULL，<code>z_priq_mq_best</code> 也就回傳 NULL。<code>next_up</code> 接著把 NULL ${r('e-idle', '換成 idle')}：`)
  .code({
    file: SCH, fn: 'static ALWAYS_INLINE struct k_thread *next_up(void)',
    from: 'struct k_thread *thread = runq_best();', to: 'return (thread != NULL) ? thread : _current_cpu->idle_thread;',
    skip: [['/* In uniprocessor mode, we can leave the current thread in', '*/']],
    focus: {
      best: { has: 'struct k_thread *thread = runq_best();', refs: ['e-q31'] },
      idle: { has: 'return (thread != NULL) ? thread : _current_cpu->idle_thread;', refs: ['e-idle'] },
    },
  })
  .fig({
    type: 'memory', id: 'empty', title: 'idle 入口時的 ready queue（GDB）',
    regions: [
      { id: 'e-idle', label: 'ready_q.cache', sub: 'idle', w: 6, cls: 'hot' },
      { id: 'e-q16', label: 'queues[16]', sub: '空', w: 5, cls: 'free' },
      { id: 'e-q23', label: 'queues[23]', sub: '空', w: 5, cls: 'free' },
      { id: 'e-q31', label: 'queues[31]', sub: '空（指回自己）', w: 8, cls: 'free' },
      { id: 'e-bm', label: 'bitmask', sub: '0x0', w: 4, cls: 'meta' },
      { id: 'e-ci', label: 'cached_queue_index', sub: '31', w: 6, cls: 'info' },
    ],
    ptrs: [ { id: 'e-head', label: '取這一格的排頭 → NULL', at: 'e-q31' } ],
    caption: '第 31 格是空的，idle 不在裡面；cache 裡的 idle 是 next_up 最後一行補上的。thread_a 在睡（state 0x04），thread_b 在等 semaphore（0x02），兩個都不在 ready queue。',
  })
  .conclude('bitmask 全 0 時格號是永遠空著的 31，z_priq_mq_best 回傳 NULL，next_up 換成 idle；B7 兩個應用執行緒都停下時 cache 是 idle。',
    { proof: '停在 <code>idle</code>：<code>bitmask</code> = <code>0x0</code>、<code>cached_queue_index</code> = 31、<code>queues[31]</code> head = <code>0x200004ec</code>（自己）、<code>_kernel.ready_q.cache</code> = <code>0x200001b0 &lt;z_idle_threads&gt;</code>；thread_a state <code>0x4</code>、thread_b <code>0x2</code>' })

  .verify('把 <code>next_up</code> 在 <code>B7</code> 走過的三個時間點排在一起，每一次都只讀快取格號、取串列頭：' +
    '<ol><li>main 在跑：格號 16 → main。</li>' +
    '<li>main 結束：remove 用 <code>rbit</code> + <code>clz</code> 把 <code>0x800000</code> 算成 23 → thread_b（第 23 格的第一個）。</li>' +
    '<li>兩個應用執行緒都停下：格號 31，第 31 格空 → NULL → idle。</li>' +
    '<li>放進、拿掉、選人都不隨執行緒數量增加步數；唯一的計算是拿空一格時的兩條指令。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: 'next_up 的結果（B7，GDB）',
      cols: ['時間點', 'bitmask', 'cached_queue_index', 'queues[格號] 的頭', 'ready_q.cache'],
      rows: [
        { id: 'v1', cells: ['<code>main</code>', '<code>0x810000</code>', '16', 'main', 'main'] },
        { id: 'v2', cells: ['<code>thread_b_entry_point</code>', '<code>0x800000</code>', '23', 'thread_b', 'thread_b'], cls: 'hot' },
        { id: 'v3', cells: ['<code>idle</code>', '<code>0x0</code>', '31', '（空）', 'idle'] },
      ],
    } })
  .next('到這裡 <code>next_up</code> 已經拆完。還剩一件事：同一格裡的人永遠是排頭先跑。如果排頭一直不讓出，後面同優先級的人就永遠輪不到。最後一回看時間片怎麼把排頭移到隊尾，並把整條路徑從頭串一次。')
  .emit();
