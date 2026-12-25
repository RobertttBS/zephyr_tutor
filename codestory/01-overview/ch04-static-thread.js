// 第 4 回：在編譯期定義一個執行緒，讓它開機後自己開始跑
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const K = 'zephyr/include/zephyr/kernel.h';
const INIT = 'zephyr/kernel/init.c';
const TH = 'zephyr/kernel/thread.c';
const KT = 'zephyr/kernel/include/kthread.h';
const MAIN = 'zephyr/samples/synchronization/src/main.c';
const ROMLD = 'zephyr/include/zephyr/linker/common-rom/common-rom-kernel-devices.ld';

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，連結器把所有 <code>._k_sem.static.*</code> 按名字排成一排，放在 RAM 的 <code>k_sem_area</code>，初值存在 flash，開機時由 <code>arch_data_copy</code> 搬過去。' +
    'C 程式只要用 <code>_k_sem_list_start</code> 和 <code>_k_sem_list_end</code> 就能走完整排。我們也看到，只靠走訪才找得到的清單，要用 <code>KEEP</code> 保留。')

  // ── 1 ────────────────────────────────────────────────
  .section('用一行巨集備齊執行緒需要的三樣東西', {
    goal: 'K_THREAD_DEFINE(thread_b, …) 在編譯期造出 thread_b 的堆疊、struct k_thread，和一筆記著建立參數的資料。',
    problem: 'semaphore 只要一個結構就夠了，執行緒卻需要三樣東西：一塊<b>堆疊</b>給它放區域變數；一個 <b><code>struct k_thread</code></b> 給核心記住它的狀態（Ch4 第 1 回）；還有<b>建立它需要的參數</b>：入口函式、優先級、延遲多久開始。' +
      '前兩樣是執行期會被改寫的記憶體，第三樣是寫程式時就決定、之後不會變的常數。你可以先猜：巨集會宣告兩個普通的全域變數，再把參數放進一個 iterable section。' })
  .p('sample 這樣定義 thread_b：')
  .code({
    file: MAIN, fn: 'K_THREAD_DEFINE(thread_b, STACKSIZE,', end: 'PRIORITY, 0, 0);',
    focus: { def: { has: 'K_THREAD_DEFINE(thread_b, STACKSIZE,', refs: ['t-stk', 't-obj', 't-data'] } },
  })
  .p('參數依序是：名字、堆疊大小 1024、入口函式 <code>thread_b_entry_point</code>、三個傳給入口函式的參數（都是 <code>NULL</code>）、優先級 7、選項 0、延遲 0 ms。我們的最終目標是讓開機程式自動把它排進 <b>ready queue</b>（就緒佇列：所有「已經準備好、只等輪到 CPU」的執行緒排隊的地方）。<code>K_THREAD_DEFINE</code> 本身分成兩步：')
  .code({
    file: K, fn: '#define K_THREAD_DEFINE(name, stack_size,', near: 1044,
    end: '       prio, options, delay)',
    focus: { stk: { has: 'K_THREAD_STACK_DEFINE(_k_thread_stack_##name, stack_size);', refs: ['t-stk'] }, cm: { has: 'Z_THREAD_COMMON_DEFINE(name, stack_size, entry, p1, p2, p3,', refs: ['t-obj', 't-data'] } },
  })
  .code({
    file: K, fn: '#define Z_THREAD_COMMON_DEFINE(name, stack_size,', end: '__maybe_unused const k_tid_t name = (k_tid_t)&_k_thread_obj_##name',
    focus: {
      obj: { has: 'struct k_thread _k_thread_obj_##name;', refs: ['t-obj'] },
      data: { has: 'const STRUCT_SECTION_ITERABLE(_static_thread_data,', refs: ['t-data'] },
      tid: { has: '__maybe_unused const k_tid_t name = (k_tid_t)&_k_thread_obj_##name', refs: ['t-obj'] },
    },
  })
  .p(`三樣東西各有自己的名字：${r('t-stk', '堆疊 <code>_k_thread_stack_thread_b</code>')} 是一個 1024 B 的陣列；${r('t-obj', '<code>_k_thread_obj_thread_b</code>')} 是一個普通的全域 <code>struct k_thread</code>，沒有初值；${r('t-data', '<code>_k_thread_data_thread_b</code>')} 是一個 <code>const</code> 的 <code>struct _static_thread_data</code>，用上一回的 <code>STRUCT_SECTION_ITERABLE</code> 放進 <code>__static_thread_data</code> 的 iterable section。` +
     '最後一行讓 <code>thread_b</code> 這個名字變成指向 <code>_k_thread_obj_thread_b</code> 的 <code>k_tid_t</code>，其他程式用 <code>thread_b</code> 就能找到這個執行緒。')
  .fig({
    type: 'table', id: 'three',
    cols: ['東西', '符號', '位址（B7）', '放在哪', '大小'],
    rows: [
      { id: 't-stk', cells: ['堆疊', '<code>_k_thread_stack_thread_b</code>', '<code>0x20000518</code>', 'RAM，<code>noinit</code>（開機不清 0）', '1024 B'], cls: 'data' },
      { id: 't-obj', cells: ['執行緒結構', '<code>_k_thread_obj_thread_b</code>', '<code>0x20000060</code>', 'RAM，<code>.bss</code>（開機清 0）', '160 B'], cls: 'info' },
      { id: 't-data', cells: ['建立參數', '<code>_k_thread_data_thread_b</code>', '<code>0x27a0</code>', 'flash，<code>_static_thread_data_area</code>', '48 B'], cls: 'hot' },
    ],
    caption: '只有第三列是 iterable section 的成員；前兩列是普通的全域變數，位址同樣在連結期決定。',
  })
  .aside('<code>B7</code> 的 <code>struct k_thread</code> 是 160 B，比 Ch4 的 <code>B1</code>（128 B）大，因為 <code>samples/synchronization</code> 的 <code>prj.conf</code> 開了 <code>CONFIG_THREAD_NAME=y</code>，每個執行緒多一個 32 B 的名字欄位。' +
     '<br>堆疊巨集在 <code>B7</code>（沒有使用者模式）是 <code>K_KERNEL_STACK_DEFINE</code>，放進 <code>.noinit.&lt;檔名&gt;.&lt;計數器&gt;</code> 區段，Ch4 第 3 回會細講。' +
     '<br>下面 <code>nm</code> 把堆疊也標成 <code>B</code>：<code>nm</code> 對所有沒有初值的 RAM 區段（<code>bss</code> 和 <code>noinit</code>）都標 <code>B</code>。開機時清 0 的只有 <code>__bss_start</code>（<code>0x20000060</code>）到 <code>__bss_end</code>（<code>0x20000514</code>），<code>noinit</code> 從 <code>0x20000518</code> 開始，在這個範圍外面（<code>zephyr/arch/common/init.c</code> 的 <code>arch_bss_zero</code>）。',
     { kind: 'deep' })
  .conclude('K_THREAD_DEFINE 造出三樣東西：RAM 裡的堆疊和 struct k_thread，以及 flash 裡一筆 48 B 的 _static_thread_data。',
    { proof: '<code>nm zephyr.elf</code>：<code>20000518 B _k_thread_stack_thread_b</code>、<code>20000060 B _k_thread_obj_thread_b</code>、<code>000027a0 R _k_thread_data_thread_b</code>；GDB：<code>p sizeof(struct _static_thread_data)</code> → <code>48</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('把建立執行緒需要的參數全部寫進 flash', {
    goal: '_k_thread_data_thread_b 在 flash 裡記著 thread_b 的物件位址、堆疊、入口函式、優先級和延遲，而且被排進一個核心找得到的清單。',
    problem: '開機時，核心要替 thread_b 做的事，跟執行期呼叫 <code>k_thread_create(…)</code> 一樣，需要同一組參數。這組參數在燒錄前就固定，而且之後不會變，放在 RAM 是浪費。' +
      '核心還得能找到「所有用 <code>K_THREAD_DEFINE</code> 定義的執行緒」，但它不可能知道使用者取了什麼名字。所以參數要放進一張<b>核心知道頭尾的清單</b>，而且這張清單只放在 flash。' })
  .code({
    file: K, fn: '#define Z_THREAD_INITIALIZER(thread, stack, stack_size,', end: '	}',
    focus: {
      th: { has: '.init_thread = (thread),', refs: ['d-th'] },
      st: { has: '.init_stack = (stack),', refs: ['d-st'] },
      en: { has: '.init_entry = (k_thread_entry_t)entry,', refs: ['d-en'] },
      pr: { has: '.init_prio = (prio),', refs: ['d-pr'] },
      nm: { has: '.init_name = STRINGIFY(tname),', refs: ['d-nm'] },
      dl: { has: 'Z_THREAD_INIT_DELAY_INITIALIZER(delay)', refs: ['d-dl'] },
    },
  })
  .p(`除了 <code>init_name</code>，每個欄位都對應 <code>k_thread_create</code> 的一個參數。${r('d-th', '<code>init_thread</code>')} 指回上一節的 <code>_k_thread_obj_thread_b</code>，${r('d-st', '<code>init_stack</code>')} 指回堆疊，${r('d-dl', '<code>init_delay</code>')} 是延遲（0 ms 換算成 0 個 <b>tick</b>，tick 是核心計時的最小單位，<code>B7</code> 的 1 tick = 10 ms）。` +
     `${r('d-nm', '<code>init_name</code>')} 用 <code>STRINGIFY</code> 把巨集參數 <code>thread_b</code> 變成字串 <code>"thread_b"</code>；<code>k_thread_create</code> 沒有名字參數，所以第 5 節的 thread_a 要另外呼叫 <code>k_thread_name_set</code>。注意 ${r('d-en', '<code>init_entry</code>')} 的值 <code>0x161</code> 是奇數：Cortex-M 只跑 Thumb 指令集，硬體規定函式指標最低位元必須設成 1 當作 <b>Thumb 標記</b>，真正的指令起點在偶數位址 <code>0x160</code>（Ch3 第 4 回會再遇到）。`,
     { cite: [K, '__syscall k_tid_t k_thread_create(struct k_thread *new_thread,'] })
  .p('因為變數宣告是 <code>const</code>，它在 flash 裡。存放它的輸出區段用的是 <code>ITERABLE_SECTION_ROM</code>，展開後只有 <code>&gt; FLASH</code>，沒有 <code>AT</code>，也就是只有一個位址，不需要開機時複製。而且它用 <code>Z_LINK_ITERABLE</code>，外面包了 <code>KEEP</code>：',
     { cite: [ROMLD, 'ITERABLE_SECTION_ROM(_static_thread_data, Z_LINK_ITERABLE_SUBALIGN)'] })
  .code({
    file: 'build-sync/zephyr/linker.cmd', fn: '_static_thread_data_area : {', end: '_static_thread_data_area : {',
    title: 'build-sync/zephyr/linker.cmd（建置時產生）',
    focus: { l: { has: '_static_thread_data_area : {' } },
    note: '結尾是 <code>} &gt; FLASH</code>。區段名以底線開頭，所以頭尾符號多一個底線：<code>__static_thread_data_list_start</code>。',
  })
  .fig({
    type: 'struct', id: 'sd', name: '_k_thread_data_thread_b（flash · GDB）',
    fields: [
      { id: 'd-th', name: 'init_thread', type: 'struct k_thread *', val: '&_k_thread_obj_thread_b', note: '指回上一節的執行緒結構', cls: 'hot' },
      { id: 'd-st', name: 'init_stack', type: 'k_thread_stack_t *', val: '_k_thread_stack_thread_b', note: '指回上一節的堆疊' },
      { id: 'd-sz', name: 'init_stack_size', type: 'unsigned int', val: '1024' },
      { id: 'd-en', name: 'init_entry', type: 'k_thread_entry_t', val: '0x161', note: 'thread_b_entry_point（最低位元 1 是 Thumb 標記）' },
      { gap: 'init_p1 / p2 / p3 = 0' },
      { id: 'd-pr', name: 'init_prio', type: 'int', val: '7' },
      { id: 'd-op', name: 'init_options', type: 'uint32_t', val: '0' },
      { id: 'd-nm', name: 'init_name', type: 'const char *', val: '"thread_b"' },
      { id: 'd-dl', name: 'init_delay', type: 'k_timeout_t', val: '{ticks = 0}', cls: 'meta' },
    ],
    caption: '整筆資料在燒錄前就固定：大小、優先級、延遲由編譯器填，4 個位址（執行緒結構、堆疊、入口、名字）由連結器填。B7 的清單只有這一筆，頭尾符號剛好相差 48 B。',
  })
  .p(`把前兩回的 <code>K_SEM_DEFINE</code> 和這裡的 <code>K_THREAD_DEFINE</code> 擺在一起比，就能看懂為什麼兩者用 iterable section 的方式不同：`)
  .fig({
    type: 'table', id: 'vssem',
    cols: ['比較項目', '<code>K_SEM_DEFINE</code>（第 2–3 回）', '<code>K_THREAD_DEFINE</code>（本回）'],
    rows: [
      { id: 'vs-body', cells: ['物件本體在哪', '<code>struct k_sem</code> 直接放進 RAM 的 <code>k_sem_area</code>', '<code>struct k_thread</code> 在 <code>.bss</code>、堆疊在 <code>noinit</code>（都是普通 RAM 全域變數）'] },
      { id: 'vs-sec', cells: ['排進 iterable section 的是誰', '物件本體自己（在 RAM，初值在 flash）', '48 B 的唯讀<b>建立參數卡</b> <code>_static_thread_data</code>（只放 flash）'], cls: 'hot' },
      { id: 'vs-keep', cells: ['有沒有包 <code>KEEP</code>', '沒有（<code>GC_ALLOWED</code>）：沒人用 <code>&amp;sem</code> 就可丟掉', '有 <code>KEEP</code>：程式不會直接寫 <code>&amp;_k_thread_data_*</code>，只靠開機迴圈走訪'] },
      { id: 'vs-boot', cells: ['開機誰來處理', '<code>arch_data_copy</code> 整批複製初值即可用', '<code>z_init_static_threads</code> 讀參數卡，填好 RAM 裡的 <code>k_thread</code> 並排隊'] },
    ],
    caption: 'semaphore 填好初值就能直接用；執行緒還需要填堆疊 frame 和排進佇列，所以把不變的參數卡留在 flash、開機走訪一次建起來最省 RAM。',
  })
  .aside('對照 <code>B1</code>（hello_world）：它沒有任何 <code>K_THREAD_DEFINE</code>，<code>build/zephyr/zephyr.map</code> 裡 <code>__static_thread_data_list_start</code> 和 <code>__static_thread_data_list_end</code> 都是 <code>0x2298</code>，清單長度 0。這張清單一定存在，只是可以是空的。',
     { kind: 'deep' })
  .conclude('thread_b 的建立參數是 flash 裡的一筆 48 B 常數，被 KEEP 保留在 _static_thread_data_area 這張只有頭尾符號的清單裡。',
    { proof: 'GDB：<code>p *(struct _static_thread_data *)0x27a0</code> → <code>init_thread = 0x20000060, init_stack = 0x20000518, init_stack_size = 1024, init_entry = 0x161, init_prio = 7, init_name = "thread_b", init_delay = {ticks = 0}</code>，字串 <code>"thread_b"</code> 在 <code>0x2864</code>；清單頭尾是 <code>0x27a0</code> 和 <code>0x27d0</code>，<code>(end − start)/sizeof</code> → <code>1</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('開機時把清單上的每個執行緒建起來', {
    goal: '開機後，thread_b 的 struct k_thread 被填好：堆疊、入口、優先級都設定完成，狀態是 SLEEPING。',
    problem: '現在 flash 裡有參數，RAM 裡有一個全是 0 的 <code>_k_thread_obj_thread_b</code>。總要有人在開機的某個時間點，拿著參數去填這個結構。' +
      '這件事跟 <code>k_thread_create</code> 做的一樣，所以最省事的做法是<b>走訪清單，對每一筆呼叫同一個建立函式</b>。時間點則要在核心初始化完、應用程式的 <code>main()</code> 之前。' })
  .p('開機時，核心的 <code>bg_thread_main</code>（Ch3 第 5 回會細講）跑完 <code>APPLICATION</code> 這個 init level 之後，它呼叫 <code>z_init_static_threads()</code>。這個函式的前半段就是我們猜的迴圈：',
     { cite: [INIT, 'z_init_static_threads();', 307] })
  .code({
    file: INIT, fn: 'static void z_init_static_threads(void)', title: 'z_init_static_threads（節錄）', to: 'thread_data->init_thread->init_data = thread_data;',
    focus: {
      each: { has: 'STRUCT_SECTION_FOREACH(_static_thread_data, thread_data) {', near: 69, refs: ['tobj'] },
      setup: { has: 'z_setup_new_thread(', refs: ['i-obj'] },
      back: { has: 'thread_data->init_thread->init_data = thread_data;', refs: ['i-back'] },
    },
  })
  .p(`${r('tobj', '<code>STRUCT_SECTION_FOREACH</code>')} 就是上一回的 for 迴圈，從 <code>__static_thread_data_list_start</code> 走到 <code>_end</code>。每一筆都原封不動地交給 ${r('i-obj', '<code>z_setup_new_thread</code>')}，它也是 <code>k_thread_create</code> 內部用的那一個。` +
     `最後一行把 ${r('i-back', '<code>init_data</code>')} 指回清單裡的這一筆，讓執行緒之後還找得到自己的建立參數。`)
  .p('<code>z_setup_new_thread</code> 內部（Ch4 第 2、3 回細講）把狀態設成 <code>_THREAD_SLEEPING</code>（<code>0x04</code>），也就是「已經建好，但還沒進 ready queue」。<code>thread_state</code> 是一個 byte，每個位元代表一種狀態：<code>0x04</code> 是 SLEEPING，<code>0x80</code> 是 QUEUED（完整的位元表在 Ch4 第 2 回）：',
     { cite: [TH, 'z_init_thread_base(&new_thread->base, prio, _THREAD_SLEEPING, options);'] })
  .fig({
    type: 'struct', id: 'tobj', name: '_k_thread_obj_thread_b（RAM）',
    structs: [
      { name: '進入 z_setup_new_thread 前', fields: [
        { id: 'i-st0', name: 'base.thread_state', val: '0x00', note: '.bss 清 0 的結果', cls: 'dim' },
        { id: 'i-in0', name: 'init_data', val: 'NULL', cls: 'dim' },
      ] },
      { name: '第一個迴圈之後', fields: [
        { id: 'i-obj', name: 'base.thread_state', val: '0x04', note: 'SLEEPING', cls: 'hot' },
        { id: 'i-back', name: 'init_data', val: '&_k_thread_data_thread_b', note: '指回 flash 那一筆', cls: 'meta' },
      ] },
    ],
    caption: '左卡是開機 .bss 清 0 後的空白結構；右卡是第一個迴圈呼叫 z_setup_new_thread 之後，狀態變成 SLEEPING（0x04），init_data 指回 flash 參數卡。',
  })
  .conclude('z_init_static_threads 走訪清單，對 thread_b 呼叫 z_setup_new_thread，它的狀態從 0x00 變成 0x04（SLEEPING），init_data 指回 flash 那一筆參數。',
    { proof: 'GDB：<code>break z_setup_new_thread if new_thread == &amp;_k_thread_obj_thread_b</code>，<code>bt</code> 顯示呼叫者是 <code>z_init_static_threads</code>（<code>init.c:70</code>，內聯在 <code>bg_thread_main</code>）；進入時 <code>thread_state</code>=<code>0x0</code>，<code>finish</code> 後 <code>0x4</code>；在 <code>k_sched_lock</code> 時 <code>init_data</code>=<code>0x27a0</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('讓清單上的執行緒按指定的延遲開始排隊', {
    goal: 'thread_b 的延遲是 0，所以在 main() 開始之前，它已經在 ready queue 上（QUEUED）。',
    problem: '上一節建好的執行緒還在 SLEEPING，排程器不會選它。<code>K_THREAD_DEFINE</code> 的最後一個參數說了要延遲多久：0 表示馬上可以跑，大於 0 表示過一段時間再跑。' +
      '還有一個麻煩：如果清單有好幾個執行緒，第一個一進 ready queue 就可能搶走 CPU，後面的就來不及排。所以要<b>先鎖住排程器，全部排好再解鎖</b>。' })
  .code({
    file: INIT, fn: 'static void z_init_static_threads(void)',
    from: 'k_sched_lock();', to: 'k_sched_unlock();',
    focus: {
      lock: { has: 'k_sched_lock();', refs: ['q-lock'] },
      sch: { has: 'thread_schedule_new(thread_data->init_thread, init_delay);', refs: ['q-st'] },
      un: { has: 'k_sched_unlock();', refs: ['q-lock'] },
    },
  })
  .p(`第二個迴圈被 ${r('q-lock', '<code>k_sched_lock</code> 和 <code>k_sched_unlock</code>')} 包住，這段期間不會換人。每一筆交給 <code>thread_schedule_new</code>，它依延遲決定怎麼做：`)
  .code({
    file: KT, fn: 'static inline void thread_schedule_new(struct k_thread *thread, k_timeout_t delay)',
    focus: {
      now: { has: 'if (K_TIMEOUT_EQ(delay, K_NO_WAIT)) {', refs: ['q-st'] },
      st: { has: 'k_thread_start(thread);', near: 63, refs: ['q-st'] },
      to: { has: 'z_add_thread_timeout(thread, delay);' },
    },
  })
  .p(`延遲是 0（<code>K_NO_WAIT</code>），所以呼叫 ${r('q-st', '<code>k_thread_start</code>')}。它在 <code>kernel.h</code> 裡只有一行：<code>k_wakeup(thread)</code>。<code>k_wakeup</code> 清掉 SLEEPING 位元，再把執行緒放進 ready queue，<code>thread_state</code> 因此多了 <code>QUEUED</code>（<code>0x80</code>）。延遲大於 0 時，則是掛一個 timeout，時間到了再叫醒（Ch11）。`,
     { cite: [[K, 'static inline void k_thread_start(k_tid_t thread)'], [TH, 'z_mark_thread_as_not_sleeping(thread);']] })
  .fig({
    type: 'flow', id: 'sched',
    nodes: [
      { id: 'q-lock', label: 'k_sched_lock', sub: '先鎖住，不換人', kind: 'note', col: 0, row: 0 },
      { id: 'q-st', label: 'k_thread_start', sub: '= k_wakeup：0x04 → 0x80', kind: 'code', col: 1, row: 0 },
      { id: 'q-un', label: 'k_sched_unlock', sub: '解鎖，main 仍最優先', kind: 'note', col: 2, row: 0 },
      { id: 'q-main', label: 'main() 先跑', sub: 'thread_b 在 ready queue 等', kind: 'ok', col: 2, row: 1 },
    ],
    edges: [
      { from: 'q-lock', to: 'q-st', kind: 'call' },
      { from: 'q-st', to: 'q-un', kind: 'call' },
      { from: 'q-un', to: 'q-main', kind: 'pass' },
    ],
    caption: 'Zephyr 的優先級數字越小越優先。main 是 0、thread_b 是 7，所以解鎖後仍是 main 繼續跑。',
  })
  .aside('<code>k_thread_start</code> 的註解說它是相容舊程式的 API：現在的執行緒建好時本來就是 sleeping，start 就是叫醒它。' +
     '<br><code>B7</code> 有 <code>CONFIG_SYS_CLOCK_EXISTS</code>，走上面那段；沒有系統時鐘時改看 <code>K_FOREVER</code>，不是 <code>K_FOREVER</code> 就直接 start。',
     { kind: 'deep' })
  .conclude('第二個迴圈在排程器鎖住時呼叫 thread_schedule_new；thread_b 延遲 0，被 k_wakeup 放進 ready queue，main() 開始時它已是 0x80（QUEUED）。',
    { proof: 'GDB 停在 <code>main</code>，用 <code>p/x</code>（以十六進位印出值）：<code>p/x _k_thread_obj_thread_b.base.thread_state</code> → <code>0x80</code>，<code>base.prio</code> → <code>7</code>，<code>z_main_thread.base.prio</code> → <code>0</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('在執行期建立執行緒，也不配置記憶體', {
    goal: 'main() 用 k_thread_create 建立的 thread_a，用的也是連結期就有位址的堆疊和 struct k_thread。',
    problem: '<code>K_THREAD_DEFINE</code> 的執行緒在開機時自動建立。但有時候你想自己決定什麼時候建立、什麼時候開始，例如先設好名字再開始。' +
      '那就要在執行期呼叫 <code>k_thread_create</code>。問題是：在執行期建立，是不是就要在執行期配置記憶體？' })
  .code({
    file: MAIN, fn: 'K_THREAD_STACK_DEFINE(thread_a_stack_area, STACKSIZE);', end: 'static struct k_thread thread_a_data;',
    focus: {
      stk: { has: 'K_THREAD_STACK_DEFINE(thread_a_stack_area, STACKSIZE);', refs: ['a-stk'] },
      obj: { has: 'static struct k_thread thread_a_data;', refs: ['a-obj'] },
    },
  })
  .code({
    file: MAIN, fn: 'int main(void)', title: 'main（節錄）', end: 'k_thread_name_set(&thread_a_data, "thread_a");',
    focus: {
      cr: { has: 'k_thread_create(&thread_a_data, thread_a_stack_area,', refs: ['a-obj', 'a-stk'] },
      fv: { has: 'PRIORITY, 0, K_FOREVER);', refs: ['a-s4'] },
    },
  })
  .p(`sample 自己宣告了 ${r('a-stk', '堆疊 <code>thread_a_stack_area</code>')} 和 ${r('a-obj', '<code>thread_a_data</code>')}，兩個都是全域變數，位址在連結期就固定。<code>k_thread_create</code> 只是把這兩個位址交給核心，<b>核心不配置任何東西</b>。` +
     `它的內部和開機時一樣：先 <code>z_setup_new_thread</code>，再 <code>thread_schedule_new</code>。延遲給的是 <code>K_FOREVER</code>，所以 thread_a ${r('a-s4', '停在 SLEEPING')}，直到 <code>main</code> 後面呼叫 <code>k_thread_start(&amp;thread_a_data)</code> 才進 ready queue。`,
     { cite: [TH, 'z_setup_new_thread(new_thread, stack, stack_size, entry, p1, p2, p3,', 1062] })
  .fig({
    type: 'table', id: 'cmp',
    cols: ['', 'thread_b（<code>K_THREAD_DEFINE</code>）', 'thread_a（<code>k_thread_create</code>）'],
    rows: [
      { id: 'a-obj', cells: ['<code>struct k_thread</code>', '<code>_k_thread_obj_thread_b</code>（巨集造的）', '<code>thread_a_data</code>（sample 宣告的）'] },
      { id: 'a-stk', cells: ['堆疊', '<code>_k_thread_stack_thread_b</code>，1024 B', '<code>thread_a_stack_area</code>，1024 B'] },
      { cells: ['誰呼叫 <code>z_setup_new_thread</code>', '<code>z_init_static_threads</code>（開機）', '<code>z_impl_k_thread_create</code>（main 裡）'] },
      { id: 'a-s4', cells: ['建好後', '0x04 → 立刻 <code>k_wakeup</code> → 0x80', '0x04，等 <code>k_thread_start</code> → 0x80'], cls: 'hot' },
    ],
    caption: '差別只在「誰、什麼時候」呼叫建立函式；記憶體兩者都是連結期就決定的全域變數。',
  })
  .conclude('thread_a 在執行期建立，但它的 struct k_thread 和堆疊是 sample 自己宣告的全域變數；建好後是 0x04，k_thread_start 之後變成 0x80。',
    { proof: 'GDB：停在 <code>z_impl_k_thread_name_set</code>（<code>k_thread_create</code> 剛返回）時 <code>thread_a_data.base.thread_state</code>=<code>0x4</code>；<code>z_impl_k_wakeup(&amp;thread_a_data)</code> <code>finish</code> 後 → <code>0x80</code>，current 仍是 main（<code>0x20000250</code>）；<code>nm</code>：<code>20000100 b thread_a_data</code>、<code>20000918 B thread_a_stack_area</code>' })

  .verify('<p>對照本回的 done，GDB 在 <code>B7</code> 上追 thread_b 的 <code>thread_state</code>：</p><ol>' +
    '<li><b>三樣東西</b>：<code>nm</code> 看到堆疊 <code>0x20000518</code>、結構 <code>0x20000060</code>、flash 裡的 <code>_k_thread_data_thread_b</code> <code>0x27a0</code>。</li>' +
    '<li><b>0x0 → 0x4</b>：<code>z_setup_new_thread</code> 被 <code>z_init_static_threads</code> 呼叫，進入時 <code>0x0</code>，返回後 <code>0x4</code>（SLEEPING）。</li>' +
    '<li><b>0x4 → 0x80</b>：進 <code>main</code> 時 <code>0x80</code>（QUEUED），<code>init_data</code>=<code>0x27a0</code>。</li>' +
    '<li><b>thread_a 也是靜態記憶體</b>：<code>thread_a_data</code> 在 <code>.bss</code> 的 <code>0x20000100</code>；建好後 <code>0x4</code>，<code>k_thread_start</code> 後 <code>0x80</code>。</li></ol>' +
    '<p>之後 thread_b 第一次進 <code>hello_loop</code> 時，current=<code>0x20000060</code>、SP=<code>0x200008f8</code>，正好在它自己的堆疊（<code>0x20000518</code>–<code>0x20000918</code>）裡。</p>')
  .next('到這裡，<code>B7</code> 的兩個 semaphore 和兩個執行緒，記憶體全部在連結期就有位址。那 Zephyr 到底有沒有動態配置？<code>kheap.c</code>、<code>dynamic.c</code> 是做什麼的？<code>B7</code> 的 RAM 裡有沒有 heap？最後一回，我們把整張 <code>.map</code> 攤開來清點，並把從巨集到位址的整條路串起來。')
  .emit();
