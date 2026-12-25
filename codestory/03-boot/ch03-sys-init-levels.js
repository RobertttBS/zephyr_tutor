// 第 3 回：init 項目怎麼不用手動註冊就排好執行順序？
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const IH = 'zephyr/include/zephyr/init.h';
const DH = 'zephyr/include/zephyr/device.h';
const LD = 'zephyr/include/zephyr/linker/linker-defs.h';
const LDR = 'zephyr/include/zephyr/linker/common-rom/common-rom-kernel-devices.ld';
const INIT = 'zephyr/kernel/init.c';
const SOC = 'zephyr/soc/ti/lm3s6965/soc_config.c';
const UART = 'zephyr/drivers/serial/uart_stellaris.c';

// B1 的 initlevel 區段：8 個 init_entry，每個 8 B（來自 build/zephyr/zephyr.map）
const slots = (hot) => [
  { id: 'q0', label: 'UART0 dev', idx: '0', cls: hot === 'dev' ? 'hot' : 'meta' },
  { id: 'q1', label: 'UART1 dev', idx: '1', cls: hot === 'dev' ? 'hot' : 'meta' },
  { id: 'q2', label: 'UART2 dev', idx: '2', cls: hot === 'dev' ? 'hot' : 'meta' },
  { id: 'q3', label: 'UART 時脈', idx: '3', cls: 'data' },
  { id: 'q4', label: 'console', idx: '4', cls: 'data' },
  { id: 'q5', label: 'SysTick', idx: '5', cls: 'data' },
  { id: 'q6', label: 'malloc', idx: '6', cls: 'dim' },
  { id: 'q7', label: 'banner', idx: '7', cls: 'dim' },
];
const levelPtrs = [
  { id: 'l-early', label: 'EARLY = PRE_KERNEL_1', at: 0 },
  { id: 'l-pk2', label: 'PRE_KERNEL_2', at: 5 },
  { id: 'l-post', label: 'POST_KERNEL', at: 6 },
  { id: 'l-app', label: 'APPLICATION', at: 7 },
];

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>z_prep_c</code> 準備好 VTOR、<code>.bss</code>、<code>.data</code> 和 NVIC 優先級，' +
          '進入 <code>z_cstart</code> 後先跑了空的 EARLY 等級，再由 <code>arch_kernel_init</code> 把 MSP 交給 <code>z_interrupt_stacks</code>。' +
          '接下來 <code>z_cstart</code> 要初始化驅動，但核心沒有任何註冊表。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓初始化函式能被核心找到', {
    goal: '知道一個初始化函式怎麼讓核心找到它。',
    problem: '不想在 main 裡手動呼叫每個 init，也不想維護一個中央陣列。' })
  .p('假設你寫了一個 <code>my_init()</code>，希望開機時被呼叫。在很多系統裡，你要把它加進某個陣列，或在 main 裡手動呼叫。' +
     'Zephyr 的做法是在檔案最後寫一行 <code>SYS_INIT(my_init, PRE_KERNEL_1, 50)</code>。我們看這行展開成什麼：')
  .code({
    file: IH, fn: '#define SYS_INIT_NAMED(name, init_fn_, level, prio)',
    end: 'Z_INIT_ENTRY_NAME(name) = {.init_fn = (init_fn_), .dev = NULL}',
    focus: {
      ty:   { has: 'static const Z_DECL_ALIGN(struct init_entry)', refs: ['e-struct'] },
      sec:  { has: 'Z_INIT_ENTRY_SECTION(level, prio, 0) __used __noasan', refs: ['e-sec'] },
      val:  { has: 'Z_INIT_ENTRY_NAME(name) = {.init_fn = (init_fn_), .dev = NULL}', refs: ['e-fn', 'e-dev'] },
    },
    title: 'init.h：SYS_INIT_NAMED（SYS_INIT 直接轉呼叫它）',
  })
  .p('一行一行看：')
  .p(`第一，它定義一個 ${r('e-struct', '<code>static const struct init_entry</code>')}。const 表示它會被放在 Flash，不佔 RAM。`)
  .p(`第二，${r('e-sec', '<code>Z_INIT_ENTRY_SECTION(level, prio, 0)</code>')} 給它一個 section 屬性。<code>__used</code> 告訴編譯器：沒人引用也不要丟掉。`)
  .p(`第三，內容只有兩個欄位：${r('e-fn', '<code>init_fn</code>')} 填你的函式，${r('e-dev', '<code>dev</code>')} 填 NULL。`)
  .code({
    file: IH, fn: '#define Z_INIT_ENTRY_SECTION(level, prio, sub_prio)',
    end: '".z_init_" #level "_P_" STRINGIFY(prio) "_SUB_" STRINGIFY(sub_prio)"_")))',
    focus: { name: { has: '".z_init_" #level "_P_" STRINGIFY(prio) "_SUB_" STRINGIFY(sub_prio)"_")))', refs: ['e-sec'] } },
  })
  .p('section 名字是把三個參數直接拼成字串。<code>SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, 50)</code> 會得到 ' +
     '<code>.z_init_PRE_KERNEL_1_P_50_SUB_0_</code>。<b>等級和優先級就寫在 section 名字裡。</b>' +
     '這裡的 50 是 init 優先級，只決定初始化的先後，和中斷優先級、執行緒優先級無關。')
  .p('這個例子的 <code>uart_stellaris_init</code> 在 <code>soc_config.c</code>，工作是打開 UART 的時脈（週邊要有時脈訊號才會運作）。' +
     '<b>UART</b>（序列埠）是晶片上一次送一個字元的週邊，<code>printk</code> 的字就從它出去；console（主控台）就是印字用的那一個 UART。',
     { cite: [SOC, 'SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, CONFIG_KERNEL_INIT_PRIORITY_DEVICE);'] })
  .fig({
    type: 'struct', id: 'ent', name: 'struct init_entry（init.h）',
    fields: [
      { id: 'e-fn',  name: 'init_fn', type: 'int (*)(void)', note: 'SYS_INIT 填函式；裝置填 NULL', cls: 'data' },
      { id: 'e-dev', name: 'dev', type: 'const struct device *', note: '裝置填 device；SYS_INIT 填 NULL', cls: 'meta' },
      { gap: 'section 屬性：' },
      { id: 'e-sec', name: '.z_init_<level>_P_<prio>_SUB_<sub>_', note: '名字決定排序', cls: 'hot' },
      { id: 'e-struct', name: 'sizeof', val: '8 B', note: '兩個 32 位元指標' },
    ],
    caption: '每個 init_entry 只有 8 個位元組。它沒有 next 指標，也沒有被加進任何串列。',
  })
  .aside('很多文章寫這個 section 叫 <code>.init_*</code>。<code>B1</code> 這個版本的名字是 <code>.z_init_&lt;level&gt;_P_&lt;prio&gt;_SUB_&lt;sub&gt;_</code>，以原始碼為準。',
     { kind: 'warn', title: '跟一般資料不同' })
  .conclude('SYS_INIT 只是定義一個 8 B 的 const init_entry，並把等級與優先級拼進它的 section 名字；沒有任何註冊動作。',
    { proof: '<code>p sizeof(struct init_entry)</code> → <code>8</code>；<code>zephyr.map</code> 裡每個 init 項目都是一個 <code>.z_init_*</code> section' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓驅動裝置也能被初始化', {
    goal: '確認驅動裝置用同一套機制登記。',
    problem: 'SYS_INIT 只涵蓋單純函式，裝置有自己的資料結構，要看它怎麼接上同一個機制。' })
  .p('先認識一個詞。<b>devicetree</b> 是描述硬體的文字檔，列出這塊板子有哪些週邊、位址是多少；每個週邊是一個<b>節點</b>。' +
     '建置時，工具會把它換成 C 巨集。細節在 Ch2，現在只要知道每個節點都有一個編號就夠了。')
  .p('<code>B1</code> 的 UART 驅動沒有寫 <code>SYS_INIT</code>，而是用 <code>DEVICE_DT_INST_DEFINE</code> 宣告裝置。這個巨集最後會展開到這裡：')
  .code({
    file: DH, fn: '#define Z_DEVICE_INIT_ENTRY_DEFINE(node_id, dev_id, level, prio)', title: 'Z_DEVICE_INIT_ENTRY_DEFINE（節錄）',
    end: '.dev = (const struct device *)&DEVICE_NAME_GET(dev_id),',
    focus: {
      sec: { has: 'level, prio, Z_DEVICE_INIT_SUB_PRIO(node_id))' },
      fn:  { has: '.init_fn = NULL,' },
      dev: { has: '.dev = (const struct device *)&DEVICE_NAME_GET(dev_id),' },
    },
  })
  .p(`跟 <code>SYS_INIT</code> 比，有兩個差別。第一，欄位反過來：<code>init_fn</code> 是 NULL，<code>dev</code> 指向裝置。` +
     `裝置自己的 init 函式存在 <code>struct device</code> 裡，不在 init_entry 裡。`)
  .p(`第二，sub_prio 不是固定填 0，而是 <code>Z_DEVICE_INIT_SUB_PRIO(node_id)</code>。它取的是 devicetree 節點的<b>相依序號</b>，補成 5 位數字串，例如 UART0 的 ${r('d-row', '<code>00018</code>')}。` +
     '這個序號是 devicetree 工具排好的：被依賴的節點序號比較小。',
     { cite: [[DH, '(DT_DEP_ORD_STR_SORTABLE(node_id)), (0))'], ['zephyr/include/zephyr/devicetree/ordinals.h', '#define DT_DEP_ORD_STR_SORTABLE(node_id) DT_CAT(node_id, _ORD_STR_SORTABLE)']] })
  .code({
    file: UART, fn: 'DEVICE_DT_INST_DEFINE(n, uart_stellaris_init, NULL, &uart_stellaris_dev_data_##n,',
    end: 'CONFIG_SERIAL_INIT_PRIORITY, (void *)&uart_stellaris_driver_api);',
    focus: { lvl: { has: '&uart_stellaris_dev_cfg_##n, PRE_KERNEL_1,', refs: ['d-row'] } },
    title: 'uart_stellaris.c：每一個 UART 各定義一個裝置',
  })
  .p('注意這裡的 <code>uart_stellaris_init</code> 是驅動檔案 <code>uart_stellaris.c</code> 裡的另一個 <code>static</code> 函式，工作是設定 UART。它只是和 <code>soc_config.c</code> 的那一個同名。',
     { cite: [UART, 'static int uart_stellaris_init(const struct device *dev)'] })
  .fig({
    type: 'table', id: 'b1', title: 'B1 的三個 UART 裝置變成哪三個 section',
    cols: ['devicetree 節點', '相依序號', 'section 名字'],
    rows: [
      { id: 'd-row', cells: ['<code>/soc/uart@4000c000</code>', '18', '<code>.z_init_PRE_KERNEL_1_P_50_SUB_00018_</code>'], cls: 'meta' },
      { cells: ['<code>/soc/uart@4000d000</code>', '19', '<code>.z_init_PRE_KERNEL_1_P_50_SUB_00019_</code>'], cls: 'meta' },
      { cells: ['<code>/soc/uart@4000e000</code>', '22', '<code>.z_init_PRE_KERNEL_1_P_50_SUB_00022_</code>'], cls: 'meta' },
    ],
    caption: '優先級 50 來自 CONFIG_SERIAL_INIT_PRIORITY=50。序號來自 build/zephyr/include/generated/zephyr/devicetree_generated.h 開頭的相依順序表。',
  })
  .aside('<code>B1</code> 開了 <code>UART_STELLARIS_PORT_0/1/2</code> 三個埠，所以有三個 UART 裝置。' +
     '查法：在 <code>build/zephyr/zephyr.map</code> 搜尋 <code>.z_init_</code>，每一行就是一個 init_entry。', { kind: 'note', title: '小提醒' })
  .conclude('裝置也產生 init_entry，但 init_fn 為 NULL、dev 指向裝置，sub_prio 用 devicetree 相依序號，讓被依賴的裝置排在前面。',
    { proof: '<code>zephyr.map</code> 有 <code>.z_init_PRE_KERNEL_1_P_50_SUB_00018_</code>、<code>_00019_</code>、<code>_00022_</code> 三個裝置項目；<code>x/16wx &amp;__init_start</code> 前三組都是 init_fn=0、dev≠0' })

  // ── 3 ────────────────────────────────────────────────
  .section('把所有項目排成一列', {
    goal: '讓所有 init_entry 在記憶體裡排成一個依等級與優先級排序的連續陣列。',
    problem: '每個 .c 檔各自產生 init_entry，散在不同的 .o 檔裡，需要有人收集並排序。' })
  .p('現在每個 .c 檔都產生了自己的 init_entry，各自在不同的 .o 檔裡。把它們收集起來排好的是 linker。看 linker script：')
  .code({
    file: LDR, fn: 'PLACE_SYMBOL_HERE(__init_start);',
    end: 'PLACE_SYMBOL_HERE(__init_end);',
    focus: {
      pk1: { has: 'CREATE_OBJ_LEVEL(init, PRE_KERNEL_1)', refs: ['l-early'] },
      pk2: { has: 'CREATE_OBJ_LEVEL(init, PRE_KERNEL_2)', refs: ['l-pk2'] },
      post: { has: 'CREATE_OBJ_LEVEL(init, POST_KERNEL)', refs: ['l-post'] },
      app: { has: 'CREATE_OBJ_LEVEL(init, APPLICATION)', refs: ['l-app'] },
    },
    title: 'common-rom-kernel-devices.ld：initlevel 輸出區段',
  })
  .code({
    file: LD, fn: '#define CREATE_OBJ_LEVEL(object, level)',
    end: 'KEEP(*(SORT(.z_##object##_##level##_P_???_*)));',
    focus: {
      sym: { has: 'PLACE_SYMBOL_HERE(__##object##_##level##_start);', refs: ['l-early', 'l-pk2', 'l-post', 'l-app'] },
      one: { has: 'KEEP(*(SORT(.z_##object##_##level##_P_?_*)));' },
      three: { has: 'KEEP(*(SORT(.z_##object##_##level##_P_???_*)));' },
    },
  })
  .p('一行一行看：')
  .p(`第一，每個等級開頭先放一個符號，例如 ${r('l-pk2', '<code>__init_PRE_KERNEL_2_start</code>')}。這個符號不佔空間，它的值就是「這個等級從哪裡開始」。`)
  .p('第二，接著三行 <code>KEEP(*(SORT(...)))</code> 把名字符合的 section 收進來。<code>SORT</code> 是按名字排序，<code>KEEP</code> 表示沒人引用也不丟。')
  .p('第三，為什麼要分 <code>P_?_</code>、<code>P_??_</code>、<code>P_???_</code> 三行？因為按名字排序是比字元，<code>"100"</code> 會排在 <code>"50"</code> 前面。' +
     '先收 1 位數的優先級，再收 2 位數，最後收 3 位數，<b>數字就照大小排了</b>。這也和 init.h 的規定一致：優先級必須寫成沒有前導零的十進位數字。',
     { cite: [IH, '* decimal integer literal without leading zeroes or sign (e.g. `32`), or an'] })
  .fig({
    type: 'queue', id: 'sec', title: 'B1 連結後的 initlevel 區段（在 Flash，每格 8 B）',
    slots: slots('dev'), ptrs: levelPtrs,
    caption: '8 個 init_entry 緊緊排成一個陣列（格子名稱是簡稱，完整名稱見本回驗收的表）。EARLY 是空的，所以 __init_EARLY_start 和 __init_PRE_KERNEL_1_start 是同一個位址。',
  })
  .p('結果就是上圖：所有等級的 init_entry 在 Flash 裡排成<b>一個連續的陣列</b>，等級之間用符號隔開。' +
     '<code>B1</code> 的 SMP 等級也是空的（SMP 就是多核：一顆晶片有好幾個 CPU 同時跑同一個核心，<code>B1</code> 只有一個），<code>__init_SMP_start</code> 和 <code>__init_end</code> 也是同一個位址。')
  .aside('用 nm 看符號：<code>arm-zephyr-eabi-nm -n build/zephyr/zephyr.elf | grep __init_</code> → ' +
     '<code>20ac __init_EARLY_start</code>、<code>20ac __init_PRE_KERNEL_1_start</code>、<code>20d4 __init_PRE_KERNEL_2_start</code>、' +
     '<code>20dc __init_POST_KERNEL_start</code>、<code>20e4 __init_APPLICATION_start</code>、<code>20ec __init_end</code>。' +
     '<br>GDB：<code>p (int)(&amp;__init_end - &amp;__init_start)</code> → 64（位元組），正好 8 個項目。', { kind: 'note', title: '實測' })
  .conclude('linker 用 SORT 按 section 名字把 init_entry 排成一個連續陣列，並在每個等級開頭放 __init_&lt;level&gt;_start 符號；順序在連結期就決定了。',
    { proof: '陣列 <code>0x20ac</code>–<code>0x20ec</code>，64 B，正好 8 個項目：<code>0x20ac</code>、<code>0x20b4</code>、<code>0x20bc</code>、<code>0x20c4</code>、<code>0x20cc</code>、<code>0x20d4</code>、<code>0x20dc</code>、<code>0x20e4</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('依序執行每一級的項目', {
    goal: '讓核心在開機時依等級逐一呼叫這些項目。',
    problem: '陣列排好了，現在要有人照順序走過它。' })
  .p('排序已經在連結期做完，執行期要做的事就很簡單了：')
  .code({
    file: INIT, fn: 'static void z_sys_init_run_level(enum init_level level)',
    skip: [['#ifdef CONFIG_SMP', '#endif /* CONFIG_SMP */']],
    focus: {
      tbl:  { has: 'static const struct init_entry *levels[] = {', refs: ['w-from', 'w-to'] },
      loop: { has: 'for (entry = levels[level]; entry < levels[level+1]; entry++) {' },
      dev:  { has: 'result = do_device_init(dev);', refs: ['q0', 'q1', 'q2'] },
      fn:   { has: 'result = entry->init_fn();', refs: ['q3', 'q4'] },
    },
  })
  .p('一行一行看：')
  .p(`第一，${r('w-from', '<code>levels[]</code>')} 是一個靜態陣列，存的是 linker 放的那些 <code>__init_*_start</code> 符號，最後一格是 <code>__init_end</code>。`)
  .p('第二，<code>for</code> 迴圈從 <code>levels[level]</code> 走到 <code>levels[level+1]</code>。下一個等級的起點，就是這一個等級的終點。' +
     'EARLY 的起點等於 PRE_KERNEL_1 的起點，所以迴圈一次都不跑。')
  .p(`第三，每個項目先看 <code>dev</code>：${r('q0', '不是 NULL')} 就呼叫 <code>do_device_init(dev)</code>，它再去呼叫裝置自己的 init 函式，並把結果記在裝置狀態裡；` +
     `${r('q3', '是 NULL')} 就直接呼叫 <code>init_fn()</code>。<code>DEVICE_FLAG_INIT_DEFERRED</code> 是延後初始化的裝置，這裡跳過。`,
     { cite: ['zephyr/kernel/device.c', 'rc = dev->ops.init(dev);'] })
  .fig({
    type: 'queue', id: 'walk', title: 'z_sys_init_run_level(PRE_KERNEL_1) 走訪的範圍',
    slots: slots('dev'),
    ptrs: [ { id: 'w-from', label: 'levels[1]', at: 0 }, { id: 'w-to', label: 'levels[2]（不含）', at: 5 } ],
    caption: '前三格 dev 不是 NULL，走 do_device_init；第 4、5 格是 SYS_INIT，走 init_fn。第 6 格以後是 PRE_KERNEL_2，不在這一次的範圍。',
  })
  .p('注意 <code>result</code> 只傳給了 tracing 巨集 <code>sys_trace_sys_init_exit</code>，迴圈本身不看它。init.h 也說明：初始化函式的回傳值會被忽略。' +
     '<b>一個 init 失敗，開機不會停下來。</b>',
     { cite: [IH, '* @note The return value of the initialization function is ignored.', 148] })
  .aside('在 <code>z_cstart</code> 停下，讀整個陣列：<code>x/16wx &amp;__init_start</code> →' +
     '<br><code>0x20ac: 0x00000000 0x00002124 0x00000000 0x00002108</code>' +
     '<br><code>0x20bc: 0x00000000 0x000020ec 0x00000901 0x00000000</code>' +
     '<br>每兩個字是一個 <code>{init_fn, dev}</code>。前三組 init_fn 是 0、dev 是裝置位址（例如 <code>0x2124</code> 是 <code>__device_dts_ord_18</code>）；第四組 init_fn 是 <code>0x901</code>、dev 是 0。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('z_sys_init_run_level 只在 levels[level] 與 levels[level+1] 兩個邊界指標之間走一個 for 迴圈，依 entry->dev 決定呼叫 do_device_init 或 init_fn，回傳值不影響開機。',
    { proof: '<code>x/16wx &amp;__init_start</code>：前三組 <code>{0, 0x2124…}</code> 是裝置，第四組 <code>{0x901, 0}</code> 是函式，與 dev 判斷的兩條路一致' })

  // ── 5 ────────────────────────────────────────────────
  .section('同一優先級時，讓裝置排在前面', {
    goal: '同一等級、同一優先級時，知道裝置和 <code>SYS_INIT</code> 誰先跑。',
    problem: '第 3 節的 <code>SORT</code> 讓優先級小的排前面。但 <code>B1</code> 的 PRE_KERNEL_1 有 4 個項目優先級都是 50：' +
      '3 個 UART 裝置和 1 個 SYS_INIT。它們的名字只差在 <code>SUB_</code> 後面，誰先跑？' })
  .p('這 4 個項目的 section 名字，照 linker 排好的順序列出來：')
  .fig({
    type: 'table', id: 'tie', title: 'PRE_KERNEL_1、優先級 50 的 4 個項目',
    cols: ['#', 'section 名字', '呼叫'],
    rows: [
      { id: 't1', cells: ['1', '<code>P_50_SUB_00018_</code>', 'UART0 裝置 init'], cls: 'meta' },
      { id: 't2', cells: ['2', '<code>P_50_SUB_00019_</code>', 'UART1 裝置 init'], cls: 'meta' },
      { id: 't3', cells: ['3', '<code>P_50_SUB_00022_</code>', 'UART2 裝置 init'], cls: 'meta' },
      { id: 't4', cells: ['4', '<code>P_50_SUB_0_</code>', '<code>uart_stellaris_init</code>（soc_config.c：打開 UART 時脈）'], cls: 'hot' },
    ],
    caption: '前三列是裝置，<code>SUB_</code> 後面是 devicetree 相依序號（第 2 節）；第 4 列是 SYS_INIT，<code>SUB_</code> 後面固定是 <code>0</code>。',
  })
  .p(`看第 ${r('t4', '4 列')}。它和前三列優先級都是 50，但排在後面。原因是名字比較：前三個是 <code>SUB_00018_</code>，它是 <code>SUB_0_</code>。` +
     '前 5 個字元 <code>SUB_0</code> 都一樣，第 6 個字元一邊是 <code>0</code>（0x30），一邊是 <code>_</code>（0x5F），<code>0</code> 比較小，所以<b>同優先級時，devicetree 裝置都排在 SYS_INIT 項目前面</b>。' +
     '沒有 devicetree 節點的裝置是例外：它的 sub_prio 也是 0，和 SYS_INIT 只看名字分不出先後。',
     { cite: [DH, '(DT_DEP_ORD_STR_SORTABLE(node_id)), (0))'] })
  .p(`有趣的是，第 ${r('t4', '4 列')}的 <code>uart_stellaris_init</code>（SoC 版本）做的事是在 <code>RCGC1</code> 暫存器打開三個 UART 的時脈；` +
     `而${r('t1 t2 t3', '前三列')}的驅動 init 已經在設定 UART 的鮑率和控制暫存器了。`,
     { cite: [[SOC, 'RCGC1 |= RCGC1_UART0_EN;'], [UART, 'baudrate_set(dev, data->baud_rate,']] })
  .aside('在 QEMU 上，這個順序不影響輸出，開機 banner 照常印出。在實體 lm3s6965 上，時脈沒開時存取 UART 暫存器會不會出錯：<b>未確認</b>。' +
     '確認方法：查 LM3S6965 資料手冊對 RCGC1 的說明，或在實體板上設斷點讀 UART 暫存器。', { kind: 'think', title: '想一想' })
  .aside('<code>z_cstart</code> 在兩級 PRE_KERNEL 前後還呼叫了幾個函式，在 <code>B1</code> 都沒有作用：' +
     '<code>z_device_state_init</code> 走訪所有裝置做 <code>k_object_init</code>，<code>B1</code> 沒開 <code>USERSPACE</code>，<code>k_object_init</code> 是空函式，反組譯 <code>z_cstart</code> 看不到這個呼叫。' +
     '<code>soc_early_init_hook</code>、<code>board_early_init_hook</code> 在 <code>B1</code> 是空的；<code>k_kernel_init_pre_entry</code> 的區段在 <code>B1</code> 也是空的（起點等於終點）。' +
     '<code>z_smp_arch_init()</code> 在單核上什麼都不做。<br>驗收表裡的 <code>uart_console_init</code> 在 PRE_KERNEL_1，是因為 <code>B1</code> 開了 <code>CONFIG_EARLY_CONSOLE=y</code>；沒開時它在 POST_KERNEL。' +
     '它的優先級 60 大於 50，所以一定排在 UART 裝置之後。註解寫明：UART console 在 UART 裝置之後初始化。', { kind: 'deep' })
  .conclude('同一等級、同一優先級時，名字排序讓 devicetree 裝置排在 SYS_INIT 前面；B1 的 UART 時脈因此在 3 個 UART 裝置之後才打開。',
    { proof: '<code>zephyr.map</code> 裡優先級 50 的 section 依序是 <code>P_50_SUB_00018_</code>、<code>_00019_</code>、<code>_00022_</code>、<code>P_50_SUB_0_</code>' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>z_cstart</code>，讀 <code>x/16wx &amp;__init_start</code>，再對照 <code>zephyr.map</code> 的 <code>.z_init_*</code> section 順序：</p>' +
    '<p>陣列從 <code>0x20ac</code> 到 <code>0x20ec</code>，共 64 B，正好 8 個 <code>init_entry</code>。' +
    `${r('o1 o2 o3 o4 o5', 'PRE_KERNEL_1 有 5 項')}（3 個 UART 裝置、UART 時脈、console），${r('o6', 'PRE_KERNEL_2 有 1 項')}（SysTick），合計 6 項。` +
    '另外 2 項（POST_KERNEL 的 malloc_prepare、APPLICATION 的 boot_banner）排在後面，等第 5 回才執行。</p>' +
    '<p><b>沒有任何註冊程式碼，linker 排好的陣列就決定了執行順序。</b></p>', {
    fig: {
      type: 'table', id: 'order', title: 'B1 在 z_cstart 裡實際執行的 init 項目',
      cols: ['#', '等級', 'section 名字', '呼叫'],
      rows: [
        { id: 'o1', cells: ['1', 'PRE_KERNEL_1', '<code>P_50_SUB_00018_</code>', 'UART0 裝置 init'], cls: 'meta' },
        { id: 'o2', cells: ['2', 'PRE_KERNEL_1', '<code>P_50_SUB_00019_</code>', 'UART1 裝置 init'], cls: 'meta' },
        { id: 'o3', cells: ['3', 'PRE_KERNEL_1', '<code>P_50_SUB_00022_</code>', 'UART2 裝置 init'], cls: 'meta' },
        { id: 'o4', cells: ['4', 'PRE_KERNEL_1', '<code>P_50_SUB_0_</code>', '<code>uart_stellaris_init</code>（soc_config.c：打開 UART 時脈）'], cls: 'hot' },
        { id: 'o5', cells: ['5', 'PRE_KERNEL_1', '<code>P_60_SUB_0_</code>', '<code>uart_console_init</code>'] },
        { id: 'o6', cells: ['6', 'PRE_KERNEL_2', '<code>P_0_SUB_0_</code>', '<code>sys_clock_driver_init</code>（SysTick）'] },
      ],
      caption: 'POST_KERNEL 的 malloc_prepare 和 APPLICATION 的 boot_banner 不在這裡跑，它們要等切到 main 執行緒之後（第 5 回）。',
    } })
  .next('驅動都初始化好了，但核心到現在還只有一個假的 <code>_thread_dummy</code>，沒有任何能排程的執行緒。' +
        '下一回看 <code>z_cstart</code> 最後一行：它怎麼造出 main 和 idle 兩個執行緒，並第一次切進多工世界。')
  .emit();
