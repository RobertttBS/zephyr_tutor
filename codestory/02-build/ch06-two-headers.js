// 第 6 回：讓每個 .c 同時看見兩份產物（大完結）
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const ZCM = 'zephyr/CMakeLists.txt';
const DTH = 'zephyr/include/zephyr/devicetree.h';
const DEV = 'zephyr/include/zephyr/device.h';
const ORD = 'zephyr/include/zephyr/devicetree/ordinals.h';
const UC = 'zephyr/drivers/console/uart_console.c';
const UCC = 'zephyr/drivers/console/CMakeLists.txt';
const US = 'zephyr/drivers/serial/uart_stellaris.c';

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，kconfiglib 從 <code>zephyr/Kconfig</code> 讀進 5343 個檔案，依 <code>default</code>、<code>depends on</code>、<code>select</code> 算出每個符號的值；<code>UART_STELLARIS</code> 和 <code>SERIAL_HAS_DRIVER</code> 都是 y，而 <code>DT_HAS_TI_STELLARIS_UART_ENABLED</code> 的 y 是讀 <code>edt.pickle</code> 得來的。' +
    '到這裡，設定階段的兩份產物都齊了：<code>autoconf.h</code>（284 個 <code>CONFIG_*</code>）和 <code>devicetree_generated.h</code>（UART0 的 135 個 <code>DT_*</code> 巨集）。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓每個原始檔一開頭就認得所有設定', {
    goal: '<code>B1</code> 的 106 個編譯單元，在第一行原始碼之前就已經看得到全部 284 個 <code>CONFIG_*</code> 巨集。',
    problem: '<code>CONFIG_*</code> 在 Zephyr 的原始碼裡到處都是：<code>#ifdef CONFIG_UART_CONSOLE_MCUMGR</code>、<code>IS_ENABLED(CONFIG_…)</code>。如果每個檔案都要記得 <code>#include &lt;autoconf.h&gt;</code>，漏寫一個，那個檔案裡所有的 <code>#ifdef</code> 都會靜靜地變成「沒開」，而且編譯不會報錯。' +
      '所以這件事不能靠人記，要由建置系統<b>強制塞進每一條編譯指令</b>。' })
  .code({
    file: ZCM, fn: '# @Intent: Set compiler specific macro inclusion of AUTOCONF_H', end: 'zephyr_compile_options("SHELL: $<$<COMPILE_LANGUAGE:ASM>:$<TARGET_PROPERTY:asm,imacros> ${AUTOCONF_H}>")',
    focus: {
      c: { has: 'zephyr_compile_options("SHELL: $<$<COMPILE_LANGUAGE:C>:$<TARGET_PROPERTY:compiler,imacros> ${AUTOCONF_H}>")', refs: ['h-ac'] },
      s: { has: 'zephyr_compile_options("SHELL: $<$<COMPILE_LANGUAGE:ASM>:$<TARGET_PROPERTY:asm,imacros> ${AUTOCONF_H}>")', refs: ['h-ac'] },
    },
  })
  .p(`<code>zephyr_compile_options</code> 把選項加到所有 Zephyr library 的編譯指令上。<code>$&lt;TARGET_PROPERTY:compiler,imacros&gt;</code> 是「這個編譯器的 imacros 選項怎麼寫」，GCC 就是 ${r('h-ac', '<code>-imacros</code>')}。` +
     '<code>-imacros 檔案</code> 是 GCC 的選項：在處理原始碼之前，先處理這個檔案，<b>只保留它定義的巨集</b>，丟掉其他輸出。效果等於每個檔案第一行都寫了 <code>#include &lt;autoconf.h&gt;</code>，但不必真的寫。第 2 回處理 DTS 用的 <code>-include</code> 會把整個檔案的內容放進來；<code>-imacros</code> 只留巨集定義，不輸出檔案的其他內容。C、C++ 和組語各加一次，所以 <code>.S</code> 檔也看得到 <code>CONFIG_*</code>。')
  .fig({
    type: 'memory', id: 'tu', title: '一個 .c 檔被編譯器看到的樣子（由上往下）',
    regions: [
      { id: 'h-ac', label: 'autoconf.h 的 284 個 #define', sub: '-imacros：只留巨集', w: 6, cls: 'meta' },
      { id: 'h-std', label: 'zephyr_stdint.h', sub: '-imacros', w: 3, cls: 'dim' },
      { id: 'h-src', label: '檔案本身', sub: '#include … #ifdef CONFIG_…', w: 7, cls: 'data' },
    ],
    caption: '<code>-imacros</code> 檔案在原始碼之前處理，所以原始碼的第一行就能用 <code>CONFIG_*</code>。<code>B1</code> 還多一個 <code>zephyr_stdint.h</code>，同樣用 <code>-imacros</code>。',
  })
  .conclude('zephyr/CMakeLists.txt 用 zephyr_compile_options 對 C、C++、組語都加上 -imacros autoconf.h；B1 的 106 條編譯指令全部帶著它。',
    { proof: '解析 <code>build/compile_commands.json</code>：106 筆，含 <code>-imacros ~/zephyrproject/build/zephyr/include/generated/zephyr/autoconf.h</code> 的也是 106 筆（其中 7 筆是 <code>.S</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓用到硬體描述的檔案拿到 DT 巨集', {
    goal: '任何 <code>#include &lt;zephyr/devicetree.h&gt;</code> 的檔案，都會一併拿到 <code>devicetree_generated.h</code> 的全部巨集。',
    problem: '<code>devicetree_generated.h</code> 有 3488 行，而且它本身只是一堆 <code>DT_N_…</code>，要配合 <code>devicetree.h</code> 的 <code>DT_INST_REG_ADDR</code>、<code>DT_CHOSEN</code> 這些「拼名字」的巨集才好用（第 3 回）。' +
      '所以它不需要像 autoconf.h 那樣塞給每個檔案，而是讓<b>想用 DT 巨集的檔案 include <code>devicetree.h</code> 時自動帶進來</b>。剩下的問題只是：產生的檔案在 build 目錄裡，編譯器要找得到它。' })
  .code({
    file: DTH, fn: '#ifndef ZEPHYR_INCLUDE_DEVICETREE_H_', title: 'devicetree.h（節錄）', end: '#include <zephyr/devicetree_generated.h>',
    focus: { inc: { has: '#include <zephyr/devicetree_generated.h>', refs: ['g-dt'] } },
  })
  .p(`<code>devicetree.h</code> 的第一個 <code>#include</code> 就是 ${r('g-dt', '<code>&lt;zephyr/devicetree_generated.h&gt;</code>')}。這個檔案在 <code>build/zephyr/include/generated/zephyr/</code>，而每條編譯指令都有 ${r('g-inc', '<code>-I…/build/zephyr/include/generated</code>')}，所以 <code>&lt;zephyr/…&gt;</code> 在那裡找得到。` +
     '驅動用的 <code>&lt;zephyr/device.h&gt;</code> 會 include <code>devicetree.h</code>，所以驅動不必自己寫。', { cite: [DEV, '#include <zephyr/devicetree.h>'] })
  .fig({
    type: 'table', id: 'two',
    cols: ['', 'autoconf.h', 'devicetree_generated.h'],
    rows: [
      { id: 'g-who', cells: ['產生者', 'kconfig.py（第 4 回）', 'gen_defines.py（第 3 回）'] },
      { id: 'g-how', cells: ['怎麼進到 .c', '<code>-imacros</code>：每個檔案都有', '<code>#include &lt;zephyr/devicetree.h&gt;</code> 帶進來'], cls: 'hot' },
      { id: 'g-inc', cells: ['編譯指令裡', '<code>-imacros …/autoconf.h</code>（106/106）', '<code>-I …/include/generated</code>（106/106）'] },
      { id: 'g-dt', cells: ['大小', '284 個 <code>#define</code>', '3488 行'] },
    ],
    caption: '兩份產物進入 C 檔的方式不同：Kconfig 是強制的，DTS 是用到才有。',
  })
  .conclude('devicetree.h 第一個 include 就是 devicetree_generated.h，編譯指令的 -I …/include/generated 讓它找得到；device.h 又 include devicetree.h，所以每個驅動都拿得到 DT 巨集。',
    { proof: '106 筆編譯指令都含 <code>-I~/zephyrproject/build/zephyr/include/generated</code>；第 3 回對 <code>uart_stellaris.c</code> 做 <code>-E -P</code> 的結果已經出現 <code>1073790976U</code>，證明它拿到了 <code>devicetree_generated.h</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓 console 找到 UART0 這個裝置', {
    goal: '<code>uart_console.c</code> 被編進來，而且它的 <code>uart_console_dev</code> 在編譯期就綁定到 UART0 的 <code>struct device</code>（連結後的位址是 <code>0x2124</code>）。',
    problem: 'console（接收 <code>printk</code> 的字、再送出去的程式）要把字元送到某一個 UART，但哪一個要看板子：<code>B1</code> 的板子檔用 <code>chosen { zephyr,console = &amp;uart0; }</code> 指定。' +
      '這一個檔案要同時用到兩份產物：<b>Kconfig 決定它要不要編</b>（<code>CONFIG_UART_CONSOLE</code>），<b>DTS 決定它用哪個裝置</b>（<code>zephyr,console</code>）。而裝置物件 <code>struct device</code> 是在 <code>uart_stellaris.c</code> 裡定義的，console 要能用一個名字引用到它。' })
  .code({
    file: UCC, fn: 'zephyr_library_sources_ifdef(CONFIG_UART_CONSOLE uart_console.c)', end: 'zephyr_library_sources_ifdef(CONFIG_UART_CONSOLE uart_console.c)',
    focus: { k: { has: 'zephyr_library_sources_ifdef(CONFIG_UART_CONSOLE uart_console.c)' } },
  })
  .code({
    file: UC, fn: '#include <zephyr/pm/device_runtime.h>', end: 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console));',
    focus: {
      mg: { has: '#ifdef CONFIG_UART_CONSOLE_MCUMGR' },
      get: { has: 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console));', refs: ['c-ch', 'c-dev'] },
    },
  })
  .p(`第一行是第 4 回的 Kconfig → CMake：<code>CONFIG_UART_CONSOLE=y</code>，檔案被加進建置。檔案裡的 <code>#ifdef CONFIG_UART_CONSOLE_MCUMGR</code> 則是 Kconfig → <code>autoconf.h</code>：<code>B1</code> 沒開，那行 include 被灰掉。` +
     `然後是 DTS：${r('c-ch', '<code>DT_CHOSEN(zephyr_console)</code>')} 拼出 <code>DT_CHOSEN_zephyr_console</code>，它被 <code>gen_defines.py</code> 定義成 UART0 的節點識別字。<code>DEVICE_DT_GET</code> 再把節點識別字變成裝置物件的名字：`,
     { cite: [DTH, '#define DT_CHOSEN(prop) DT_CAT(DT_CHOSEN_, prop)'] })
  .code({
    file: DEV, fn: '#if defined(LL_EXTENSION_BUILD) && defined(CONFIG_LLEXT_EXPORT_DEV_IDS_BY_HASH)', end: '#endif', near: 128,
    focus: { ord: { has: '#define Z_DEVICE_DT_DEV_ID(node_id) Z_DEVICE_DT_DEP_ORD(node_id)', refs: ['c-ord'] } },
  })
  .fig({
    type: 'chain', id: 'get',
    items: [
      { id: 'c-ch', fn: 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console))', file: 'uart_console.c', depth: 0 },
      { id: 'c-nd', fn: 'DT_N_S_soc_S_uart_4000c000', file: 'DT_CHOSEN_zephyr_console', depth: 1 },
      { id: 'c-ord', fn: 'dts_ord_ ## DT_N_S_soc_S_uart_4000c000_ORD → dts_ord_18', file: 'Z_DEVICE_DT_DEP_ORD', depth: 2 },
      { id: 'c-dev', fn: '&__device_dts_ord_18', file: 'DEVICE_NAME_GET', depth: 3, cls: 'hot', note: '由 uart_stellaris.c 的 DEVICE_DT_INST_DEFINE 定義' },
    ],
    caption: '和第 3 回直接展開成整數不同，DEVICE_DT_GET 展開成外部變數的位址 &__device_dts_ord_18，由連結器填入最終位址 0x2124。',
  })
  .p(`裝置物件的名字用的是第 2 回 edtlib 排的依賴序號：UART0 是 18 號，所以叫 ${r('c-dev', '<code>__device_dts_ord_18</code>')}。<code>uart_stellaris.c</code> 定義它時用同一套規則（第 3 回 <code>-E</code> 的結果裡就有 <code>struct device __device_dts_ord_18</code>），兩個檔案不必互相認識，連結器把名字對上。<code>uart_console_dev</code> 宣告成 <code>static const struct device *const</code>，指標本身也是常數，所以編譯器不另外讀這個變數，直接在 <code>console_out</code> 的常數池替這個位址留一格（一條 Thumb 指令放不下 32 位元常數，編譯器把它放在函式尾巴，用 <code>ldr rX, [pc, #…]</code> 讀進來）。連結後，這一格的內容就是 <code>0x2124</code>。`,
     { cite: [ORD, '#define DT_DEP_ORD(node_id) DT_CAT(node_id, _ORD)'] })
  .p('同樣是 DT 巨集，第 3 回的位址直接變成整數，這裡卻變成一個外部變數的位址，需要<b>重定位（relocation）</b>：編譯單一 <code>.c</code> 時還不知道外部變數最後排在哪個位址，編譯器先在 <code>.o</code> 留個空位與記號，等連結器排好所有檔案再把真正位址填進去。兩條路線的差別在「值在哪個階段才知道」：')
  .fig({
    type: 'table', id: 'route',
    title: '兩條 DT 展開路線',
    cols: ['階段', '<code>DT_INST_REG_ADDR(0)</code>', '<code>DEVICE_DT_GET(DT_CHOSEN(zephyr_console))</code>'],
    rows: [
      { cells: ['前處理後，編譯器看到的 C', '<code>1073790976U</code>：一個整數', '<code>&amp;__device_dts_ord_18</code>：一個外部變數的位址'] },
      { cells: ['編譯器寫進 <code>.o</code>', '<code>uart_stellaris.c.obj</code> 的 <code>dev_cfg_0</code> 位元組已經是 <code>00c00040</code>，沒有重定位', '<code>uart_console.c.obj</code> 只寫 <code>.word 0x00000000</code>，附一筆 <code>R_ARM_ABS32 __device_dts_ord_18</code> 重定位'] },
      { cells: ['連結器做的事', '不用改', '算出 <code>__device_dts_ord_18</code> 在 <code>0x2124</code>，填進那個 <code>.word</code>'], cls: 'hot' },
      { cells: ['執行期', '<code>ldr</code> 從 flash 的 <code>0x22c0</code> 讀出 <code>0x4000c000</code>', '<code>ldr</code> 從常數池讀出 <code>0x2124</code>'] },
    ],
    caption: '位址值在前處理就定了；裝置物件放在哪，要等連結器排好所有檔案才知道。兩者執行期都只是從 flash 讀一個常數，不查表。',
  })
  .aside('<code>Z_DEVICE_DT_DEV_ID</code> 只有在編可載入擴充（<code>LL_EXTENSION_BUILD</code>）且開了 <code>CONFIG_LLEXT_EXPORT_DEV_IDS_BY_HASH</code> 時才改用節點路徑的雜湊值。<code>B1</code> 兩者都沒有，用的是序號，所以第一個分支灰掉。',
     { kind: 'deep' })
  .conclude('CONFIG_UART_CONSOLE 讓 uart_console.c 被編，DT_CHOSEN(zephyr_console) 經 DEVICE_DT_GET 變成 &__device_dts_ord_18；連結後，console_out 裡這個位址是一個寫死的常數 0x2124。',
    { proof: '<code>nm</code>：<code>00002124 R __device_dts_ord_18</code>；<code>objdump -d</code> 的 <code>console_out</code>：<code>95e: ldr r5, [pc, #28]</code>，常數池 <code>97c: .word 0x00002124</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把一個字元送到 0x4000c000', {
    goal: '開機時印出的第一個字元 <code>*</code>，最後由一條 <code>str</code> 指令寫進位址 <code>0x4000c000</code>。',
    problem: '前面講的都是建置時的事：巨集變成數字，數字變成 flash 裡的常數。要確認整條路是真的通的，得在執行期看它：<code>printk</code> 交給 console，console 交給裝置 <code>0x2124</code>，裝置的 config 給出暫存器位址。' +
      '每一步拿到的值，都應該是前五回算好的那些常數，<b>沒有任何一步在執行期查表或解析</b>。' })
  .code({
    file: US, fn: 'static void uart_stellaris_poll_out(const struct device *dev,',
    focus: {
      cfg: { has: 'const struct uart_stellaris_config *config = dev->config;', refs: ['e-cfg'] },
      dr: { has: 'config->uart->dr = (uint32_t)c;', refs: ['e-dr'] },
    },
  })
  .p(`<code>dev</code> 是 <code>0x2124</code>，${r('e-cfg', '<code>dev-&gt;config</code>')} 是第 3 回那 8 個位元組 <code>uart_stellaris_dev_cfg_0</code>（<code>0x22c0</code>），<code>config-&gt;uart</code> 就是 <code>0x4000c000</code>。` +
     `<code>struct _uart</code> 的第一個欄位是資料暫存器 <code>dr</code>，偏移 0，所以 ${r('e-dr', '寫 <code>dr</code>')} 就是寫 <code>0x4000c000</code>。這個位址後面不是記憶體，是 UART0 的硬體：CPU 往這裡寫一個數，UART0 就把它當成一個字元送出去。編譯後只有 7 條指令：`)
  .fig({
    type: 'table', id: 'asm',
    cols: ['位址', '指令', '在做什麼', 'GDB 讀到'],
    rows: [
      { id: 'e-cfg', cells: ['<code>1d90</code>', '<code>ldr r3, [r0, #4]</code>', '讀 <code>dev-&gt;config</code>', '<code>0x22c0</code>'] },
      { id: 'e-u', cells: ['<code>1d92</code>', '<code>ldr r3, [r3, #0]</code>', '讀 <code>config-&gt;uart</code>', '<code>r3 = 0x4000c000</code>'] },
      { id: 'e-poll', cells: ['<code>1d94–1d98</code>', '<code>ldr</code> / <code>lsls</code> / <code>bpl</code>', '等傳送 FIFO 全空（<code>poll_tx_ready</code>）', '—'], cls: 'dim' },
      { id: 'e-dr', cells: ['<code>1d9a</code>', '<code>str r1, [r3, #0]</code>', '把字元寫進 <code>dr</code>', '<code>r1 = 0x2a</code>（<code>\'*\'</code>）'], cls: 'hot' },
      { id: 'e-ret', cells: ['<code>1d9c</code>', '<code>bx lr</code>', '返回呼叫者', '—'], cls: 'dim' },
    ],
    caption: '<code>poll_tx_ready</code> 被內聯進來了（編譯器把它的本體直接貼進呼叫處，不再呼叫）。整個函式沒有任何查表，所有位址都是從 flash 裡的常數一層一層讀出來的。',
  })
  .fig({
    type: 'table', id: 'life',
    title: '0x4000c000 在每個階段的樣子（由上往下是時間）',
    cols: ['階段', '它在哪裡', '誰做的'],
    rows: [
      { cells: ['設定階段', '<code>devicetree_generated.h</code> 的一行 <code>#define</code>', '<code>gen_defines.py</code>（第 3 回）'] },
      { cells: ['編譯期', '<code>uart_stellaris_dev_cfg_0</code> 的初值，一個整數', '前處理器展開巨集，編譯器寫進 <code>.o</code>'] },
      { cells: ['連結期', 'flash 的 <code>0x22c0</code>', '連結器決定結構放在哪裡'] },
      { id: 'l-run', cells: ['執行期', '先讀進 <code>r3</code>，再當成 <code>str</code> 的目的地', 'CPU 執行上面的 7 條指令'], cls: 'hot' },
      { cells: ['硬體', 'UART0 收到這次寫入，送出一個字元', 'UART0'] },
    ],
    caption: '前三列都在你的電腦上做完，板子上只剩最後兩列。',
  })
  .aside('第一個字元是 <code>*</code>，因為 <code>B1</code> 開了 <code>CONFIG_BOOT_BANNER</code>，開機會先 <code>printk</code> 一行 <code>*** Booting Zephyr OS build … ***</code>，之後 <code>main()</code> 才印 <code>Hello World!</code>。<code>uart_console_init</code> 把 <code>console_out</code> 同時裝成 printk 和 <b>stdout</b>（C 標準輸出的預設出口，例如 <code>printf</code> 送字元去的地方）的出口（<code>CONFIG_PRINTK</code>、<code>CONFIG_STDOUT_CONSOLE</code> 都是 y），所以兩者走同一條路。',
     { kind: 'deep' })
  .conclude('printk 的第一個字元經 console_out → uart_poll_out → uart_stellaris_poll_out，dev 是 0x2124，config 是 0x22c0，最後 str r1, [r3] 把 0x2a 寫進 0x4000c000。',
    { proof: 'GDB（<code>west build -d build -t debugserver</code>，另一個終端機用 GDB 開 <code>build/zephyr/zephyr.elf</code>，輸入 <code>target remote :1234</code>，斷點 <code>*0x1d9a</code>）：<code>uart_stellaris_poll_out (dev=0x2124 &lt;__device_dts_ord_18&gt;, c=42 \'*\')</code>；<code>r3(uart)=0x4000c000</code>；<code>dev-&gt;config=0x22c0</code>；<code>dev-&gt;name=uart@4000c000</code>；<code>x/2wx 0x22c0</code> → <code>0x4000c000 0x00b71b00</code>；呼叫鏈 <code>printk</code> → <code>vprintk</code> → <code>__l_vfprintf</code> → <code>console_out</code> → <code>uart_poll_out</code>',
      cite: [[UC, '__printk_hook_install(console_out);'], [US, 'return (config->uart->fr & UARTFR_TXFE);']] })

  // ── 5 ────────────────────────────────────────────────
  .section('把整條建置路徑串起來', {
    goal: '一張圖說清楚：從 <code>west build</code> 到 <code>0x4000c000</code>，每一份產物由誰產生、誰使用、在哪個階段消失。',
    problem: '六回下來出現了很多檔案：<code>zephyr.dts.pre</code>、<code>edt.pickle</code>、<code>Kconfig.dts</code>、<code>.config</code>、兩個 <code>.h</code>。它們大部分只活在設定階段，最後的 <code>zephyr.elf</code> 裡一個都不在。' +
      '要記住的是<b>它們之間的依賴順序</b>：這個順序決定了為什麼 DTS 要先跑、為什麼改 DTS 會讓 Kconfig 的值改變。' })
  .fig({
    type: 'flow', id: 'all',
    nodes: [
      { id: 'w-west', label: 'west build', sub: '第 1 回', kind: 'code', col: 0, row: 0 },
      { id: 'w-dts', label: '.dts + .dtsi', sub: 'dtlib · edtlib', kind: 'code', col: 1, row: 0 },
      { id: 'w-pk', label: 'edt.pickle', sub: '第 2 回', kind: 'mem', col: 2, row: 0 },
      { id: 'w-dth', label: 'DT 巨集 .h', sub: '第 3 回', kind: 'mem', col: 3, row: 0 },
      { id: 'w-frag', label: 'Kconfig 片段', sub: 'defconfig · prj', kind: 'code', col: 1, row: 1 },
      { id: 'w-kc', label: 'kconfiglib', sub: '第 5 回', kind: 'code', col: 2, row: 1 },
      { id: 'w-ac', label: 'autoconf.h', sub: '.config · 第 4 回', kind: 'mem', col: 3, row: 1 },
      { id: 'w-cc', label: 'gcc × 106', sub: '第 6 回', kind: 'code', col: 4, row: 1 },
      { id: 'w-elf', label: 'zephyr.elf', sub: '→ 0x4000c000', kind: 'ok', col: 4, row: 2 },
    ],
    edges: [
      { from: 'w-west', to: 'w-dts', kind: 'call' },
      { from: 'w-dts', to: 'w-pk', kind: 'data' },
      { from: 'w-pk', to: 'w-dth', kind: 'data' },
      { from: 'w-pk', to: 'w-kc', kind: 'data', label: 'DT_HAS_*' },
      { from: 'w-frag', to: 'w-kc', kind: 'data' },
      { from: 'w-kc', to: 'w-ac', kind: 'data' },
      { from: 'w-dth', to: 'w-cc', kind: 'data', route: 'hv' },
      { from: 'w-ac', to: 'w-cc', kind: 'data' },
      { from: 'w-cc', to: 'w-elf', kind: 'data' },
    ],
    caption: 'DT 巨集 .h 指 devicetree_generated.h。兩份標頭檔分別經由 -I 和 -imacros 進入編譯。edt.pickle 同時餵給 C 巨集和 Kconfig，所以它必須最先產生。',
  })
  .p(`從 ${r('w-west', '<code>west build</code>')} 出發，設定階段先造出 ${r('w-pk', '<code>edt.pickle</code>')}，再分流產生 ${r('w-dth', '<code>devicetree_generated.h</code>')} 與 ${r('w-ac', '<code>autoconf.h</code>')}，最後在 ${r('w-cc', '106 次 gcc 編譯')} 匯入成 ${r('w-elf', '<code>zephyr.elf</code>')}。燒進 flash 的內容裡，沒有 DTS 檔、沒有 Kconfig 檔、也沒有 pickle（<code>zephyr.elf</code> 的符號表另外列了 284 個 <code>CONFIG_*</code> 的值，但符號表不會燒進 flash）。留下來的是被編譯器「烤」進去的常數：<code>0x22c0</code> 的 <code>{0x4000c000, 12000000}</code>、<code>console_out</code> 常數池裡的 <code>0x2124</code>、以及因為 <code>CONFIG_UART_STELLARIS=y</code> 才存在的 <code>uart_stellaris_poll_out</code> 這 7 條指令。`)
  .conclude('Zephyr 的建置在 CMake 設定階段把硬體描述和功能選擇都算成常數：DTS 先變成 edt.pickle，再分流成 DT 巨集和 Kconfig 的依賴；最後 hello_world 的輸出走的每一步都是建置時決定好的。',
    { proof: '<code>west build -d build -t run</code> 的 QEMU 輸出：<code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code>、<code>Hello World! qemu_cortex_m3/ti_lm3s6965</code>' })

  .verify('<ol>' +
    '<li><code>-imacros …/autoconf.h</code> 出現在 106/106 條編譯指令；<code>-I …/include/generated</code> 也是 106/106：兩份產物都進得了每個 .c。</li>' +
    '<li><code>uart_console.c</code> 在 <code>compile_commands.json</code> 裡（<code>CONFIG_UART_CONSOLE=y</code>）；<code>DT_CHOSEN_zephyr_console</code> → <code>DT_N_S_soc_S_uart_4000c000</code>。</li>' +
    '<li><code>nm</code>：<code>__device_dts_ord_18</code> 在 <code>0x2124</code>；<code>console_out</code> 的常數池是 <code>0x00002124</code>：裝置引用在建置時就決定了（編譯器留記號，連結器填位址）。</li>' +
    '<li>GDB 在 <code>uart_stellaris_poll_out</code> 的 <code>str</code>：<code>dev=0x2124</code>、<code>config=0x22c0</code>、<code>r3=0x4000c000</code>、<code>r1=0x2a</code>：第一個字元寫進 UART0 的資料暫存器。</li>' +
    '<li>QEMU 印出 <code>*** Booting Zephyr OS build …</code> 和 <code>Hello World! qemu_cortex_m3/ti_lm3s6965</code>。</li></ol>')
  .emit();
