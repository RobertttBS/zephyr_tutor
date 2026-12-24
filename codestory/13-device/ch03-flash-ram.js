// 第 3 回：哪些放 Flash，哪些放 RAM
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: '/Users/robert/zephyrproject',
                      config: '/Users/robert/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const D = 'zephyr/drivers/serial/uart_stellaris.c';
const LD = 'zephyr/include/zephyr/linker/common-rom/common-rom-kernel-devices.ld';
const RAM = 'zephyr/include/zephyr/linker/common-ram.ld';
const I = 'zephyr/include/zephyr/init.h';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回看到，一行巨集生出 state、<code>struct device</code> 和開機清單，driver 另外宣告 config 和 data。現在看它們住在哪裡。')
  .section('把不會改的表留在 Flash', {
    goal: '知道 <code>struct device</code>、config、api 和開機清單都在 Flash。',
    problem: '微控制器有兩種記憶體。<b>Flash</b> 容量大、斷電不消失，執行時只能讀。<b>RAM</b> 可讀寫，但很小。' +
      '開機後不會改的東西放 RAM 就是浪費，所以要想辦法讓它們留在 Flash。' })
  .p('宣告時加 <code>const</code>，表示不會改。裝置物件的宣告如下：')
  .code({
    file: H, fn: '#define Z_DEVICE_BASE_DEFINE(node_id, dev_id, name, init_fn, deinit_fn, flags, pm, data, config,   \\', end: 'node_id, dev_id)',
    focus: {
      k: { has: 'IF_DISABLED(Z_DEVICE_IS_MUTABLE(node_id), (const))', refs: ['m-dev'] },
      s: { has: 'Z_DEVICE_SECTION_NAME(level, prio), DEVICE_NAME_GET(dev_id)) =', refs: ['m-dev'] },
    },
  })
  .p(`本 build 沒有開 <code>CONFIG_DEVICE_MUTABLE</code>，所以${r('m-dev', '裝置物件')}是 <code>const</code>。` +
     '第二個焦點行決定它的 <b>section</b>（程式檔裡的分區名稱）。linker 依分區名稱把同類的東西排在一起：',
     { cite: ['build/zephyr/.config', '# CONFIG_DEVICE_MUTABLE is not set'] })
  .code({
    file: LD, fn: 'SECTION_PROLOGUE(initlevel,,)', end: 'ITERABLE_SECTION_ROM_NUMERIC(device, Z_LINK_ITERABLE_SUBALIGN)',
    title: 'linker script（決定擺放位置）',
    focus: {
      a: { has: 'CREATE_OBJ_LEVEL(init, PRE_KERNEL_1)', refs: ['m-il'] },
      d: { has: 'ITERABLE_SECTION_ROM_NUMERIC(device, Z_LINK_ITERABLE_SUBALIGN)', refs: ['m-dev'] },
    },
  })
  .p(`名字裡的 <code>ROM</code> 就是放在 Flash。${r('m-il', '開機清單')}和${r('m-dev', '裝置表')}各自連成一段陣列，有開頭和結尾的符號，程式就能從頭走到尾。`)
  .fig({
    type: 'memory', id: 'm', title: 'B1 的 Flash（節錄，位址由低到高）',
    regions: [
      { id: 'm-il', label: '開機清單', sub: '0x20ac', w: 6, cls: 'meta' },
      { id: 'm-dev', label: '裝置表 ×3', sub: '0x20ec', w: 7, cls: 'hot' },
      { id: 'm-isr', label: '中斷向量表', sub: '0x2140', w: 7, cls: 'dim' },
      { id: 'm-api', label: 'api 表', sub: '0x2298', w: 5, cls: 'data' },
      { id: 'm-ro', label: '唯讀資料', sub: '名字、config', w: 7, cls: 'head' },
    ],
    caption: '寬度不代表實際大小。三個名字字串在 0x2775 起，各 14 B；config 在 0x22b0 起，各 8 B。',
  })
  .p('唯讀資料裡有名字字串和 config：它們也宣告成 <code>static const</code>。api 表由 <code>DEVICE_API</code> 巨集放進自己的分區，第 5 回細看。')
  .code({
    file: D, fn: '#define UART_STELLARIS_INIT(n)', from: 'static const struct uart_stellaris_config uart_stellaris_dev_cfg_##n = {', to: 'IF_ENABLED(CONFIG_UART_INTERRUPT_DRIVEN,                                           \\',
    title: 'config 的宣告（節錄）',
    focus: { c: { has: 'static const struct uart_stellaris_config uart_stellaris_dev_cfg_##n = {', refs: ['m-ro'] } },
  })
  .conclude('struct device、config、api 表、開機清單和名字都在 Flash，因為它們開機後不會改。',
    { proof: 'GDB：裝置表 <code>dev0=0x2124</code>、<code>config=0x22c0</code>、<code>api=0x2298</code>、名字 <code>0x2791</code>、清單第一筆 <code>at=0x20ac</code>（<code>verify/ch13-struct.gdb</code>）' })

  .section('把會改的東西放在 RAM', {
    goal: '知道 data 和 state 在 RAM，而且開機時從 Flash 複製初值。',
    problem: 'baud rate 可能在執行中被改，初始化結果要在開機時寫入。這兩樣一定要放 RAM。但 RAM 斷電就清空，初值得從 Flash 搬過去。' })
  .p('state 不加 <code>const</code>，並指定分區 <code>.z_devstate</code>：')
  .code({
    file: H, fn: '#define Z_DEVICE_STATE_DEFINE(dev_id)                                          \\', end: '__attribute__((__section__(".z_devstate")))',
    focus: { s: { has: '__attribute__((__section__(".z_devstate")))', refs: ['r-st'] } },
  })
  .code({
    file: RAM, fn: 'SECTION_DATA_PROLOGUE(device_states,,)', end: '__device_states_end', title: 'linker script：RAM 裡的 state 區',
    focus: { k: { has: 'KEEP(*(".z_devstate"));', refs: ['r-st'] } },
  })
  .p(`data 是一般的 <code>static</code> 變數，有初值 <code>.baud_rate</code>。C 的規定是「有初值的全域變數」開機時要先填好；核心在開機早期把初值從 Flash 抄到 RAM（Ch3）。`)
  .fig({
    type: 'memory', id: 'r', title: 'B1 的 RAM（節錄）',
    regions: [
      { id: 'r-d', label: 'data ×3', sub: '0x2000001c–0x20000027', w: 9, cls: 'data' },
      { id: 'r-gap', label: '其他', w: 4, cls: 'dim' },
      { id: 'r-st', label: 'state ×3', sub: '0x20000038', w: 7, cls: 'hot' },
    ],
    caption: '每個 data 4 B；每個 state 2 B。state 區從 0x20000038 開始，三個共 6 B。',
  })
  .p('這兩樣的生命週期不同。<code>data</code> 由 driver 自己讀寫：Stellaris 的 <code>init</code> 讀 <code>data->baud_rate</code> 去算暫存器的值。<code>state</code> 由核心寫：開機時填一次初始化結果，之後 <code>device_is_ready</code> 只讀。driver 函式不需要碰 state。',
     { cite: [['zephyr/drivers/serial/uart_stellaris.c', 'baudrate_set(dev, data->baud_rate,'], ['zephyr/kernel/device.c', 'dev->state->init_res = rc;']] })
  .p('為什麼不把 state 塞進 data？data 的內容由每個 driver 自己決定，核心看不懂。state 是固定格式，所有裝置共用，核心才能用同一段程式處理。')
  .conclude('data 在 RAM 的資料區，state 在專屬的 device_states 區；兩者的初值都從 Flash 複製到 RAM。',
    { proof: 'GDB：Flash 裡的初值映像也是 115200（<code>data0: ram=0x20000024 flash_image=115200</code>）；<code>objdump -h</code> 顯示 <code>device_states</code> 的載入位址在 Flash' })

  .section('在開機早期把初值搬進 RAM', {
    goal: '知道 data 和 state 的初值是誰、用哪幾行搬過去的。',
    problem: 'RAM 斷電後內容不保證。<code>data_0.baud_rate = 115200</code> 這個初值只存在 Flash，任何函式讀 data 之前，必須先搬過去。' })
  .code({
    file: 'zephyr/arch/common/xip.c', fn: 'void arch_data_copy(void)', to: '__data_region_end - __data_region_start);',
    title: 'arch_data_copy（前半）',
    focus: {
      dst: { has: 'arch_early_memcpy(&__data_region_start, &__data_region_load_start,', refs: ['k-r', 'k-f'] },
      len: { has: '__data_region_end - __data_region_start);', refs: ['k-r'] },
    },
  })
  .p(`三個參數依序是：${r('k-r', '目的地（RAM）')}、${r('k-f', '來源（Flash）')}、長度。這三個符號都由 linker script 產生。整塊一起複製，不是一個裝置搬一次。<code>XIP</code> 表示程式直接在 Flash 上執行，所以只有要改的資料才需要搬。`,
     { cite: ['build/zephyr/.config', 'CONFIG_XIP=y'] })
  .fig({
    type: 'flow', id: 'k', title: '開機時的複製',
    nodes: [
      { id: 'k-f', label: 'Flash 的初值映像', sub: 'data、state', kind: 'mem', col: 0, row: 0 },
      { id: 'k-r', label: 'RAM', sub: '0x20000000 起', kind: 'mem', col: 1, row: 0 },
    ],
    edges: [ { from: 'k-f', to: 'k-r', kind: 'data', label: 'memcpy' } ],
  })
  .conclude('開機早期 arch_data_copy 把整段資料區從 Flash 抄到 RAM，三個 data 和三個 state 都在這一段裡。',
    { proof: 'GDB：<code>data region: start=0x20000000 end=0x20000040</code>，涵蓋 data（0x2000001c 起）和 state（0x20000038 起）（<code>verify/ch13-struct.gdb</code>）', cite: ['zephyr/arch/arm/core/cortex_m/prep_c.c', 'arch_data_copy();'] })

  .section('算出多一個硬體要花多少', {
    goal: '能說出多開一個 UART，Flash 和 RAM 各增加多少。',
    problem: '三個 UART 共用 driver 程式和 api 表。那麼每多一個實例，到底要多付什麼？' })
  .p('開機清單每一筆是兩個指標：')
  .code({
    file: I, fn: 'struct init_entry {', title: 'struct init_entry',
    focus: { f: { has: 'int (*init_fn)(void);', refs: ['c-i'] }, d: { has: 'const struct device *dev;', refs: ['c-i'] } },
  })
  .p(`裝置的清單項目只用 <code>dev</code>，<code>init_fn</code> 填 NULL。逐項加總如下，數字都來自 <code>sizeof</code>。`)
  .fig({
    type: 'table', id: 'c', title: '每個 UART 實例的成本（B1）',
    cols: ['東西', 'Flash', 'RAM'],
    rows: [
      { id: 'c-d', cells: ['struct device', '28 B', '—'] },
      { id: 'c-i', cells: ['init_entry', '8 B', '—'] },
      { id: 'c-c', cells: ['config', '8 B', '—'] },
      { id: 'c-n', cells: ['名字字串', '14 B', '—'] },
      { id: 'c-da', cells: ['data', '4 B（初值）', '4 B'] },
      { id: 'c-s', cells: ['state', '2 B（初值）', '2 B'] },
      { id: 'c-sum', cells: ['<b>小計</b>', '<b>64 B</b>', '<b>6 B</b>'], cls: 'hot' },
    ],
    caption: '不含對齊造成的空隙，也不含共用的 driver 程式碼和 20 B 的 api 表。',
  })
  .aside('<p>名字字串也算成本：<code>device_get_binding</code> 要靠它比對。如果改成用 <code>CONFIG_DEVICE_MUTABLE</code>，個別裝置可以搬到 RAM（本 build 沒開）。driver 程式碼的大小和裝置數量無關，因為函式只有一份，靠 <code>dev</code> 區分實例。</p>', { kind: 'deep' })
  .p('把三個 UART 加起來：Flash 約 192 B，RAM 約 18 B（data 12 B、state 6 B）。比較起來，整個 <code>B1</code> 的 RAM 上限是 64 KB。這是「表放 Flash、只把會變的東西放 RAM」的結果。如果 <code>struct device</code> 整筆放 RAM，光三筆就要多 84 B。')
  .conclude('每多一個 UART 約多 64 B Flash 和 6 B RAM；driver 程式碼和 api 表不重複。',
    { proof: 'GDB：<code>sizeof: device=28 init_entry=8 state=2 config=8 data=4 api=20</code>、<code>len=14</code>（<code>verify/ch13-struct.gdb</code>）' })

  .verify('<p><code>verify/run.sh ch13-struct</code> 印出的位址，依大小分成兩邊：</p>',
    { fig: {
      type: 'table', id: 'v', cols: ['位址範圍', '在哪裡', 'UART0 的內容'],
      rows: [
        { cells: ['<code>0x0000xxxx</code>', 'Flash', 'struct device、config、api、名字、清單'] },
        { cells: ['<code>0x2000xxxx</code>', 'RAM', 'data、state'], cls: 'hot' },
      ],
    } })
  .next('表都放好了。下一回看開機時誰呼叫初始化函式，順序又是怎麼定的。')
  .emit();
