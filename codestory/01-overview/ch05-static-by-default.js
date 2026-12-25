// 第 5 回：確認整個系統預設不需要動態配置（大完結）
// K_HEAP_MEM_POOL_SIZE 不在 .config：由 kernel/CMakeLists.txt 用 -D 傳入，B7 的 compile_commands.json 是 0。
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config',
                      flags: { K_HEAP_MEM_POOL_SIZE: 0 } });  // CMake 的 -DK_HEAP_MEM_POOL_SIZE=0
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const INIT = 'zephyr/kernel/init.c';
const KCM = 'zephyr/kernel/CMakeLists.txt';
const MP = 'zephyr/kernel/mempool.c';
const MALLOC = 'zephyr/lib/libc/common/source/stdlib/malloc.c';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，<code>K_THREAD_DEFINE</code> 造出堆疊、<code>struct k_thread</code> 和 flash 裡的一筆 <code>_static_thread_data</code>；開機時 <code>z_init_static_threads</code> 走訪清單，thread_b 的狀態從 <code>0x00</code> 變 <code>0x04</code> 再變 <code>0x80</code>。' +
    'main 用 <code>k_thread_create</code> 建立的 thread_a，記憶體也是 sample 自己宣告的全域變數。')

  // ── 1 ────────────────────────────────────────────────
  .section('列出整個系統所有核心物件的位址', {
    goal: '一張表列出 B7 的每一個執行緒、堆疊和 semaphore，全部在 .map 裡有固定位址。',
    problem: '前四回只看了 sample 自己定義的四個物件。核心自己也有物件：main 執行緒、idle 執行緒、核心的全域狀態 <code>_kernel</code>，還有中斷用的堆疊。' +
      '如果「預設靜態配置」是真的，那這些物件也該在連結期就有位址，<b>整個 RAM 的用量在建置完就能算出來</b>。最直接的檢查方式是把符號表按位址排一遍。' })
  .p('核心自己的物件，用的是跟 sample 一樣的寫法：普通的全域變數加上堆疊巨集。<code>init.c</code> 開頭就是：')
  .code({
    file: INIT, fn: 'K_THREAD_STACK_DEFINE(z_main_stack, CONFIG_MAIN_STACK_SIZE);', title: 'z_main_stack 與 z_idle_stacks（節錄）', end: 'CONFIG_IDLE_STACK_SIZE);',
    focus: {
      ms: { has: 'K_THREAD_STACK_DEFINE(z_main_stack, CONFIG_MAIN_STACK_SIZE);', refs: ['c-ms'] },
      mt: { has: 'struct k_thread z_main_thread;', refs: ['c-mt'] },
      it: { has: 'struct k_thread z_idle_threads[CONFIG_MP_MAX_NUM_CPUS];', refs: ['c-it'] },
      is: { has: 'static K_KERNEL_STACK_ARRAY_DEFINE(z_idle_stacks,', refs: ['c-is'] },
    },
  })
  .p(`${r('c-mt', '<code>z_main_thread</code>')} 和 ${r('c-it', '<code>z_idle_threads</code>')} 就是普通的 <code>struct k_thread</code> 全域變數（<code>B7</code> 開啟 <code>CONFIG_MULTITHREADING=y</code>，所以這段條件編譯生效、不會灰掉），跟上一回的 <code>thread_a_data</code> 沒有兩樣；陣列大小 <code>CONFIG_MP_MAX_NUM_CPUS</code> 在 <code>B7</code> 是 1。` +
     `${r('c-ms', '<code>z_main_stack</code>')} 和 ${r('c-is', '<code>z_idle_stacks</code>')} 也是編譯期定好大小的陣列。另外，Cortex-M 硬體把堆疊指標分成兩個：一般執行緒有各自的堆疊，例外（包含中斷）則共用另一支<b>主堆疊指標</b>（<code>MSP</code>，Main Stack Pointer，Ch3 第 1 回會細講），指向 ${r('c-isr', '<code>z_interrupt_stacks</code>')}。把 <code>B7</code> 的符號表按位址排序，所有核心物件如下：`)
  .fig({
    type: 'table', id: 'census',
    cols: ['位址', '符號', '大小', '是什麼', '誰定義'],
    rows: [
      { id: 'c-sem', cells: ['<code>0x20000040</code>', '<code>thread_a_sem</code>、<code>thread_b_sem</code>', '16 B ×2', 'semaphore（data，開機複製）', '<code>K_SEM_DEFINE</code>'], cls: 'meta' },
      { id: 'c-tb', cells: ['<code>0x20000060</code>', '<code>_k_thread_obj_thread_b</code>', '160 B', 'thread_b', '<code>K_THREAD_DEFINE</code>'] },
      { id: 'c-ta', cells: ['<code>0x20000100</code>', '<code>thread_a_data</code>', '160 B', 'thread_a', 'sample 全域變數'] },
      { id: 'c-it', cells: ['<code>0x200001b0</code>', '<code>z_idle_threads</code>', '160 B', 'idle 執行緒', '<code>init.c</code>'] },
      { id: 'c-mt', cells: ['<code>0x20000250</code>', '<code>z_main_thread</code>', '160 B', 'main 執行緒', '<code>init.c</code>'] },
      { id: 'c-dm', cells: ['<code>0x200002f0</code>', '<code>_thread_dummy</code>', '160 B', '開機期間的假執行緒（Ch3）', '核心'] },
      { id: 'c-k', cells: ['<code>0x200003dc</code>', '<code>_kernel</code>', '288 B', '核心全域狀態：CPU 狀態（含 <code>current</code>）和 ready queue', '核心'], cls: 'info' },
      { id: 'c-sb', cells: ['<code>0x20000518</code>', '<code>_k_thread_stack_thread_b</code>', '1024 B', 'thread_b 堆疊', '<code>K_THREAD_DEFINE</code>'], cls: 'data' },
      { id: 'c-sa', cells: ['<code>0x20000918</code>', '<code>thread_a_stack_area</code>', '1024 B', 'thread_a 堆疊', 'sample'], cls: 'data' },
      { id: 'c-isr', cells: ['<code>0x20000d18</code>', '<code>z_interrupt_stacks</code>', '2048 B', '中斷堆疊（MSP）', '<code>init.c</code>'], cls: 'data' },
      { id: 'c-is', cells: ['<code>0x20001518</code>', '<code>z_idle_stacks</code>', '256 B', 'idle 堆疊', '<code>init.c</code>'], cls: 'data' },
      { id: 'c-ms', cells: ['<code>0x20001618</code>', '<code>z_main_stack</code>', '1024 B', 'main 堆疊', '<code>init.c</code>'], cls: 'data' },
      { id: 'c-end', cells: ['<code>0x20001a18</code>', '<code>_end</code>', '—', '映像用到的 RAM 到此為止', '連結器'], cls: 'hot' },
    ],
    caption: '沒有一個核心物件需要在執行期才決定位址。映像用到的 RAM 是 0x20000000–0x20001a18，共 6680 B，建置完就印出來了。',
  })
  .aside('表裡只列執行緒、堆疊、semaphore 和 <code>_kernel</code>。其餘 32 個小變數（timeout 佇列、時間片計數、UART 驅動資料）同樣在 <code>0x20000000</code>–<code>0x20000511</code> 之間，大小都在 32 B 以下。' +
     '<br><code>z_interrupt_stacks</code> 也定義在 <code>init.c</code>。Ch3 第 1、2 回會講它怎麼變成 MSP。',
     { kind: 'deep' })
  .conclude('B7 的 5 個執行緒結構（含 _thread_dummy）、5 塊堆疊、2 個 semaphore 和 _kernel 全部在連結期就有位址，映像用到的 RAM 結束在 _end = 0x20001a18。',
    { proof: '<code>arm-zephyr-eabi-nm -S -n zephyr.elf</code> 列出上表；<code>west build</code> 結尾印出 <code>RAM: 6680 B 64 KB 10.19%</code>（0x1a18 = 6680）' })

  // ── 2 ────────────────────────────────────────────────
  .section('找出動態配置的程式，並確認它沒有被編進來', {
    goal: '指出 Zephyr 裡負責動態配置的三個檔案，並證明 B7 的映像裡沒有 k_malloc、k_heap_alloc 和動態堆疊配置。',
    problem: '一般說法講 Zephyr「零動態配置」，可是 <code>zephyr/kernel/</code> 底下明明有 <code>kheap.c</code>（核心 heap）、<code>mempool.c</code>（<code>k_malloc</code>）、<code>dynamic.c</code>（執行期配置執行緒堆疊）。' +
      '所以正確的問題不是「有沒有」，而是「<b>預設有沒有被編進映像</b>」。第 1 回說過，<code>libkernel.a</code> 裡沒被用到的 .o 不會被連結進來；再加上 Kconfig 可以決定一個檔案編不編。我們逐個檢查。' })
  .p('先看 <code>dynamic.c</code>。<code>kernel/CMakeLists.txt</code> 用 <code>CONFIG_DYNAMIC_THREAD</code> 二選一：')
  .code({
    file: KCM, fn: 'if(${CONFIG_DYNAMIC_THREAD})', end: 'endif()', near: 183,
    focus: {
      on: { has: 'target_sources(kernel PRIVATE dynamic.c)', refs: ['h-dyn'] },
      off: { has: 'target_sources(kernel PRIVATE dynamic_disabled.c)', refs: ['h-dyn'] },
    },
  })
  .p(`<code>B7</code> 沒開 <code>CONFIG_DYNAMIC_THREAD</code>，所以編的是 ${r('h-dyn', '<code>dynamic_disabled.c</code>')}。它裡面的 <code>k_thread_stack_alloc</code> 只做一件事：回傳 <code>NULL</code>。`,
     { cite: ['zephyr/kernel/dynamic_disabled.c', 'return NULL;'] })
  .p('再看 <code>k_malloc</code>。<code>mempool.c</code> 會被編譯（<code>CONFIG_KERNEL_MEM_POOL=y</code>），但系統 heap 和 <code>k_malloc</code> 整段包在一個條件裡：')
  .code({
    file: MP, fn: '#if (K_HEAP_MEM_POOL_SIZE > 0)', end: '#define _SYSTEM_HEAP (&_system_heap)',
    title: 'zephyr/kernel/mempool.c（系統 heap 開頭）',
    focus: {
      c: { has: '#if (K_HEAP_MEM_POOL_SIZE > 0)', refs: ['h-mp'] },
    },
    note: '這個 <code>#if</code> 一直延伸到 <code>k_malloc</code> 之後；條件不成立時只剩 <code>#define _SYSTEM_HEAP NULL</code>。<code>K_HEAP_MEM_POOL_SIZE</code> 在 <code>B7</code> 是 0，所以這個區塊是灰色的。',
  })
  .p(`${r('h-mp', '<code>K_HEAP_MEM_POOL_SIZE</code>')} 不是 Kconfig 符號，而是 <code>kernel/CMakeLists.txt</code> 算出來，再用 <code>-D</code> 傳給編譯器的。它先把各子系統用 <code>CONFIG_HEAP_MEM_POOL_ADD_SIZE_*</code> 要求的大小加總，再和 <code>CONFIG_HEAP_MEM_POOL_SIZE</code> 比，取比較大的那個。<code>B7</code> 兩者都是 0，所以 <b><code>k_malloc</code> 根本沒有被編譯</b>。`,
     { cite: [[KCM, 'if(CONFIG_HEAP_MEM_POOL_SIZE LESS "${add_size_sum}")'], [KCM, 'zephyr_compile_definitions(K_HEAP_MEM_POOL_SIZE=${final_heap_size})']] })
  .p(`最後是 <code>kheap.c</code>：它一定會被編譯（列在 <code>kernel_sources</code> 裡），提供 <code>k_heap_init</code>、<code>k_heap_alloc</code>。但 <code>B7</code> 沒有任何程式呼叫它們，所以${r('h-kh', '連結器沒有從 <code>libkernel.a</code> 取出 <code>kheap.c.obj</code>')}。`,
     { cite: [KCM, 'kheap.c', 61] })
  .fig({
    type: 'table', id: 'dyn',
    cols: ['檔案', '提供什麼', '<code>B7</code> 為什麼沒有'],
    rows: [
      { id: 'h-dyn', cells: ['<code>dynamic.c</code>', '<code>k_thread_stack_alloc</code>：執行期配置堆疊', '<code>CONFIG_DYNAMIC_THREAD</code> 沒開；換成回傳 <code>NULL</code> 的 <code>dynamic_disabled.c</code>'] },
      { id: 'h-mp', cells: ['<code>mempool.c</code>', '<code>k_malloc</code>、<code>k_free</code>、系統 heap', '<code>K_HEAP_MEM_POOL_SIZE=0</code>，<code>k_malloc</code> 和系統 heap 沒被編譯；<code>k_free</code> 有編譯，但沒人用到，沒被連結進來'] },
      { id: 'h-kh', cells: ['<code>kheap.c</code>', '<code>k_heap_init</code>、<code>k_heap_alloc</code>', '有編譯，但沒人呼叫，沒被連結進來'] },
    ],
    caption: '三個檔案都存在，所以不是「零動態配置」；三條路在 B7 都沒有進入映像，所以是「預設靜態配置」。',
  })
  .aside('「預設」的意思要說清楚：任何子系統只要在 Kconfig 設了 <code>HEAP_MEM_POOL_ADD_SIZE_*</code>，系統 heap 就會自動出現，不需要應用程式知道。<code>B7</code> 剛好沒有這樣的子系統。例外是開了 <code>CONFIG_HEAP_MEM_POOL_IGNORE_MIN</code>：這時不加總，直接用 <code>CONFIG_HEAP_MEM_POOL_SIZE</code>。<code>B7</code> 沒開。' +
     '<br><code>dynamic_disabled.c</code> 的 <code>z_impl_k_thread_stack_alloc</code> 本身也沒人呼叫，所以同樣不在 <code>B7</code> 的符號表裡。',
     { kind: 'deep' })
  .conclude('三個動態配置的檔案都存在，但 B7 沒有開 DYNAMIC_THREAD、系統 heap 大小是 0、k_heap 沒人用，所以映像裡沒有任何核心的動態配置函式。',
    { proof: '<code>nm zephyr.elf | grep -E \'k_malloc|k_free|k_heap_alloc|k_heap_init|k_thread_stack_alloc\'</code> → 沒有輸出；<code>zephyr.map</code> 裡找不到 <code>kheap.c.obj</code> 和 <code>mempool.c.obj</code>；<code>compile_commands.json</code> 裡 106 個編譯指令都帶 <code>-DK_HEAP_MEM_POOL_SIZE=0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('看清楚剩下的 RAM 被誰準備好了', {
    goal: '說明 B7 的 RAM 在 _end 之後的 58856 B 去了哪裡：它被準備成 libc 的 malloc heap，但 malloc 本身沒有被連結。',
    problem: '<code>B7</code> 的 RAM 有 64 KB，映像只用了 6680 B。剩下的部分是空著，還是有人拿去用？' +
      '核心沒有 heap，但 C 函式庫（<code>B7</code> 用 picolibc，<code>malloc</code> 由 Zephyr 的 <code>common</code> libc 提供）可能有自己的。<code>B7</code> 的 <code>CONFIG_COMMON_LIBC_MALLOC_ARENA_SIZE=-1</code>，意思是「把剩下的 RAM 都給 malloc」。那開機時一定有人去設定這塊 heap。' })
  .p('負責的是 <code>malloc.c</code> 的 <code>malloc_prepare</code>。這裡的 <b>arena</b> 是 C 函式庫預留給 <code>malloc</code> 切分管理的一整塊連續記憶體池；設定值 <code>-1</code> 時，heap 的起點和大小這樣算：')
  .code({
    file: MALLOC, fn: '#   define USED_RAM_END_ADDR   POINTER_TO_UINT(&_end)', end: 'ROUND_DOWN(HEAP_AVAIL, HEAP_ALIGN)',
    skip: [['defined(CONFIG_SOC_FAMILY_INTEL_ADSP))', '#   else'], ['#   endif /* else CONFIG_XTENSA */', '#   endif /* else CONFIG_XTENSA */']],
    focus: {
      end: { has: '#   define USED_RAM_END_ADDR   POINTER_TO_UINT(&_end)', refs: ['r-base'] },
      base: { has: 'ROUND_UP(USED_RAM_END_ADDR, HEAP_ALIGN)', refs: ['r-base'] },
      avail: { has: 'HEAP_OFFSET < (size_t)DT_CHOSEN_SRAM_SIZE', refs: ['r-heap'] },
    },
  })
  .p(`${r('r-base', '起點是 <code>_end</code>')}，也就是映像用到的最後一個位元組之後；${r('r-heap', '大小是從起點到 SRAM 結尾')}（硬體描述檔 devicetree 裡寫的 64 KB，Ch2 細講）。<code>malloc_prepare</code> 用 <code>SYS_INIT(…, POST_KERNEL, …)</code> 登記，開機的 <code>POST_KERNEL</code> 階段一定會跑，把這塊記憶體初始化成 <code>z_malloc_heap</code>。`,
     { cite: [MALLOC, 'SYS_INIT(malloc_prepare, POST_KERNEL, CONFIG_KERNEL_INIT_PRIORITY_LIBC);'] })
  .p('可是 <code>B7</code> 沒有任何程式呼叫 <code>malloc</code>。<code>malloc.c</code> 所在的函式庫和 <code>libkernel.a</code> 不同：它連結時帶 <code>--whole-archive</code>，不管有沒有人用，每個 .o 都拉進來。拉進來之後，<code>malloc_prepare</code> 登記在 init level 清單裡（Ch3 第 3 回），所以留下；<code>malloc</code> 和它在同一個 .o 裡，但沒有人引用，所以被連結參數 <code>--gc-sections</code>（丟掉沒人引用的區段）丟掉。結果是：<b>heap 準備好了，但沒有一個函式能從裡面拿記憶體</b>。',
     { cite: ['zephyr/CMakeLists.txt', 'set(WHOLE_ARCHIVE_LIBS ${ZEPHYR_LIBS_PROPERTY})'] })
  .p('到這裡，「原始碼裡有、映像裡沒有」出現了三種不同的原因：')
  .fig({
    type: 'table', id: 'gone',
    cols: ['原因', '<code>B7</code> 的例子', '怎麼看出來'],
    rows: [
      { id: 'g-nc', cells: ['<b>沒有編譯</b>：設定沒開，或 <code>#if</code> 不成立', '<code>dynamic.c</code>、<code>k_malloc</code>', '<code>libkernel.a</code> 裡就沒有'] },
      { id: 'g-np', cells: ['有編譯，但<b>整個 .o 沒有從 .a 拉進來</b>', '<code>kheap.c</code>、<code>k_free</code>', '<code>libkernel.a</code> 裡有，<code>zephyr.map</code> 裡沒有'] },
      { id: 'g-gc', cells: ['.o 有拉進來，但<b>沒人引用的區段被丟掉</b>', '<code>malloc</code>', '列在 <code>zephyr.map</code> 的 <code>Discarded input sections</code>'] },
    ],
    caption: '三種原因發生在不同時候：第一種在編譯，後兩種在連結。',
  })

  .fig({
    type: 'memory', id: 'ram',
    title: 'B7 的 64 KB RAM（寬度示意）',
    regions: [
      { id: 'r-img', label: '映像（data + bss + 堆疊）', sub: '0x20000000–0x20001a18 · 6680 B', w: 6, cls: 'data' },
      { id: 'r-heap', label: 'z_malloc_heap 管理的區域', sub: '0x20001a18–0x20010000 · 58856 B · 沒人配置', w: 16, cls: 'free' },
    ],
    ptrs: [
      { id: 'r-base', label: '_end = heap 起點 0x20001a18', at: 'r-heap' },
      { id: 'r-top', label: 'z_malloc_heap_end 0x20010000', at: 'r-heap:end', side: 'top' },
    ],
    caption: '寬度沒有按比例。映像的物件位址全在連結期決定；右邊那塊只在開機時被 sys_heap_init 寫了管理資訊。',
  })
  .aside('連「預設靜態配置」都要加註。核心物件全是靜態的，但 libc 的 malloc arena 在 <code>B7</code> 預設會被建起來（<code>CONFIG_COMMON_LIBC_MALLOC=y</code>，arena -1）。只要應用程式呼叫一次 <code>malloc</code>，<code>malloc</code> 就會被連結進來，從這塊 heap 配置。' +
     '<br><code>sys_heap_init</code> 在這塊 heap 裡只寫了 76 B，其餘 58780 B 沒有碰。量法是先用 GDB 把整塊填滿 <code>0xAA</code>，等函式返回再比對（<code>verify/ch01-heap.gdb</code>）。寫入的位置有 4 段：' +
     '<br>① 位移 0，4 B：第一塊的標頭。這一塊放管理資料本身，標成「使用中」。' +
     '<br>② 位移 8，60 B：<code>end_chunk</code>、<code>avail_buckets</code> 和 13 個空閒串列的開頭。' +
     '<br>③ 位移 72，8 B：剩下那一大塊空閒區的標頭，以及它在空閒串列裡的前後指標。' +
     '<br>④ 位移 58848，4 B：結尾標記的標頭。',
     { kind: 'deep' })
  .conclude('B7 在 POST_KERNEL 階段把 _end 到 SRAM 結尾的 58856 B（0xe5e8） 初始化成 libc 的 z_malloc_heap，但 malloc 沒有被連結，核心物件也沒有一個來自這塊 heap。',
    { proof: 'GDB 停在 <code>main</code>：<code>p/x z_malloc_heap</code> → <code>{heap = 0x20001a18, …}</code>，<code>p/x z_malloc_heap_end</code> → <code>0x20010000</code>；<code>nm</code>：有 <code>00000994 t malloc_prepare</code>、<code>20001a18 B _end</code>，沒有 <code>malloc</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('和 Linux 建立程式的方式對照', {
    goal: '用一張表說清楚：B7 在執行期不建立行程、不載入程式，「新的執行」只是把一個靜態的 struct k_thread 填好。',
    problem: '讀到這裡，你可能會拿 Linux 來比：Linux 用 <code>fork()</code> 複製一個行程，再用 <code>exec()</code> 從檔案載入新程式。這兩步都需要在執行期配置大量記憶體。' +
      'Zephyr 有沒有對應的東西？前四回其實已經給了答案，只是還沒放在一起比。' })
  .fig({
    type: 'table', id: 'linux',
    cols: ['問題', 'Linux（一般資料）', 'Zephyr（<code>B7</code>，本章實測）'],
    rows: [
      { id: 'x-img', cells: ['程式從哪裡來', '執行期 <code>exec()</code> 從檔案系統載入 ELF', '建置時和核心連成一個 <code>zephyr.elf</code>，燒進 flash（第 1 回）'] },
      { id: 'x-as', cells: ['位址空間', '每個行程一個，MMU 轉換', '整個系統一個，<code>&amp;thread_a_sem</code> 就是 <code>0x20000040</code>（第 1 回）'] },
      { id: 'x-call', cells: ['呼叫核心', '系統呼叫陷入核心', '<code>bl z_impl_k_sem_take</code>，一次函式呼叫（第 1 回）'] },
      { id: 'x-new', cells: ['開一條新的執行', '<code>fork()</code> 複製行程，核心配置 task 結構', '填好一個靜態的 <code>struct k_thread</code>：<code>z_setup_new_thread</code>（第 4 回）'], cls: 'hot' },
      { id: 'x-obj', cells: ['核心物件從哪來', '執行期由核心配置', '編譯期由巨集定義、連結器排好位址（第 2、3 回）'] },
    ],
    caption: 'Linux 欄是一般資料，本教材沒有引用 Linux 原始碼驗證；Zephyr 欄每一格都對應前面某一回的實測。',
  })
  .p(`最關鍵的是第 4 列 ${r('x-new', '「開一條新的執行」')}。因為 ${r('x-img', '程式在建置時就連成單一映像')}、${r('x-as', '所有執行緒共用同一個位址空間')}，${r('x-call', '呼叫核心只是一條普通函式呼叫')}，${r('x-obj', '核心物件的位址也在連結期就排好')}——所以開一條新的執行緒不需要複製行程，也不需要從檔案載入任何東西，<b>只要給核心一塊已經存在的 <code>struct k_thread</code> 和一塊已經存在的堆疊</b>。不管是開機時的 <code>z_init_static_threads</code>，還是執行期的 <code>k_thread_create</code>，最後都是呼叫同一個 <code>z_setup_new_thread</code>。`,
     { cite: ['zephyr/kernel/thread.c', 'z_setup_new_thread(new_thread, stack, stack_size, entry, p1, p2, p3,', 1062] })
  .aside('Zephyr 有一個選用的功能叫 LLEXT（<code>CONFIG_LLEXT</code>，原始碼在 <code>zephyr/subsys/llext/</code>），可以在執行期載入一段編好的程式，再和主映像連結。<code>B7</code> 的 <code>.config</code> 沒有開。載入的程式仍然和核心在同一個系統裡，不是 Linux 的行程。',
     { kind: 'note', title: '選用功能：執行期載入' })
  .conclude('B7 沒有 fork/exec 的對應物：程式在建置時就和核心連在一起，新執行緒只是填好一個已經有位址的 struct k_thread，所以不需要執行期配置。',
    { proof: '第 4 回實測：thread_b 由 <code>z_init_static_threads</code>、thread_a 由 <code>z_impl_k_thread_create</code> 呼叫 <code>z_setup_new_thread</code>，兩者的 <code>new_thread</code> 參數（<code>0x20000060</code>、<code>0x20000100</code>）都是 <code>nm</code> 裡已有的位址' })

  // ── 5 ────────────────────────────────────────────────
  .section('把一個 semaphore 從巨集到位址的路串起來', {
    goal: '用一張圖重走 thread_a_sem 和 thread_b 從原始碼到開機可用的每一站，每一站都附本章量到的值。',
    problem: '五回下來，每回只看一段。現在把整條路接起來：一行巨集，經過編譯器、連結器、開機程式，最後變成執行緒可以直接用的物件。' +
      '這條路上有<b>哪幾站在編譯期、哪幾站在開機時</b>？執行期有沒有任何一站？' })
  .fig({
    type: 'flow', id: 'path',
    nodes: [
      { id: 'p-def', label: 'K_SEM_DEFINE', sub: '編譯期 · 第 2 回', kind: 'code', col: 0, row: 0 },
      { id: 'p-sec', label: '.o 裡的區段', sub: '16 B · 第 2 回', kind: 'mem', col: 1, row: 0 },
      { id: 'p-link', label: 'k_sem_area', sub: '連結期 · 第 3 回', kind: 'mem', col: 2, row: 0 },
      { id: 'p-copy', label: 'arch_data_copy', sub: '開機 · 第 3 回', kind: 'hw', col: 2, row: 1 },
      { id: 'p-use', label: 'k_sem_take', sub: '執行期 · 第 1 回', kind: 'ok', col: 1, row: 1 },
      { id: 'p-td', label: 'K_THREAD_DEFINE', sub: '編譯期 · 第 4 回', kind: 'code', col: 0, row: 2 },
      { id: 'p-init', label: '建立 thread_b', sub: '開機 · 第 4 回', kind: 'hw', col: 1, row: 2 },
    ],
    edges: [
      { from: 'p-def', to: 'p-sec', kind: 'data' },
      { from: 'p-sec', to: 'p-link', kind: 'data' },
      { from: 'p-link', to: 'p-copy', kind: 'data' },
      { from: 'p-copy', to: 'p-use', kind: 'call' },
      { from: 'p-td', to: 'p-init', kind: 'data' },
      { from: 'p-init', to: 'p-use', kind: 'call' },
    ],
    caption: '每格標出它發生的階段。數值：區段 16 B → VMA 0x20000040 / LMA 0x2e44 → 開機複製；thread_b 0x00 → 0x04 → 0x80。只有 k_sem_take 那一格在執行期，而它只是使用。',
  })
  .p(`從圖上看得出整條路的分工。${r('p-def', '定義')}在編譯期，${r('p-link', '位址')}在連結期，${r('p-copy', '初值的搬移')}和${r('p-init', '執行緒的啟動')}在開機時，各自只做一次。` +
     `到了 ${r('p-use', '<code>hello_loop</code>')} 真正開始工作時，所有物件都已經就位，執行緒只是拿著一個連結期就固定的位址去用它。` +
     '這就是本章開頭問題的答案：物件的數量、大小和初值都寫在原始碼裡，又只有一個映像，所以連結器就能把位址全部排完，<b>開機後只剩複製初值和啟動執行緒</b>。Zephyr 也提供執行期的做法（<code>k_sem_init</code>、<code>k_thread_create</code>），但記憶體同樣可以是事先宣告的全域變數（第 4 回）。')
  .conclude('thread_a_sem 和 thread_b 從巨集到可用，只經過編譯、連結和開機三個階段；執行期的 hello_loop 只使用物件，不配置物件。',
    { proof: '本章實測串成一列：<code>objdump -h</code> 區段 <code>0x10</code> → <code>.map</code> VMA <code>0x20000040</code> / LMA <code>0x2e44</code> → 復位時 RAM 還沒有初值（QEMU 上是 0）、<code>main</code> 時為 <code>{0x20000040, 0x20000040, 1, 1}</code> → thread_b 狀態 <code>0x0</code>→<code>0x4</code>→<code>0x80</code> → <code>hello_loop</code> 裡 <code>other_sem</code>=<code>0x20000040</code>' })

  .verify('<p>對照本回的 done：</p><ol>' +
    '<li><b>全部有固定位址</b>：<code>nm -S -n</code> 列出 5 個執行緒結構、5 塊堆疊、2 個 semaphore 和 <code>_kernel</code>，都在 <code>0x20000040</code>–<code>0x20001a18</code> 之間。</li>' +
    '<li><b>核心沒有動態配置函式</b>：<code>nm</code> 找不到 <code>k_malloc</code>、<code>k_heap_alloc</code>、<code>k_thread_stack_alloc</code>；編譯參數 <code>-DK_HEAP_MEM_POOL_SIZE=0</code>。</li>' +
    '<li><b>libc heap 有準備、沒人用</b>：<code>z_malloc_heap.heap</code>=<code>0x20001a18</code>（等於 <code>_end</code>）、結尾 <code>0x20010000</code>；<code>malloc</code> 不在符號表裡。</li>' +
    '<li><b>整條路</b>：上一節的每一站都有本章量到的值。造物件的每一站都在 <code>main()</code> 之前；<code>main()</code> 之後只剩 <code>k_sem_take</code>，它只使用物件。</li></ol>' +
    '<p>QEMU 上兩個執行緒持續輪流印出 Hello World，表示這套「全部靜態」的系統確實能正常運作。</p>' +
    '<p><b>接下來讀哪一章</b>：只想先懂執行緒怎麼跑，建議接著讀 Ch3，Ch2 留到最後。Ch2 講設定檔怎麼變成 C 巨集，先跳過不影響讀後面各章。要改板子設定的人，照順序讀 Ch2。</p>')
  .emit();
