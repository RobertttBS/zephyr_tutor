// 第 5 回：同一個 API，走到不同的 driver（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-device-app/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const U = 'zephyr/include/zephyr/drivers/uart/uart_internal.h';
const D = 'zephyr/drivers/serial/uart_stellaris.c';
const DC = 'zephyr/kernel/device.c';
const APP = 'apps/device/src/main.c';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回看到，三個 UART 在開機時初始化好，console 掛到 UART0。應用程式呼叫的是 <code>uart_poll_out(dev, c)</code>，它不知道 <code>dev</code> 是哪一家的硬體。')
  .section('用函式表描述一類硬體', {
    goal: '知道一類裝置（UART）有一張固定欄位的函式表。',
    problem: '不同晶片的 UART 暫存器不一樣，函式就不一樣。呼叫端不能寫死函式名稱。它需要一張「UART 會做哪些事」的清單，每家填自己的函式。' })
  .p('<b>函式指標</b>是存放函式位址的變數，可以透過它呼叫函式。UART 這一類的清單是 <code>struct uart_driver_api</code>：')
  .code({
    file: U, fn: '__subsystem struct uart_driver_api {', title: 'struct uart_driver_api（略過本 build 沒開的欄位）',
    skip: [['#ifdef CONFIG_UART_ASYNC_API', '#endif', 41, 58], ['#ifdef CONFIG_UART_WIDE_DATA', '#endif', 64, 67], ['#ifdef CONFIG_UART_INTERRUPT_DRIVEN', '#endif /* CONFIG_UART_INTERRUPT_DRIVEN */'], ['#ifdef CONFIG_UART_LINE_CTRL', '#endif', 133, 136], ['#ifdef CONFIG_UART_DRV_CMD', '#endif', 138, 140]],
    focus: {
      in: { has: 'int (*poll_in)(const struct device *dev, unsigned char *p_char);', refs: ['a-in'] },
      out: { has: 'void (*poll_out)(const struct device *dev, unsigned char out_char);', refs: ['a-out'] },
      err: { has: 'int (*err_check)(const struct device *dev);', refs: ['a-err'] },
    },
  })
  .p('driver 用 <code>DEVICE_API</code> 宣告自己那一份，只填它支援的函式。沒填的欄位是 NULL：')
  .code({
    file: D, fn: 'static DEVICE_API(uart, uart_stellaris_driver_api) = {', to: '.poll_out = uart_stellaris_poll_out,',
    title: 'Stellaris 的函式表（節錄，本 build 只填兩個）',
    focus: { out: { has: '.poll_out = uart_stellaris_poll_out,', refs: ['a-out'] } },
  })
  .fig({
    type: 'struct', id: 'a', name: 'uart_stellaris_driver_api（GDB，B1）',
    fields: [
      { id: 'a-in', name: 'poll_in', val: 'uart_stellaris_poll_in' },
      { id: 'a-out', name: 'poll_out', val: 'uart_stellaris_poll_out', cls: 'hot' },
      { id: 'a-err', name: 'err_check', val: 'NULL' },
      { id: 'a-cfg', name: 'configure', val: 'NULL' },
      { id: 'a-get', name: 'config_get', val: 'NULL' },
    ],
    caption: '每格 4 B，共 20 B。這張表在 Flash，三個 UART 共用。',
  })
  .conclude('uart_driver_api 是 UART 這一類的函式清單；每個 driver 用 DEVICE_API 填一份，struct device 的 api 指向它。',
    { proof: 'GDB：<code>api: poll_in=0x1d7b poll_out=0x1d91 err_check=0x0 configure=0x0 config_get=0x0</code>、<code>sizeof=20</code>（<code>verify/ch13-struct.gdb</code>）' })

  .section('讓呼叫端只查表', {
    goal: '看懂 <code>uart_poll_out</code> 只做兩次讀取和一次跳轉。',
    problem: '函式名稱不能寫死，但有 <code>dev</code>。<code>dev->api</code> 指向函式表，表裡的 <code>poll_out</code> 就是目標。' })
  .code({
    file: U, fn: 'static inline void z_impl_uart_poll_out(const struct device *dev, unsigned char out_char)',
    focus: { g: { has: 'DEVICE_API_GET(uart, dev)->poll_out(dev, out_char);', refs: ['j-api', 'j-fn'] } },
  })
  .p(`<code>DEVICE_API_GET(uart, dev)</code> 是把 <code>dev->api</code> 轉成 <code>const struct uart_driver_api *</code>。接著取出 ${r('j-fn', 'poll_out')} 並呼叫它。呼叫端完全不知道函式的名稱，這就是<b>多型</b>（同一個呼叫，依物件走到不同實作），而且函式表是編譯時就填好的。<code>static inline</code> 讓編譯器把這幾行直接放進呼叫端。`,
     { cite: [H, '#define Z_DEVICE_API_GET(_class, _dev) ((const struct Z_DEVICE_API_TYPE(_class) *)_dev->api)'] })
  .fig({
    type: 'flow', id: 'j', title: '兩次讀取，一次跳轉',
    nodes: [
      { id: 'j-dev', label: 'dev', sub: 'struct device', kind: 'mem', col: 0, row: 0 },
      { id: 'j-api', label: 'dev->api', sub: '函式表', kind: 'mem', col: 0, row: 1 },
      { id: 'j-fn', label: 'api->poll_out', sub: '跳過去', kind: 'code', col: 0, row: 2 },
    ],
    edges: [ { from: 'j-dev', to: 'j-api', kind: 'data' }, { from: 'j-api', to: 'j-fn', kind: 'call' } ],
  })
  .aside('<p>反組譯 <code>B1</code> 的 <code>console_out</code>，這行變成三條指令：<code>ldr r3, [r5, #8]</code>（讀 <code>dev->api</code>，偏移 8）、<code>ldr r3, [r3, #4]</code>（讀 <code>poll_out</code>，偏移 4）、<code>blx r3</code>（跳過去）。</p>', { kind: 'deep' })
  .conclude('uart_poll_out 展開後就是讀 dev->api、讀表裡的 poll_out、跳過去，沒有任何 if 或字串比較。',
    { proof: '<code>objdump -d</code> 的 <code>console_out</code>：<code>ldr r3, [r5, #8]</code>、<code>ldr r3, [r3, #4]</code>、<code>blx r3</code>', cite: [U, 'DEVICE_API_GET(uart, dev)->poll_out(dev, out_char);'] })

  .section('寫一個不碰硬體的 driver', {
    goal: '用自己的 driver 證明呼叫端真的不挑硬體。',
    problem: '要驗證多型，需要第二種實作。寫一個只把字元存進陣列的假 UART，結果用 <code>printk</code> 就看得到。' })
  .p('這是本教材的範例 <code>B16</code>（<code>apps/device</code>）。它的 <code>config</code> 放陣列位址，<code>data</code> 放已寫幾個字：')
  .code({
    file: APP, fn: 'static void ram_uart_poll_out(const struct device *dev, unsigned char c)',
    focus: {
      c: { has: 'const struct ram_uart_config *config = dev->config;', refs: ['u-c'] },
      d: { has: 'struct ram_uart_data *data = dev->data;', refs: ['u-d'] },
      w: { has: 'config->buf[data->len++] = c;', refs: ['u-c', 'u-d'] },
    },
  })
  .p(`寫法和 Stellaris 完全相同，只是把 ${r('u-c', 'config')} 指向陣列，${r('u-d', 'data')} 記長度。然後宣告函式表和裝置。沒有 devicetree 節點的裝置用 <code>DEVICE_DEFINE</code>：`)
  .code({
    file: APP, fn: 'static DEVICE_API(uart, ram_uart_api) = {', end: '.poll_out = ram_uart_poll_out,', title: 'ram_uart 的函式表（節錄）',
    focus: { o: { has: '.poll_out = ram_uart_poll_out,', refs: ['u-d'] } },
  })
  .code({
    file: APP, fn: 'DEVICE_DEFINE(ram_uart, "ram_uart", ram_uart_init, NULL, &ram_data, &ram_config,', end: 'POST_KERNEL, 50, &ram_uart_api);', title: '裝置定義',
    focus: { r: { has: 'POST_KERNEL, 50, &ram_uart_api);', refs: ['u-c'] } },
  })
  .p('參數依序是：名稱代號、名字字串、init 函式、電源管理（沒有）、data、config、階段、優先級、函式表。<code>POST_KERNEL</code> 是核心服務啟動後的階段。',
     { cite: [H, '#define DEVICE_DEFINE(dev_id, name, init_fn, pm, data, config, level, prio,    \\'] })
  .fig({
    type: 'struct', id: 'u', title: 'ram_uart 的兩包資料',
    structs: [
      { name: 'ram_config（Flash）', fields: [ { id: 'u-c', name: 'buf', val: 'ram_buf', note: '16 B 陣列', cls: 'hot' }, { id: 'u-s', name: 'size', val: '16' } ] },
      { name: 'ram_data（RAM）', fields: [ { id: 'u-d', name: 'len', val: '0', note: '已寫幾個字' } ] },
    ],
  })
  .conclude('寫一個 driver 只需要 config、data、init、函式表，再用 DEVICE_DEFINE 把它們接成一個裝置。',
    { proof: 'GDB（B16）：<code>ram init_res=0 initialized=1</code>、清單上一共 <code>devices=5</code>（3 個 UART 加 2 個自製，<code>verify/ch13-poly.gdb</code>）' })

  .section('讓同一段程式走到兩個函式', {
    goal: '一個 <code>say()</code> 函式，傳不同的 <code>dev</code> 就做不同的事。',
    problem: '<code>say()</code> 只認得 <code>struct device</code> 和 UART API。要確認它傳 UART0 時真的上硬體，傳 ram_uart 時真的寫陣列。' })
  .code({
    file: APP, fn: 'static void say(const struct device *dev, const char *s)',
    focus: { o: { has: 'uart_poll_out(dev, *s++);', refs: ['y-a', 'y-b'] } },
  })
  .code({
    file: APP, fn: 'int main(void)', from: 'const struct device *con = DEVICE_DT_GET(DT_CHOSEN(zephyr_console));', to: 'printk("ram: buf=%s len=%u\\n", ram_buf, (unsigned int)ram_data.len);', title: 'main（前半）',
    focus: {
      c: { has: 'say(con, "say: hello\\r\\n");', refs: ['y-a'] },
      m: { has: 'say(ram, "hello");', refs: ['y-b'] },
    },
  })
  .p(`<code>DEVICE_GET(ram_uart)</code> 和 <code>DEVICE_DT_GET</code> 一樣，都是取變數位址。同一個 <code>say()</code>，第一次走到 ${r('y-a', '硬體')}，第二次走到 ${r('y-b', '陣列')}。`)
  .fig({
    type: 'table', id: 'y', title: '同一個 say()，兩個終點',
    cols: ['傳入的 dev', '實際執行', '寫到哪裡'],
    rows: [
      { id: 'y-a', cells: ['con', 'uart_stellaris_poll_out', 'UART0'] },
      { id: 'y-b', cells: ['ram', 'ram_uart_poll_out', 'ram_buf'], cls: 'hot' },
    ],
    caption: 'say() 裡只有一行 uart_poll_out。',
  })
  .p('在 QEMU 上執行，序列埠看到：<code>say: hello</code> 和 <code>ram: buf=hello len=5</code>。第二行證明字元真的進了陣列。')
  .conclude('say() 不判斷是哪一種 driver，換一個 dev 就換一個實作。',
    { proof: 'GDB：<code>con poll_out is stellaris=1 ram poll_out is ram=1</code>；序列埠 <code>ram: buf=hello len=5</code>' })

  .section('知道框架替你擋到哪裡', {
    goal: '知道哪些檢查是框架做的，哪些要自己做。',
    problem: '函式表裡可能有 NULL，裝置也可能初始化失敗。直接查表跳轉的 <code>uart_poll_out</code> 兩個都沒檢查。要知道哪裡有保護。' })
  .p('範例故意做了一個初始化回傳 <code>-EIO</code>（I/O 錯誤，數值 5）的 <code>broken_uart</code>：')
  .code({
    file: APP, fn: 'static int broken_uart_init(const struct device *dev)',
    focus: { e: { has: 'return -EIO;', refs: ['z-b'] } },
  })
  .p('用名字找裝置的 <code>device_get_binding</code> 會擋住沒就緒的裝置：')
  .code({
    file: DC, fn: 'const struct device *z_impl_device_get_binding(const char *name)',
    focus: { l: { has: 'STRUCT_SECTION_FOREACH(device, dev) {', refs: ['z-n'] }, r: { has: 'return z_impl_device_is_ready(dev) ? dev : NULL;', refs: ['z-b'] } },
  })
  .p(`它${r('z-n', '從頭走裝置表')}比名字，找到同名的就停下來檢查是否就緒，沒就緒回傳 NULL。但 <code>DEVICE_GET</code> 只取位址，不檢查。`)
  .p('至於 NULL 函式，各個 API 自己決定。<code>uart_err_check</code> 有檢查：')
  .code({
    file: U, fn: 'static inline int z_impl_uart_err_check(const struct device *dev)',
    focus: { n: { has: 'if (api->err_check == NULL) {', refs: ['z-e'] } },
  })
  .fig({
    type: 'table', id: 'z', title: 'B16 的實測結果',
    cols: ['動作', '結果'],
    rows: [
      { id: 'z-b', cells: ['<code>broken</code> 的 <code>device_is_ready</code>', '0，<code>init_res=5</code>'] },
      { id: 'z-n', cells: ['<code>device_get_binding("broken_uart")</code>', 'NULL'] },
      { id: 'z-p', cells: ['對 broken 呼叫 <code>uart_poll_out</code>', '照樣寫入，<code>len=1</code>'], cls: 'bad' },
      { id: 'z-e', cells: ['<code>uart_err_check(ram)</code>（沒填）', '<code>-88</code>（<code>-ENOSYS</code>）'] },
    ],
  })
  .p(`所以用 <code>DEVICE_DT_GET</code> 或 <code>DEVICE_GET</code> 拿到指標後，第一步應該呼叫 <code>device_is_ready</code>。<code>uart_poll_out</code> 連 NULL 都不檢查：driver 沒填 <code>poll_out</code>，就會呼叫 NULL 指標（這個情況未實測）。`,
     { cite: [U, 'DEVICE_API_GET(uart, dev)->poll_out(dev, out_char);'] })
  .conclude('init 失敗只記在 state，device_is_ready 和 device_get_binding 會看它；uart_poll_out 不看，使用前要自己檢查。',
    { proof: '序列埠：<code>ready: con=1 ram=1 broken=0</code>、<code>broken: init_res=5 binding=0</code>、<code>broken: len=1</code>、<code>err_check: ram=-88</code>' })

  .verify('<p>在 <code>~/zephyrproject</code> 建置並執行（<code>&lt;repo&gt;</code> 換成本教材 repo 的路徑）：</p><pre>west build -b qemu_cortex_m3 \\\n  &lt;repo&gt;/apps/device \\\n  -d build-device-app\nwest build -d build-device-app -t run</pre><p>開機橫幅 <code>*** Booting Zephyr OS …</code> 之後的輸出：</p><pre>say: hello\nram: buf=hello len=5\nready: con=1 ram=1 broken=0\nbroken: init_res=5 binding=0\nbroken: len=1\nerr_check: ram=-88</pre>',
    { fig: {
      type: 'table', id: 'v', title: '全系列回顧：一次輸出經過的東西', cols: ['回', '內容'],
      rows: [
        { cells: ['1', 'dev → config → 暫存器位址'] },
        { cells: ['2', '巨集生出 dev'] },
        { cells: ['3', 'dev 在 Flash，data 在 RAM'] },
        { cells: ['4', '開機時初始化，state 記結果'] },
        { cells: ['5', 'dev → api → driver 函式'], cls: 'hot' },
      ],
    } })
  .emit();
