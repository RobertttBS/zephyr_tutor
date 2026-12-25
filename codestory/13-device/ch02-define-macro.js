// 第 2 回：一行巨集生出一組物件
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const D = 'zephyr/drivers/serial/uart_stellaris.c';
const C = 'zephyr/drivers/console/uart_console.c';

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回看到，每個 UART 有一筆 <code>struct device</code>，指向自己的 config、data、state 和共用的 api。這些表是誰寫的？driver 只寫了一次巨集。')
  .section('讓每個啟用的節點各展開一次', {
    goal: '知道 driver 檔案最後兩段程式，怎麼依 devicetree 重複三次。',
    problem: 'driver 不知道板子上有幾個 UART，這由 devicetree 決定。driver 需要一種寫法：「有幾個啟用的節點，就重複幾次」。' })
  .p('<b>巨集</b>是編譯前的文字代換：前處理器把名字換成你寫好的一段程式。<code>##n</code> 是把 <code>n</code> 黏到名字後面，<code>n = 0</code> 就得到 <code>uart_stellaris_dev_cfg_0</code>。')
  .code({
    file: D, fn: '#define UART_STELLARIS_INIT(n)', end: 'DT_INST_FOREACH_STATUS_OKAY(UART_STELLARIS_INIT)',
    focus: {
      cf: { has: 'static const struct uart_stellaris_config uart_stellaris_dev_cfg_##n = {', refs: ['o-cfg'] },
      dt: { has: 'static struct uart_stellaris_dev_data_t uart_stellaris_dev_data_##n = {', refs: ['o-data'] },
      df: { has: 'DEVICE_DT_INST_DEFINE(n, uart_stellaris_init, NULL, &uart_stellaris_dev_data_##n,', refs: ['o-dev', 'o-state', 'o-init'] },
      fe: { has: 'DT_INST_FOREACH_STATUS_OKAY(UART_STELLARIS_INIT)' },
    },
  })
  .p(`最後一行是迴圈：對每個啟用的節點 <code>n</code> 展開一次上面整段。每次展開有三件事：` +
     `${r('o-cfg', '宣告 config')}、${r('o-data', '宣告 data')}、呼叫 ${r('o-dev', 'DEVICE_DT_INST_DEFINE')} 生出其他東西。` +
     `<code>DT_INST_REG_ADDR(n)</code> 這類巨集在編譯前把 devicetree 的值代進來。`)
  .fig({
    type: 'table', id: 'o', title: 'n = 0 展開後宣告的變數',
    cols: ['宣告', '誰寫的'],
    rows: [
      { id: 'o-cfg', cells: ['<code>uart_stellaris_dev_cfg_0</code>', 'driver 自己'] },
      { id: 'o-data', cells: ['<code>uart_stellaris_dev_data_0</code>', 'driver 自己'] },
      { id: 'o-state', cells: ['<code>__devstate_dts_ord_18</code>', '巨集'], cls: 'meta' },
      { id: 'o-dev', cells: ['<code>__device_dts_ord_18</code>', '巨集'], cls: 'hot' },
      { id: 'o-init', cells: ['<code>__init___device_dts_ord_18</code>', '巨集'], cls: 'meta' },
    ],
    caption: '18 是 devicetree 給這個節點的編號，叫 dependency ordinal。另外兩個 UART 是 19 和 22。',
  })
  .aside('<p>為什麼名字裡是 <code>dts_ord_18</code> 而不是 <code>uart0</code>：<code>Z_DEVICE_DT_DEV_ID</code> 預設用節點的 ordinal 組名字，每個節點的 ordinal 不同，所以名字不會撞。</p>', { kind: 'deep' })
  .conclude('DT_INST_FOREACH_STATUS_OKAY 讓同一段巨集依啟用節點數展開三次，每次各宣告自己的 config、data 和裝置物件。',
    { proof: '對 <code>uart_stellaris.c</code> 只跑前處理（<code>gcc -E</code>）：出現 <code>uart_stellaris_dev_cfg_0</code>、<code>_1</code> 和 <code>__device_dts_ord_18</code>、<code>_19</code>', cite: ['zephyr/drivers/serial/uart_stellaris.c', 'DT_INST_FOREACH_STATUS_OKAY(UART_STELLARIS_INIT)'] })

  .section('一次生出狀態、裝置和開機清單', {
    goal: '看懂 <code>DEVICE_DT_DEFINE</code> 宣告的三樣東西。',
    problem: '一個裝置除了 <code>struct device</code>，還需要放初始化結果的地方，以及一筆「開機時要叫我」的紀錄。漏掉任何一個，裝置就不完整，所以由巨集一起生。' })
  .p('<code>DEVICE_DT_INST_DEFINE</code> 一路轉呼叫到 <code>Z_DEVICE_DEFINE</code>。先看它的上一層，它先宣告 state：')
  .code({
    file: H, fn: '#define DEVICE_DT_DEINIT_DEFINE(node_id, init_fn, deinit_fn, pm, data, config, \\', end: '__VA_ARGS__)',
    focus: {
      st: { has: 'Z_DEVICE_STATE_DEFINE(Z_DEVICE_DT_DEV_ID(node_id));', refs: ['e-s'] },
      df: { has: 'Z_DEVICE_DEFINE(node_id, Z_DEVICE_DT_DEV_ID(node_id),', refs: ['e-d', 'e-i'] },
    },
  })
  .code({
    file: H, fn: '#define Z_DEVICE_DEFINE(node_id, dev_id, name, init_fn, deinit_fn, flags, pm,   \\', end: '(Z_DEVICE_EXPORT(node_id);))))',
    focus: {
      base: { has: 'Z_DEVICE_BASE_DEFINE(node_id, dev_id, name, init_fn, deinit_fn, flags,  \\', refs: ['e-d'] },
      ent:  { has: 'Z_DEVICE_INIT_ENTRY_DEFINE(node_id, dev_id, level, prio);', refs: ['e-i'] },
    },
  })
  .p('<code>IF_ENABLED(開關, (…))</code> 表示開關開了才留下括號裡的內容；本 build 這幾個開關都沒開。剩下的兩件事是：生出裝置物件，再生出開機清單的一筆。')
  .fig({
    type: 'table', id: 'e', title: '一次巨集呼叫生出的東西',
    cols: ['生出', '裝什麼'],
    rows: [
      { id: 'e-s', cells: ['state', '初始化結果'] },
      { id: 'e-d', cells: ['struct device', '那張表'], cls: 'hot' },
      { id: 'e-i', cells: ['init_entry', '開機清單的一筆'] },
    ],
    caption: '三樣都由同一行 DEVICE_DT_INST_DEFINE 生出。',
  })
  .p('<code>struct device</code> 的欄位由 <code>Z_DEVICE_INIT</code> 一一填入。這裡的 <code>.name = name_</code> 是 C 的「指定欄位初始化」：用欄位名字給值。')
  .code({
    file: H, fn: '#define Z_DEVICE_INIT(name_, init_fn_, deinit_fn_, flags_, pm_, data_, config_, api_,   \\', end: '.flags = (flags_),', title: 'Z_DEVICE_INIT（節錄）',
    focus: { c: { has: '.config = (config_),', refs: ['e-d'] }, s: { has: '.state = (state_),', refs: ['e-s'] } },
  })
  .conclude('一行 DEVICE_DT_INST_DEFINE 生出 state、struct device 和開機清單的一筆 init_entry；後兩者的值在編譯時填好，state 一開始是 0。',
    { proof: '<code>nm zephyr.elf</code> 看到 <code>__device_dts_ord_18</code>（28 B）和 <code>__init___device_dts_ord_18</code>（8 B）；開機清單第一筆 <code>init_fn=0x0 dev=0x2124</code>（<code>verify/ch13-struct.gdb</code>）' })

  .section('讓開機清單帶著排序的資訊', {
    goal: '看懂開機清單的項目怎麼帶著「哪一階段、多優先」。',
    problem: '清單的項目散在各個 driver 檔案裡。開機時要依固定順序執行，但每個檔案是分開編譯的，不知道彼此。順序的資訊只能寫在項目自己身上。' })
  .code({
    file: H, fn: '#define Z_DEVICE_INIT_ENTRY_DEFINE(node_id, dev_id, level, prio)                                   \\', end: '.dev = (const struct device *)&DEVICE_NAME_GET(dev_id),',
    title: 'Z_DEVICE_INIT_ENTRY_DEFINE（前半）',
    focus: {
      sec: { has: 'level, prio, Z_DEVICE_INIT_SUB_PRIO(node_id))                                      \\', refs: ['n-s'] },
      dev: { has: '.dev = (const struct device *)&DEVICE_NAME_GET(dev_id),', refs: ['n-d'] },
    },
  })
  .p('<code>Z_INIT_ENTRY_SECTION</code> 把階段、優先級和子順序<b>寫進分區名稱</b>。UART0 的分區名稱展開後是下面這個字串。')
  .code({
    file: 'zephyr/include/zephyr/init.h', fn: '#define Z_INIT_ENTRY_SECTION(level, prio, sub_prio)                                                \\', end: '".z_init_" #level "_P_" STRINGIFY(prio) "_SUB_" STRINGIFY(sub_prio)"_")))',
    focus: { n: { has: '".z_init_" #level "_P_" STRINGIFY(prio) "_SUB_" STRINGIFY(sub_prio)"_")))', refs: ['n-s'] } },
  })
  .fig({
    type: 'struct', id: 'n', name: 'UART0 的清單項目（前處理結果）',
    fields: [
      { id: 'n-s', name: '分區名稱', val: '.z_init_PRE_KERNEL_1_P_50_SUB_00018_', note: '階段 _P_ 優先級 _SUB_ ordinal', cls: 'hot' },
      { id: 'n-i', name: 'init_fn', val: 'NULL', note: '裝置不用這欄' },
      { id: 'n-d', name: 'dev', val: '&__device_dts_ord_18', note: '要初始化的裝置' },
    ],
  })
  .p('<code>PRE_KERNEL_1</code> 是核心啟動很早的一個階段，那時還沒有執行緒。<code>50</code> 是 <code>CONFIG_SERIAL_INIT_PRIORITY</code>。<b>linker</b> 是把各個編譯好的檔案接成一個程式的工具，<b>linker script</b> 是告訴它怎麼擺放的設定檔。它先依優先級是幾位數分批，1 位數的在前；同一批再依名稱排序，所以優先級的數字小的排前面。優先級相同時，再比名稱後面的部分。第 4 回看這個順序實際執行出來的樣子。',
     { cite: [['build/zephyr/.config', 'CONFIG_SERIAL_INIT_PRIORITY=50'], ['zephyr/include/zephyr/linker/linker-defs.h', 'KEEP(*(SORT(.z_##object##_##level##_P_?_*)));'], ['zephyr/include/zephyr/linker/linker-defs.h', 'KEEP(*(SORT(.z_##object##_##level##_P_??_*)));']] })
  .conclude('清單項目的分區名稱帶著階段、優先級和 ordinal，linker 先依優先級的位數分批，每批再依名稱排序，就排出開機順序。',
    { proof: '<code>zephyr_final.map</code> 依序列出 <code>.z_init_PRE_KERNEL_1_P_50_SUB_00018_</code>、<code>_00019_</code>、<code>_00022_</code>', cite: ['zephyr/include/zephyr/linker/linker-defs.h', 'KEEP(*(SORT(.z_##object##_##level##_P_??_*)));'] })

  .section('讓別的檔案在編譯時就拿到指標', {
    goal: '知道 console 怎麼指到 UART0，不需要在執行中搜尋。',
    problem: 'console 是「<code>printf</code> 的文字送到哪裡」這件事。它要用 UART0，但 UART0 的 <code>struct device</code> 宣告在另一個檔案。如果開機時用名字字串找，要花時間，打錯字也要到執行時才發現。' })
  .p('devicetree 用 <code>zephyr,console</code> 這個選項指定哪個節點當 console。console 的程式這樣取得它：')
  .code({
    file: C, fn: 'static const struct device *const uart_console_dev =', end: 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console));',
    focus: { g: { has: 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console));', refs: ['g-a'] } },
  })
  .p('<code>DT_CHOSEN(zephyr_console)</code> 查出節點是 uart0。<code>DEVICE_DT_GET</code> 則是取那個裝置變數的位址：')
  .code({
    file: H, fn: '#define DEVICE_DT_GET(node_id) (&DEVICE_DT_NAME_GET(node_id))', end: '#define DEVICE_DT_GET(node_id)',
    focus: { n: { has: '&DEVICE_DT_NAME_GET(node_id)', refs: ['g-a'] } },
  })
  .p('所以整行展開後是 <code>&amp;__device_dts_ord_18</code>。位址由 <b>linker</b>（把各個編譯好的檔案接成一個程式的工具）填上。寫錯節點時，程式裡沒有這個名字，編譯就停在 <code>undeclared</code> 錯誤。節點啟用、但沒有任何 driver 定義它時，改在連結階段失敗（<code>undefined reference</code>）。',
     { cite: [H, '#define DEVICE_DT_GET(node_id)'] })
  .fig({
    type: 'table', id: 'g', title: '兩種取得裝置的方法',
    cols: ['寫法', '什麼時候找到', '打錯時'],
    rows: [
      { id: 'g-a', cells: ['<code>DEVICE_DT_GET(…)</code>', '編譯和連結時', 'build 失敗（編譯或連結）'], cls: 'ok' },
      { id: 'g-b', cells: ['<code>device_get_binding("名字")</code>', '執行時，逐一比字串', '回傳 NULL'] },
    ],
    caption: '第二種寫法在第 5 回會用到。',
  })
  .conclude('DEVICE_DT_GET 只是取裝置變數的位址，編譯時就決定了；console 拿到的是 UART0 的 0x2124。',
    { proof: 'GDB：停在 <code>uart_stellaris_poll_out</code> 時 <code>r0=0x2124</code>，就是 <code>&amp;__device_dts_ord_18</code>（<code>verify/ch13-poll.gdb</code>、<code>ch13-struct.gdb</code>）' })

  .verify('<p><code>verify/run.sh ch13-struct</code> 確認三個裝置物件和清單都在：</p>',
    { fig: {
      type: 'table', id: 'v', cols: ['節點', 'struct device', '清單順位'],
      rows: [
        { cells: ['uart0（ord 18）', '<code>0x2124</code>', '第 1 筆'], cls: 'hot' },
        { cells: ['uart1（ord 19）', '<code>0x2108</code>', '第 2 筆'] },
        { cells: ['uart2（ord 22）', '<code>0x20ec</code>', '第 3 筆'] },
      ],
      caption: '清單順序依 ordinal；裝置物件在記憶體裡的先後不代表順序。',
    } })
  .next('東西生出來了。下一回看它們分別放在 Flash 還是 RAM。')
  .emit();
