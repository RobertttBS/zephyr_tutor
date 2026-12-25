// 第 2 回：在編譯期造出一個 semaphore
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const K = 'zephyr/include/zephyr/kernel.h';
const KS = 'zephyr/include/zephyr/kernel_structs.h';
const IT = 'zephyr/include/zephyr/sys/iterable_sections.h';
const GCC = 'zephyr/include/zephyr/toolchain/gcc.h';
const MAIN = 'zephyr/samples/synchronization/src/main.c';

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，<code>B7</code> 的 <code>main.c</code> 和核心被連成同一個 <code>zephyr.elf</code>，只有一個位址空間；<code>k_sem_take</code> 就是一條 <code>bl z_impl_k_sem_take</code>，兩個執行緒用同一個位址 <code>0x20000040</code> 找到 <code>thread_a_sem</code>。' +
    '但 <code>main.c</code> 裡沒有任何一行呼叫 <code>k_sem_init</code>，這個 semaphore 的初值是哪來的？')

  // ── 1 ────────────────────────────────────────────────
  .section('讓 semaphore 的初值在燒錄前就填好', {
    goal: 'thread_a_sem 在程式燒進 flash 之前就有初值：等待佇列是空的、count=1、limit=1。',
    problem: '一個 semaphore 要能用，需要三樣東西：一個計數 <code>count</code>、一個上限 <code>limit</code>、一個等待佇列（拿不到的執行緒排在這裡）。' +
      '執行期初始化的做法是呼叫 <code>k_sem_init()</code> 一一填值。可是這三個值在寫程式時就已經知道了，何必等到執行期？' +
      'C 語言的全域變數可以帶初值，建置時就會把初值寫進映像。所以你可以先猜：<code>K_SEM_DEFINE</code> 應該就是<b>宣告一個帶初值的全域 <code>struct k_sem</code></b>。' })
  .p('先看 <code>struct k_sem</code> 有哪些欄位：')
  .code({
    file: K, fn: 'struct k_sem {',
    focus: {
      wq: { has: '_wait_q_t wait_q;', refs: ['s-wq'] },
      cnt: { has: 'unsigned int count;', refs: ['s-cnt'] },
      lim: { has: 'unsigned int limit;', refs: ['s-lim'] },
    },
  })
  .p(`三個欄位正好對應問題裡的三樣東西。<code>Z_DECL_POLL_EVENT</code> 和 <code>obj_core</code> 只有開了 <code>CONFIG_POLL</code>、<code>CONFIG_OBJ_CORE_SEM</code> 才存在，<code>B7</code> 都沒開，所以 <code>B7</code> 的 <code>struct k_sem</code> 只有 16 B。接著看 <code>K_SEM_DEFINE</code> 本身：`)
  .code({
    file: K, fn: '#define K_SEM_DEFINE(name, initial_count, count_limit)', end: '((count_limit) <= K_SEM_MAX_LIMIT));',
    focus: {
      decl: { has: 'STRUCT_SECTION_ITERABLE(k_sem, name) =', refs: ['sem'] },
      init: { has: 'Z_SEM_INITIALIZER(name, initial_count, count_limit);', refs: ['s-wq', 's-cnt', 's-lim'] },
      chk: { has: 'BUILD_ASSERT(((count_limit) != 0) &&' },
    },
  })
  .p(`第一行宣告一個名叫 <code>name</code> 的變數（<code>STRUCT_SECTION_ITERABLE</code> 是什麼，第 3 節再說，先把它當成 <code>struct k_sem name</code>）。等號右邊的 <code>Z_SEM_INITIALIZER</code> 就是初值：`)
  .code({
    file: K, fn: '#define Z_SEM_INITIALIZER(obj, initial_count, count_limit)', end: '	}',
    focus: {
      wq: { has: '.wait_q = Z_WAIT_Q_INIT(&(obj).wait_q),', refs: ['s-wq'] },
      cnt: { has: '.count = (initial_count),', refs: ['s-cnt'] },
      lim: { has: '.limit = (count_limit),', refs: ['s-lim'] },
    },
  })
  .p(`${r('s-cnt', '<code>count</code>')} 和 ${r('s-lim', '<code>limit</code>')} 直接填巨集參數。比較有意思的是 ${r('s-wq', '<code>wait_q</code>')}：<code>B7</code> 的等待佇列是一個雙向串列，<code>Z_WAIT_Q_INIT</code> 把串列的 head 和 tail 都填成<b>串列自己的位址</b>。` +
     '在 Zephyr 的 <code>sys_dlist</code> 裡，head 和 tail 都指向自己，就代表「空串列」。這個位址編譯器還不知道，所以它先在 .o 裡留 0，並記一筆「這裡要填 <code>thread_a_sem</code> 的位址」（這叫<b>重定位</b>，relocation）；連結器排好位置後，才把 <code>0x20000040</code> 填進去。它在燒錄前就固定了，所以能當初值。在 32 位元 ARM 上，一個指標或 <code>unsigned int</code> 各佔 4 B（稱為一個 <b>word</b>），所以整個結構剛好是 4 個 word（16 B）。',
     { cite: [KS, '#define Z_WAIT_Q_INIT(wait_q) { SYS_DLIST_STATIC_INIT(&(wait_q)->waitq) }'] })
  .fig({
    type: 'struct', id: 'sem', name: 'thread_a_sem 連結後的初值（K_SEM_DEFINE(thread_a_sem, 1, 1)）',
    fields: [
      { id: 's-wq', name: 'wait_q.waitq.head', type: 'sys_dnode_t *', val: '0x20000040', note: 'offset 0 · 指向自己＝空串列', cls: 'meta' },
      { id: 's-wq2', name: 'wait_q.waitq.tail', type: 'sys_dnode_t *', val: '0x20000040', note: 'offset 4', cls: 'meta' },
      { id: 's-cnt', name: 'count', type: 'unsigned int', val: '1', note: 'offset 8 · 一開始就可以拿', cls: 'hot' },
      { id: 's-lim', name: 'limit', type: 'unsigned int', val: '1', note: 'offset 12', cls: 'hot' },
    ],
    caption: 'wait_q 在最前面，所以「指向自己」的值就等於 thread_a_sem 本身的位址 0x20000040。count 和 limit 由編譯器填，head 和 tail 由連結器填。',
  })
  .aside('等待佇列也可以是紅黑樹：開了 <code>CONFIG_WAITQ_SCALABLE</code> 時，<code>Z_WAIT_Q_INIT</code> 改成填一個比較函式 <code>z_priq_rb_lessthan</code>。<code>B7</code> 沒有開，用的是 <code>sys_dlist_t</code>。' +
     '<br><code>SYS_DLIST_STATIC_INIT(ptr)</code> 展開成 <code>{ {(ptr)}, {(ptr)} }</code>：第一個大括號是 head／next，第二個是 tail／prev，兩者都填 <code>ptr</code>。' +
     '<br>想看「先留 0、連結時再填」：<code>arm-zephyr-eabi-objdump -s -r -j ._k_sem.static.thread_a_sem_ build-sync/app/libapp.a</code>。四個 word 是 <code>0 0 1 1</code>，前兩個 word 各有一筆 <code>R_ARM_ABS32 thread_a_sem</code>。',
     { kind: 'deep' })
  .conclude('K_SEM_DEFINE 宣告一個帶初值的全域 struct k_sem；thread_a_sem 的四個 word 在燒進 flash 的映像裡就已經是 {0x20000040, 0x20000040, 1, 1}。',
    { proof: 'GDB 停在 <code>z_arm_reset</code>（第一條指令，任何程式都還沒跑），用 <code>x/4wx 0x2e44</code>（印出 4 個 4-byte 十六進位 word）→ <code>0x20000040 0x20000040 0x00000001 0x00000001</code>（flash 裡的初值；為什麼在 <code>0x2e44</code>，下一回講）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓不合理的初值在編譯時就被擋下', {
    goal: '寫錯初值（例如 count 大於 limit）的 K_SEM_DEFINE 編譯不過。',
    problem: '<code>k_sem_init()</code> 在執行期會檢查參數，不合理就回傳 <code>-EINVAL</code>。但 <code>K_SEM_DEFINE</code> 沒有執行期的呼叫，初值直接寫進映像，<b>沒有任何程式會去檢查它</b>。' +
      '如果有人寫 <code>K_SEM_DEFINE(s, 2, 1)</code>，就會造出一個 count 比上限還大的 semaphore。既然參數在編譯期就知道，檢查也應該在編譯期做。' })
  .p('回到 <code>K_SEM_DEFINE</code> 的後半段，宣告完變數之後，緊接著一個 <code>BUILD_ASSERT</code>：')
  .code({
    file: K, fn: '#define K_SEM_DEFINE(name, initial_count, count_limit)', end: '((count_limit) <= K_SEM_MAX_LIMIT));',
    from: 'BUILD_ASSERT(((count_limit) != 0) &&',
    focus: {
      a: { has: 'BUILD_ASSERT(((count_limit) != 0) &&', refs: ['b-0'] },
      b: { has: '(((initial_count) < (count_limit)) || ((initial_count) == (count_limit))) &&', refs: ['b-1'] },
      c: { has: '((count_limit) <= K_SEM_MAX_LIMIT));', refs: ['b-2'] },
    },
  })
  .p(`<code>BUILD_ASSERT(條件)</code> 是編譯期的 assert：條件為假，<b>編譯就失敗</b>；條件為真，它不產生任何程式碼，也不佔任何記憶體。這裡一口氣檢查三件事：${r('b-0', '上限不能為 0')}、${r('b-1', '初值不能超過上限')}、${r('b-2', '上限不能超過型別極限')}。<code>B7</code> 用的 GCC 支援 C11，所以它展開成 C11 的 <code>_Static_assert</code>：`)
  .code({
    file: GCC, fn: '#define BUILD_ASSERT(EXPR, MSG...) _Static_assert((EXPR), "" MSG)', near: 87,
    end: '#define BUILD_ASSERT(EXPR, MSG...) _Static_assert((EXPR), "" MSG)',
    focus: { sa: { has: '#define BUILD_ASSERT(EXPR, MSG...) _Static_assert((EXPR), "" MSG)', near: 87 } },
  })
  .fig({
    type: 'table', id: 'chk',
    cols: ['條件', '擋下什麼', 'thread_a_sem (1, 1)'],
    rows: [
      { id: 'b-0', cells: ['<code>count_limit != 0</code>', '上限為 0：永遠拿不到', '1 ≠ 0 ✓'] },
      { id: 'b-1', cells: ['<code>initial_count &lt;= count_limit</code>', '初值比上限大', '1 ≤ 1 ✓'] },
      { id: 'b-2', cells: ['<code>count_limit &lt;= K_SEM_MAX_LIMIT</code>', '上限超過 <code>UINT_MAX</code>', '1 ≤ 0xffffffff ✓'] },
    ],
    caption: '三個條件都是編譯期常數運算。初值寫在巨集參數裡，編譯器就能算出結果。',
  })
  .aside('第二個條件寫成 <code>a &lt; b || a == b</code> 而不是 <code>a &lt;= b</code>，原始碼沒有說明原因，本教材不推測。' +
     '<br>這個檢查要靠編譯器支援。GCC 比 4.6 舊、又沒有 C11 時，<code>gcc.h</code> 把 <code>BUILD_ASSERT</code> 定義成空的：什麼都不檢查，錯的初值也編得過。',
     { kind: 'deep' })
  .conclude('K_SEM_DEFINE 用 BUILD_ASSERT 在編譯期檢查三個條件；寫成 K_SEM_DEFINE(bad_sem, 2, 1) 會直接編譯失敗。',
    { proof: '用 <code>main.c</code> 的同一組編譯參數編一個只有 <code>K_SEM_DEFINE(bad_sem, 2, 1);</code> 的檔案：<code>error: static assertion failed: ""</code>，<code>note: in expansion of macro \'K_SEM_DEFINE\'</code>',
      cite: [GCC, '#undef BUILD_ASSERT /* clear out common version */'] })

  // ── 3 ────────────────────────────────────────────────
  .section('給每個 semaphore 貼上同一類的標籤', {
    goal: 'thread_a_sem 在 main.c.obj 裡不是和一般變數放在一起，而是放在一個名字標明「我是 k_sem」的專屬區段。',
    problem: '有初值的一般全域變數，編譯器會放進 <code>.data.變數名</code> 區段（<code>B7</code> 用 <code>-fdata-sections</code> 編譯，每個變數一個區段）。名字裡沒有型別，連結後又和其他變數混在一起。核心如果之後想<b>找出所有的 semaphore</b>（例如核心物件追蹤框架要登記每一個 semaphore，下一回會看到），就沒辦法從一堆變數裡挑出來。' +
      '解法是讓編譯器把每個 semaphore 放進一個名字固定的區段，名字裡帶著型別。這樣，連結器之後就能按名字把它們收集在一起（下一回）。' })
  .p('先說一個名詞。<b>區段（section）</b>是 .o 檔裡的一塊有名字的資料，例如 <code>.text</code> 放程式碼、<code>.data</code> 放有初值的變數。GCC 的 <code>__attribute__((section("名字")))</code> 可以指定一個變數要放進哪個區段。它不是一條 CPU 指令，只是告訴編譯器「把這個變數寫進叫這個名字的區段」。')
  .p('<code>K_SEM_DEFINE</code> 用的 <code>STRUCT_SECTION_ITERABLE(k_sem, name)</code> 經過兩層轉手，最後到這裡：')
  .code({
    file: IT, fn: '#define TYPE_SECTION_ITERABLE(type, varname, secname, section_postfix)', end: '__in_section(_##secname, static, _CONCAT(section_postfix, _)) __used __noasan',
    focus: {
      al: { has: 'Z_DECL_ALIGN(type) varname', refs: ['n-var'] },
      sec: { has: '__in_section(_##secname, static, _CONCAT(section_postfix, _)) __used __noasan', refs: ['n-1'] },
    },
  })
  .code({
    file: GCC, fn: '#define ___in_section(a, b, c)', end: '"." Z_STRINGIFY(c))))',
    focus: { s: { has: '__attribute__((section("." Z_STRINGIFY(a)', refs: ['n-1'] } },
  })
  .p(`<code>STRUCT_SECTION_ITERABLE(k_sem, thread_a_sem)</code> 傳下來時，<code>secname</code> 和 <code>section_postfix</code> 分別是 <code>k_sem</code> 和 <code>thread_a_sem</code>。<code>___in_section</code> 把三段用點接起來，得到區段名 ` +
     `${r('n-1', '<code>._k_sem.static.thread_a_sem_</code>')}：第一段是型別名前面加一個底線（巨集裡的 <code>_##secname</code>），第二段固定是 <code>static</code>，第三段是變數名加一個底線。`)
  .p(`<code>__used</code> 叫編譯器就算沒人引用這個變數也要保留它。${r('n-var', '<code>Z_DECL_ALIGN(type)</code>')} 讓變數按 <code>struct k_sem</code> 自己的對齊方式對齊，不多也不少，這點下一回排陣列時很重要。`)
  .fig({
    type: 'chain', id: 'exp',
    items: [
      { id: 'n-a', fn: 'K_SEM_DEFINE(thread_a_sem, 1, 1)', file: 'main.c', depth: 0 },
      { id: 'n-b', fn: 'STRUCT_SECTION_ITERABLE(k_sem, thread_a_sem)', file: 'kernel.h', depth: 1 },
      { id: 'n-c', fn: 'STRUCT_SECTION_ITERABLE_ALTERNATE(k_sem, k_sem, thread_a_sem)', file: 'iterable_sections.h', depth: 2 },
      { id: 'n-var', fn: 'TYPE_SECTION_ITERABLE(struct k_sem, thread_a_sem, k_sem, thread_a_sem)', file: 'iterable_sections.h', depth: 3 },
      { id: 'n-1', fn: '__attribute__((section("._k_sem.static.thread_a_sem_")))', file: 'gcc.h', depth: 4, cls: 'hot', note: '最後交給編譯器的是這個' },
    ],
    caption: '從上到下一層包一層展開：寫程式的人只寫最上面那一行，最後編譯器真正看到的是最下面那一行的 section 屬性。',
  })
  .aside('想看完整展開，可以拿 <code>compile_commands.json</code> 裡 <code>main.c</code> 的編譯指令，把 <code>-c</code> 換成 <code>-E -P</code>。<code>B7</code> 的結果（節錄）：' +
     '<br><code>__attribute__((__aligned__(__alignof(struct k_sem)))) struct k_sem thread_a_sem __attribute__((section("." "_k_sem" "." "static" "." "thread_a_sem_"))) __attribute__((__used__)) = { .wait_q = { { {(&amp;(&amp;(thread_a_sem).wait_q)-&gt;waitq)}, {(&amp;(&amp;(thread_a_sem).wait_q)-&gt;waitq)} } }, .count = (1), .limit = (1), }; _Static_assert(…);</code>' +
     '<br>中間那層 <code>STRUCT_SECTION_ITERABLE_ALTERNATE</code> 存在，是為了讓「型別」和「區段名」可以不同：例如把另一種大小相同的結構也放進 <code>k_sem</code> 的區段。<code>K_SEM_DEFINE</code> 兩者都填 <code>k_sem</code>。',
     { kind: 'deep' })
  .conclude('K_SEM_DEFINE 最後把 thread_a_sem 放進 main.c.obj 裡一個專屬的 16 B 區段 ._k_sem.static.thread_a_sem_，thread_b_sem 也各有一個。',
    { proof: '<code>arm-zephyr-eabi-objdump -h app/libapp.a</code>：<code>._k_sem.static.thread_b_sem_</code> 大小 <code>0x10</code>（第 18 個區段）、<code>._k_sem.static.thread_a_sem_</code> 大小 <code>0x10</code>（第 19 個），對齊 <code>2**2</code>' })

  .verify('<p>對照本回的 done：</p><ol>' +
    '<li><b>帶初值的全域變數</b>：<code>gcc -E</code> 展開 <code>main.c</code>，<code>K_SEM_DEFINE(thread_a_sem, 1, 1)</code> 變成 <code>struct k_sem thread_a_sem __attribute__((section(…))) = { .wait_q = …, .count = (1), .limit = (1) };</code>。</li>' +
    '<li><b>專屬區段</b>：<code>objdump -h</code> 在 <code>main.c.obj</code> 裡看到 <code>._k_sem.static.thread_a_sem_</code>（<code>0x10</code> B）。</li>' +
    '<li><b>初值已在 flash</b>：GDB 停在 <code>z_arm_reset</code>，<code>x/4wx 0x2e44</code> → <code>0x20000040 0x20000040 0x1 0x1</code>；同一時間 RAM 的 <code>0x20000040</code> 還沒有初值（QEMU 上讀到 <code>0 0 0 0</code>）。</li>' +
    '<li><b>錯的初值編不過</b>：<code>K_SEM_DEFINE(bad_sem, 2, 1)</code> → <code>static assertion failed</code>。</li></ol>')
  .next('現在每個 semaphore 都在自己的 .o 檔裡，有一個寫著 <code>._k_sem.static.&lt;名字&gt;_</code> 的區段，初值也寫好了。可是第 3 點留下一個問題：初值在 flash 的 <code>0x2e44</code>，變數卻在 RAM 的 <code>0x20000040</code>，而且 <code>main.c.obj</code> 裡 thread_b_sem 排在 thread_a_sem 前面，連結後順序卻反過來。下一回，我們看連結器怎麼把這些區段收集起來，排成一個陣列。')
  .emit();
