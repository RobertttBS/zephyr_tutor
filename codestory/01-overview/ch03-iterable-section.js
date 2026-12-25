// 第 3 回：讓連結器把同類物件排成一個陣列
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const LIT = 'zephyr/include/zephyr/linker/iterable_sections.h';
const LCMD = 'build-sync/zephyr/linker.cmd';
const RAMLD = 'zephyr/include/zephyr/linker/common-ram.ld';
const TOOL = 'zephyr/include/zephyr/linker/linker-tool-gcc.h';
const IT = 'zephyr/include/zephyr/sys/iterable_sections.h';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>K_SEM_DEFINE(thread_a_sem, 1, 1)</code> 展開成一個帶初值的全域 <code>struct k_sem</code>，放在 <code>main.c.obj</code> 裡一個叫 <code>._k_sem.static.thread_a_sem_</code> 的 16 B 區段。' +
    '初值 <code>{0x20000040, 0x20000040, 1, 1}</code> 在燒進 flash 時就寫好了，位置是 <code>0x2e44</code>。但變數本身在 RAM 的 <code>0x20000040</code>，而且 .o 檔裡 thread_b_sem 排在前面，連結後卻排在後面。')

  // ── 1 ────────────────────────────────────────────────
  .section('把所有 semaphore 收集成相鄰的一排', {
    goal: '所有 ._k_sem.static.* 區段被連結器放在一起，按名字排好，頭尾各有一個符號。',
    problem: '上一回每個 semaphore 都有自己的區段，可是它們散在不同的 .o 檔裡。如果核心想找出「全部的 semaphore」，最省事的方式是讓它們<b>在記憶體裡緊挨著排成一個陣列</b>，再告訴程式陣列從哪裡開始、到哪裡結束。' +
      '把哪些區段放到哪裡，是連結器的工作，由 linker script 決定。所以你可以先猜：linker script 裡應該有一條規則，抓出所有名字是 <code>._k_sem.static.</code> 開頭的區段，並在前後各放一個符號。' })
  .p('先說 linker script 的幾個語法，它們都不是 C，也不會被 CPU 執行，只是給連結器看的指示：')
  .p('<code>.</code>（一個點）是<b>目前位置</b>，代表連結器下一個要放東西的位址。<code>sym = .;</code> 是定義一個符號，值就是目前位置。<code>*(pattern)</code> 是「把所有輸入檔裡名字符合 pattern 的區段都放在這裡」，<code>*</code> 代表任何輸入檔。<code>SORT_BY_NAME(…)</code> 是放之前先按區段名排序。')
  .p('Zephyr 用一個 C 前處理器巨集產生這條規則（linker script 也會先經過 C 前處理器）：')
  .code({
    file: LIT, fn: '#define Z_LINK_ITERABLE_GC_ALLOWED(struct_type)', end: 'PLACE_SYMBOL_HERE(_CONCAT(_##struct_type, _list_end));',
    focus: {
      st: { has: 'PLACE_SYMBOL_HERE(_CONCAT(_##struct_type, _list_start)); \\', refs: ['l-start'] },
      all: { has: '*(SORT_BY_NAME(._##struct_type.static.*)); \\', refs: ['l-a', 'l-b'] },
      en: { has: 'PLACE_SYMBOL_HERE(_CONCAT(_##struct_type, _list_end));', refs: ['l-end'] },
    },
  })
  .p(`三行剛好是三件事：${r('l-start', '在目前位置放符號 <code>_k_sem_list_start</code>')}，${r('l-a', '把所有 <code>._k_sem.static.*</code> 區段按名字排好放進來')}，${r('l-end', '在後面放符號 <code>_k_sem_list_end</code>')}。<code>PLACE_SYMBOL_HERE(sym)</code> 在 <code>B7</code> 就是 <code>sym = .</code>。` +
     '<code>B7</code> 建置時產生的 <code>linker.cmd</code> 裡，這條規則展開後是一行：',
     { cite: ['zephyr/include/zephyr/linker/linker-defs.h', '#define PLACE_SYMBOL_HERE(symbol) symbol = .'] })
  .code({
    file: LCMD, fn: 'k_sem_area : ALIGN_WITH_INPUT', end: 'k_sem_area : ALIGN_WITH_INPUT',
    title: 'build-sync/zephyr/linker.cmd（建置時產生）',
    focus: { line: { has: 'k_sem_area : ALIGN_WITH_INPUT', refs: ['l-start', 'l-a', 'l-b', 'l-end'] } },
    note: '這一行很長，結尾是 <code>_k_sem_list_end = .;; } &gt; RAM AT &gt; FLASH</code>，第 2 節會用到。',
  })
  .p(`<code>k_sem_area</code> 是這塊輸出區段的名字。排序依的是區段名：<code>thread_a_sem_</code> 比 <code>thread_b_sem_</code> 小，所以 ${r('l-a', 'thread_a_sem')} 排在前、${r('l-b', 'thread_b_sem')} 排在後，跟它們在 .o 檔裡的順序無關。` +
     '這很重要：<code>main.c</code> 裡 <code>thread_a_sem</code> 寫在前面，但 GCC 寫出 <code>main.c.obj</code> 時把 <code>thread_b_sem_</code> 排在前面。原始碼的先後靠不住，所以要靠 <code>SORT_BY_NAME</code> 定下順序。')
  .fig({
    type: 'memory', id: 'arr', title: 'k_sem_area（B7，RAM）',
    states: [
      { name: '.o 檔裡的順序', note: 'main.c.obj 的區段表：thread_b_sem_ 是第 18 個，thread_a_sem_ 是第 19 個。',
        regions: [
          { id: 'l-b', label: 'thread_b_sem_', sub: '第 18 個區段', w: 6, cls: 'meta' },
          { id: 'l-a', label: 'thread_a_sem_', sub: '第 19 個區段', w: 6, cls: 'hot' },
        ], ptrs: [] },
      { name: '連結之後', note: 'SORT_BY_NAME 之後：a 在 0x20000040、b 在 0x20000050，頭尾符號夾住整排。',
        regions: [
          { id: 'l-a', label: 'thread_a_sem', sub: '0x20000040 · 16 B', w: 6, cls: 'hot' },
          { id: 'l-b', label: 'thread_b_sem', sub: '0x20000050 · 16 B', w: 6, cls: 'meta' },
        ],
        ptrs: [
          { id: 'l-start', label: '_k_sem_list_start 0x20000040', at: 'l-a' },
          { id: 'l-end', label: '_k_sem_list_end 0x20000060', at: 'l-b:end', side: 'top' },
        ] },
    ],
    caption: '切換兩個狀態，看連結器怎麼重排。陣列裡沒有任何額外欄位，就是兩個 struct k_sem 頭尾相接。',
  })
  .aside('產生的 <code>.map</code> 裡看到的是 <code>*(SORT_BY_NAME(SORT_BY_ALIGNMENT(._k_sem.static.*)))</code>，比 <code>linker.cmd</code> 多一層 <code>SORT_BY_ALIGNMENT</code>。<code>.map</code> 是連結器實際處理後的紀錄；多出的這層來自 <code>build.ninja</code> 裡的連結參數 <code>-Wl,--sort-section=alignment</code>，原始碼的巨集裡沒有。這裡兩個區段對齊都是 4，不影響結果。' +
     '<br><code>B7</code> 的 <code>CONFIG_LINKER_ITERABLE_SUBALIGN</code> 是 4。不過 <code>ITERABLE_SECTION_RAM_GC_ALLOWED</code> 收下 <code>subalign</code> 參數後並沒有用到它。',
     { kind: 'deep' })
  .conclude('連結器把兩個 ._k_sem.static.* 按名字排成一排：thread_a_sem 在 0x20000040、thread_b_sem 在 0x20000050，_k_sem_list_start 和 _k_sem_list_end 夾在兩頭。',
    { proof: '<code>build-sync/zephyr/zephyr.map</code>：<code>k_sem_area 0x20000040 0x20</code>，<code>_k_sem_list_start = 0x20000040</code>，<code>thread_a_sem 0x20000040</code>，<code>thread_b_sem 0x20000050</code>；<code>nm</code>：<code>20000060 D _k_sem_list_end</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓 semaphore 可以被改寫，初值又不會在斷電後消失', {
    goal: 'k_sem_area 在執行時位於 RAM，初值存在 flash，開機時從 flash 複製到 RAM。',
    problem: 'semaphore 的 <code>count</code> 每次 take、give 都會變，所以它必須在 RAM 裡。可是 RAM 斷電內容就消失，初值只能存在 flash。' +
      '一個變數因此需要<b>兩個位址</b>：一個是執行時的位址（在 RAM），一個是初值的存放位址（在 flash）。而且開機時，要有人在任何程式用到它之前，把初值從 flash 搬到 RAM。' })
  .p('<code>k_sem</code> 這一區是用 <code>ITERABLE_SECTION_RAM_GC_ALLOWED</code> 產生的：')
  .code({
    file: RAMLD, fn: 'ITERABLE_SECTION_RAM_GC_ALLOWED(k_sem, Z_LINK_ITERABLE_SUBALIGN)', end: 'ITERABLE_SECTION_RAM_GC_ALLOWED(k_sem, Z_LINK_ITERABLE_SUBALIGN)',
    title: 'zephyr/include/zephyr/linker/common-ram.ld',
    focus: { k: { has: 'ITERABLE_SECTION_RAM_GC_ALLOWED(k_sem, Z_LINK_ITERABLE_SUBALIGN)' } },
  })
  .code({
    file: LIT, fn: '#define ITERABLE_SECTION_RAM_GC_ALLOWED(struct_type, subalign)', end: '} GROUP_DATA_LINK_IN(RAMABLE_REGION, ROMABLE_REGION)',
    near: 149,
    focus: { grp: { has: '} GROUP_DATA_LINK_IN(RAMABLE_REGION, ROMABLE_REGION)', near: 152, refs: ['v-ram', 'v-rom'] } },
  })
  .p(`重點在最後的 <code>GROUP_DATA_LINK_IN(RAMABLE_REGION, ROMABLE_REGION)</code>。<code>B7</code> 是從 flash 直接執行程式（<code>CONFIG_XIP=y</code>），所以它展開成 <code>&gt; RAM AT &gt; FLASH</code>：` +
     `<code>&gt; RAM</code> 是 ${r('v-ram', '執行時的位址（VMA，Virtual Memory Address）')} 放在 RAM，<code>AT &gt; FLASH</code> 是 ${r('v-rom', '載入初值的存放位址（LMA，Load Memory Address）')} 放在 flash。上面 <code>linker.cmd</code> 那一行結尾的 <code>&gt; RAM AT &gt; FLASH</code> 就是它。`,
     { cite: [TOOL, '#define GROUP_DATA_LINK_IN(vregion, lregion) > vregion AT > lregion', 143] })
  .aside('可以把 flash 裡的 <b>LMA</b> 想成「出廠唯讀備份格」，把 RAM 裡的 <b>VMA</b> 想成「開機後真正讀寫的工作桌」。程式裡寫 <code>&amp;thread_a_sem</code> 拿到的永遠是工作桌位址 VMA（<code>0x20000040</code>）；備份格位址 LMA（<code>0x2e44</code>）只有燒錄器和開機搬運程式會看。',
     { kind: 'analogy', title: '雙位址直覺：出廠備份格 vs 開機工作桌',
       limit: '不像一般備份可以隨時還原：開機複製完不會自動同步回 flash，斷電重開機才會再從 flash 搬一次初值；而且沒有 MMU 時，「Virtual」只是 ELF 沿用的欄位名稱，實際就是實體 RAM 位址。' })
  .p('搬家的工作在開機時做（Ch3 第 2 回會細講）：<code>z_prep_c</code> 呼叫 <code>arch_data_copy()</code>，把整段 data 區從 <code>__data_region_load_start</code>（flash）複製到 <code>__data_region_start</code>（RAM）。<code>k_sem_area</code> 就在這段 data 區裡，所以它跟著被複製，不需要任何 semaphore 專用的程式。' +
     '複製之前，RAM 裡的值不能用：QEMU 上剛好是 0，真實晶片上電時內容不確定。沒有初值的全域變數（<code>.bss</code>）也一樣，由 <code>z_prep_c</code> 呼叫 <code>arch_bss_zero()</code> 清成 0。',
     { cite: [['zephyr/arch/common/xip.c', 'arch_early_memcpy(&__data_region_start, &__data_region_load_start,'], ['zephyr/arch/arm/core/cortex_m/prep_c.c', 'arch_bss_zero();']] })
  .fig({
    type: 'memory', id: 'lma', title: 'thread_a_sem 的兩個位址',
    states: [
      { name: '復位時', note: 'flash 裡已經有初值；RAM 還沒有（QEMU 上讀到 0，真實晶片不保證）。',
        regions: [
          { id: 'v-rom', label: 'flash 0x2e44', sub: '40 00 00 20 · 40 00 00 20 · 1 · 1', w: 10, cls: 'info' },
          { id: 'v-gap', label: '⋯', w: 2, cls: 'dim' },
          { id: 'v-ram', label: 'RAM 0x20000040', sub: '0 · 0 · 0 · 0', w: 10, cls: 'free' },
        ], ptrs: [] },
      { name: 'arch_data_copy 之後', note: 'RAM 的內容和 flash 一模一樣；之後 take/give 只改 RAM 這份。',
        regions: [
          { id: 'v-rom', label: 'flash 0x2e44', sub: '40 00 00 20 · 40 00 00 20 · 1 · 1', w: 10, cls: 'info' },
          { id: 'v-gap', label: '⋯', w: 2, cls: 'dim' },
          { id: 'v-ram', label: 'RAM 0x20000040', sub: '0x20000040 · 0x20000040 · 1 · 1', w: 10, cls: 'hot' },
        ], ptrs: [] },
    ],
    caption: 'flash 那份只在開機時被讀一次；之後程式用的都是 RAM 那份，flash 那份不再被讀。',
  })
  .p('把上一回和這一節接起來，<code>thread_a_sem</code> 的 4 個 word 是分三次填好的：')
  .fig({
    type: 'table', id: 'when',
    cols: ['時刻', '誰做的', 'head / tail', 'count / limit', '內容在哪裡'],
    rows: [
      { id: 'wh-cc', cells: ['編譯完 <code>main.c.obj</code>', '編譯器', '0 / 0，附兩筆「待填位址」', '1 / 1', '.o 的區段'] },
      { id: 'wh-ld', cells: ['連結完 <code>zephyr.elf</code>', '連結器', '<code>0x20000040</code> / <code>0x20000040</code>', '1 / 1', 'flash <code>0x2e44</code>'], cls: 'info' },
      { id: 'wh-rst', cells: ['復位', '—', '還沒有初值', '還沒有初值', 'RAM <code>0x20000040</code>'], cls: 'dim' },
      { id: 'wh-cp', cells: ['<code>arch_data_copy</code> 之後', '開機程式', '<code>0x20000040</code> / <code>0x20000040</code>', '1 / 1', 'RAM <code>0x20000040</code>'], cls: 'hot' },
    ],
    caption: '編譯器填得出 1 / 1，填不出位址；連結器補上位址，但只寫進 flash 那一份；開機程式才把整份搬到 RAM。',
  })
  .aside('data 區的 LMA 從 <code>0x2e04</code> 開始，對應 VMA <code>0x20000000</code>。<code>k_sem_area</code> 在 VMA <code>0x20000040</code>，偏移 0x40，所以 LMA 是 <code>0x2e04 + 0x40 = 0x2e44</code>。' +
     '<br>「flash 那份不再被讀」用 GDB 量過：對 <code>0x2e44</code> 起的 32 B 設 <code>rwatch</code>，第一次觸發在 <code>arch_data_copy</code> 呼叫的 <code>memcpy</code>。從 <code>z_cstart</code> 到第 20 次 <code>k_sem_take</code>，沒有再觸發（<code>verify/ch01-flash.gdb</code>）。',
     { kind: 'deep' })
  .conclude('k_sem_area 的 VMA 在 RAM 0x20000040、LMA 在 flash 0x2e44；開機時 arch_data_copy 把它連同整段 data 區一起從 flash 複製到 RAM。',
    { proof: '<code>.map</code>：<code>k_sem_area 0x20000040 0x20 load address 0x00002e44</code>。GDB：<code>z_arm_reset</code> 時 <code>x/4wx 0x20000040</code> → <code>0 0 0 0</code>（QEMU）；停在 <code>main</code> 時 → <code>0x20000040 0x20000040 0x1 0x1</code>，和 <code>x/4wx 0x2e44</code> 相同' })

  // ── 3 ────────────────────────────────────────────────
  .section('用頭尾兩個符號走訪整排物件', {
    goal: 'C 程式只靠 _list_start 和 _list_end 兩個符號，就能一個一個走過陣列裡的每一個物件。',
    problem: '連結器排好了陣列，也放了頭尾兩個符號。但 C 程式不知道陣列裡有幾個元素，因為元素是由散在各處的 <code>K_SEM_DEFINE</code> 決定的，寫核心的人寫不出這個數字。' +
      '不過既然每個元素大小相同、頭尾相接，<b>從頭指標一路加 1 直到尾指標</b>就能走完。你可以先猜：會有一個 for 迴圈，指標從 start 走到 end。' })
  .code({
    file: IT, fn: '#define TYPE_SECTION_FOREACH(type, secname, iterator)', end: 'iterator++)',
    focus: {
      ext: { has: 'TYPE_SECTION_START_EXTERN(type, secname);', refs: ['w-start'] },
      loop: { has: 'for (type * iterator = TYPE_SECTION_START(secname); ({', refs: ['w-start'] },
      cmp: { has: 'iterator < TYPE_SECTION_END(secname);', refs: ['w-end'] },
      inc: { has: 'iterator++)', refs: ['w-a', 'w-b'] },
    },
  })
  .p(`前兩行用 <code>extern</code> 宣告頭尾兩個符號，型別是「這種結構的陣列」。連結器定義的符號沒有型別，C 這邊宣告成什麼，編譯器就怎麼用它。` +
     `接著是一個 for 迴圈：${r('w-start', '從 <code>_k_sem_list_start</code> 開始')}，${r('w-end', '小於 <code>_k_sem_list_end</code> 就繼續')}，每次 <code>iterator++</code> 前進一個 <code>sizeof(type)</code>。`)
  .p('中間那個 <code>({ … })</code> 是 GCC 的擴充語法（statement expression）：把幾行程式包成一個運算式，值是最後一行的結果。這裡先用 <code>__ASSERT</code> 檢查指標沒有超過尾端，再回傳「<code>iterator</code> 小於尾端嗎」。<code>B7</code> 沒開 <code>CONFIG_ASSERT</code>，那個檢查展開成 <code>((void)0)</code>。拿掉它，就是 <code>for (it = start; it &lt; end; it++)</code>。',
     { cite: ['zephyr/include/zephyr/sys/__assert.h', '#define __ASSERT(test, ...)   ((void)0)'] })
  .p('這要成立，有一個前提：<b>陣列裡的元素之間沒有空隙</b>。上一回的 <code>Z_DECL_ALIGN(type)</code> 讓每個變數按結構本身的對齊方式對齊，<code>struct k_sem</code> 是 16 B、對齊 4，所以頭尾相接剛好沒有空隙。')
  .fig({
    type: 'queue', id: 'walk',
    slots: [
      { id: 'w-a', label: 'thread_a_sem', idx: '[0]', cls: 'hot' },
      { id: 'w-b', label: 'thread_b_sem', idx: '[1]', cls: 'meta' },
      { id: 'w-x', label: '（end）', cls: 'dim' },
    ],
    ptrs: [
      { id: 'w-start', label: '_k_sem_list_start', at: 0 },
      { id: 'w-end', label: '_k_sem_list_end', at: 2 },
    ],
    caption: '走兩步就碰到 end。迴圈不需要知道元素個數，個數是 (end − start) / sizeof 算出來的。',
  })
  .p('<code>B7</code> 裡有沒有人真的走訪 <code>k_sem</code> 這一排？沒有：<code>zephyr/kernel/</code>、<code>zephyr/include/</code>、<code>zephyr/subsys/</code> 裡都找不到 <code>STRUCT_SECTION_FOREACH(k_sem, …)</code>。真正會走訪這一排的是<b>核心物件追蹤框架</b>：開了 <code>CONFIG_OBJ_CORE_SEM</code> 時，<code>sem.c</code> 用 <code>K_OBJ_TYPE_DEFINE</code> 記下這一排的頭尾，開機時 <code>obj_core_init_all</code> 逐筆登記每個靜態 semaphore。<code>B7</code> 的 <code>.config</code> 沒有開 <code>CONFIG_OBJ_CORE</code>，所以這一排只是排好，沒有人走。',
     { cite: ['zephyr/kernel/sem.c', 'K_OBJ_TYPE_DEFINE(obj_type_sem, k_sem, K_OBJ_TYPE_SEM_ID, NULL);'] })
  .p(
     '這也解釋了巨集名字裡的 <code>GC_ALLOWED</code>：semaphore 一定會被程式用位址直接引用（例如 <code>&amp;thread_a_sem</code>），<b>沒人引用的 semaphore 可以被連結器丟掉</b>，所以這裡的 <code>*(…)</code> 外面沒有 <code>KEEP</code>。')
  .p('下一回的執行緒清單就不一樣了：它只會被迴圈走訪，沒有任何程式直接引用其中一筆。那一排用的是 <code>Z_LINK_ITERABLE</code>，外面包著 <code>KEEP(…)</code>，叫連結器即使沒人引用也要保留。',
     { cite: [LIT, 'KEEP(*(SORT_BY_NAME(._##struct_type.static.*))); \\', 18] })
  .aside('「被丟掉」的實例：picolibc 在 <code>lib/libc/picolibc/locks.c</code> 用 <code>STRUCT_SECTION_ITERABLE_ALTERNATE(k_mutex, …)</code> 定義了 <code>__lock___libc_recursive_mutex</code>。<code>B7</code> 沒有任何程式引用它，所以 <code>.map</code> 把 <code>._k_mutex.static.__lock___libc_recursive_mutex_</code> 列在 <code>Discarded input sections</code> 裡，<code>k_mutex_area</code> 大小是 0。' +
     '<br>這要配合連結參數 <code>-Wl,--gc-sections</code>（<code>B7</code> 的 <code>build.ninja</code> 有）：連結器從入口點出發，丟掉沒有被引用到的區段。<code>KEEP</code> 就是對這個機制說「這一塊例外」。',
     { kind: 'deep' })
  .conclude('TYPE_SECTION_FOREACH 用 start、end 兩個符號和 iterator++ 走完整排，B7 的 k_sem 排有 2 個元素；沒人引用的元素可以被丟掉，只靠走訪找到的清單則用 KEEP 保留。',
    { proof: 'GDB 停在 <code>main</code>：<code>p ((char*)&amp;_k_sem_list_end - (char*)&amp;_k_sem_list_start)/sizeof(struct k_sem)</code> → <code>2</code>；<code>p sizeof(struct k_sem)</code> → <code>16</code>' })

  .verify('<p>對照本回的 done：</p><ol>' +
    '<li><b>按名字排序</b>：.o 檔裡 thread_b_sem_ 在前；<code>.map</code> 裡 thread_a_sem 在 <code>0x20000040</code>、thread_b_sem 在 <code>0x20000050</code>。</li>' +
    '<li><b>兩個 16 B</b>：<code>k_sem_area</code> 大小 <code>0x20</code>；GDB 算出元素個數 2。</li>' +
    '<li><b>flash 到 RAM</b>：<code>load address 0x00002e44</code>；復位時 RAM 還沒有初值（QEMU 上是 0），進 <code>main</code> 時 RAM 等於 flash 那份。</li>' +
    '<li><b>頭尾符號</b>：<code>nm</code> → <code>20000040 D _k_sem_list_start</code>、<code>20000060 D _k_sem_list_end</code>。</li></ol>')
  .next('semaphore 只是被動的資料：初值填好、位置排好，就能用了。執行緒不一樣，它要有堆疊、要被放進 ready queue，還要有人讓它開始跑。下一回，我們看 <code>K_THREAD_DEFINE</code> 怎麼用同一套 iterable section，讓 thread_b 在沒有任何人呼叫建立函式的情況下，開機後自己開始跑。')
  .emit();
