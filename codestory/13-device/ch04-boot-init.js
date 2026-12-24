// 第 4 回：開機時照清單初始化
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: '/Users/robert/zephyrproject',
                      config: '/Users/robert/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const H = 'zephyr/include/zephyr/device.h';
const K = 'zephyr/kernel/init.c';
const DC = 'zephyr/kernel/device.c';
const SOC = 'zephyr/soc/ti/lm3s6965/soc_config.c';
const C = 'zephyr/drivers/console/uart_console.c';
const LD = 'zephyr/include/zephyr/linker/linker-defs.h';

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回看到，裝置表和開機清單都在 Flash，state 和 data 在 RAM。清單項目已經依階段和優先級排好。現在核心要照著走一遍。')
  .section('照清單一筆一筆叫', {
    goal: '知道核心用一個迴圈叫起所有初始化函式。',
    problem: '清單是一段陣列。每一筆可能是一般函式（<code>init_fn</code>），也可能是一個裝置（<code>dev</code>）。核心要分辨這兩種，並且只跑目前這一階段的部分。' })
  .p('核心開機時在固定的幾個地方呼叫 <code>z_sys_init_run_level(階段)</code>。這個函式這樣走：')
  .code({
    file: K, fn: 'static void z_sys_init_run_level(enum init_level level)',
    focus: {
      loop: { has: 'for (entry = levels[level]; entry < levels[level+1]; entry++) {', refs: ['l-a', 'l-b'] },
      isd: { has: 'if (dev != NULL) {', refs: ['l-c'] },
      call: { has: 'result = do_device_init(dev);', refs: ['l-c'] },
      fn: { has: 'result = entry->init_fn();', refs: ['l-d'] },
    },
  })
  .p(`迴圈的起點是這一階段的開頭符號，終點是下一階段的開頭。${r('l-c', '裝置項目')}交給 <code>do_device_init</code>，${r('l-d', '一般項目')}直接呼叫 <code>init_fn</code>。<code>DEVICE_FLAG_INIT_DEFERRED</code> 的裝置先跳過，本 build 的 UART 沒有這個旗標。`)
  .fig({
    type: 'flow', id: 'l', title: 'PRE_KERNEL_1 走清單',
    nodes: [
      { id: 'l-a', label: '下一筆 entry', sub: '陣列往後走', kind: 'mem', col: 0, row: 0, span: 2 },
      { id: 'l-b', label: 'dev 是 NULL 嗎', kind: 'note', col: 0, row: 1, span: 2 },
      { id: 'l-c', label: 'do_device_init', sub: '不是 NULL', kind: 'code', col: 0, row: 2 },
      { id: 'l-d', label: 'entry->init_fn', sub: '是 NULL', kind: 'code', col: 1, row: 2 },
    ],
    edges: [ { from: 'l-a', to: 'l-b', kind: 'call' }, { from: 'l-b', to: 'l-c', kind: 'call' }, { from: 'l-b', to: 'l-d', kind: 'call' } ],
  })
  .conclude('z_sys_init_run_level 走完一個階段的清單：裝置項目交給 do_device_init，其他項目直接呼叫函式。',
    { proof: 'GDB 中斷點依序停在三次 <code>uart_stellaris_init(dev)</code>，<code>dev->name</code> 是 <code>4000c000</code>、<code>4000d000</code>、<code>4000e000</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('把成功或失敗記下來', {
    goal: '知道初始化的結果寫在 <code>state</code>，之後可以查。',
    problem: '初始化可能失敗，例如硬體沒接好。呼叫者之後需要知道能不能用。這個結果要存在可寫的 RAM，就是 state。' })
  .code({
    file: DC, fn: 'int do_device_init(const struct device *dev)',
    skip: [['/* device\'s init function should return:', '*/'], ['/* handle error value overflow', '*/'], ['/* Always record the result', '*/'], ['/* A failed init leaves', '*/']],
    focus: {
      call: { has: 'rc = dev->ops.init(dev);', refs: ['s-i'] },
      res: { has: 'dev->state->init_res = rc;', refs: ['s-r'] },
      ok: { has: 'dev->state->initialized = true;', refs: ['s-o'] },
    },
  })
  .p(`${r('s-i', 'ops.init')} 是上一回表裡的那個函式。回傳 0 表示成功，負數是錯誤碼。<code>init_res</code> 存<b>正</b>的錯誤碼，只有成功時 ${r('s-o', 'initialized')} 才設成 <code>true</code>。`)
  .p('要查結果就呼叫 <code>device_is_ready</code>，它只讀這個布林值：')
  .code({
    file: H, fn: 'static inline bool z_impl_device_is_ready(const struct device *dev)',
    focus: { n: { has: 'if (dev == NULL) {', refs: ['s-o'] }, i: { has: 'return dev->state->initialized;', refs: ['s-o'] } },
  })
  .fig({
    type: 'struct', id: 's', title: 'UART0 的 state 前後',
    structs: [
      { name: '初始化前', fields: [
        { id: 's-r0', name: 'init_res', val: '0' },
        { id: 's-o0', name: 'initialized', val: 'false' },
      ] },
      { name: '初始化後', fields: [
        { id: 's-r', name: 'init_res', val: '0', note: '沒有錯誤' },
        { id: 's-o', name: 'initialized', val: 'true', cls: 'hot' },
      ] },
      { name: 'ops.init 回傳 0', fields: [ { id: 's-i', name: '來源', val: 'uart_stellaris_init' } ] },
    ],
  })
  .conclude('do_device_init 把錯誤碼存進 state->init_res，成功才把 initialized 設成 true；device_is_ready 只讀它。',
    { proof: 'GDB：開機時 <code>initialized=0</code>，第二個 UART 進 init 前 UART0 已經是 1，console init 時 <code>init_res=0</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('看清楚實際跑出來的順序', {
    goal: '知道 PRE_KERNEL_1 裡與 UART 有關的 5 筆實際順序。',
    problem: '驅動彼此有相依。console 要用 UART，所以 UART 要先好。順序靠清單排序，但排序依據的是字串，不是人想的意義。要實際看一次。' })
  .p('SoC（晶片本身）的程式裡還有一個一般清單項目，負責打開三個 UART 的<b>時脈</b>（給硬體的節拍訊號，沒打開硬體就不運作）：')
  .code({
    file: SOC, fn: 'static int uart_stellaris_init(void)', title: 'SoC 的時脈開啟函式（和 driver 的函式同名）',
    focus: { a: { has: 'RCGC1 |= RCGC1_UART0_EN;', refs: ['o-4'] } },
  })
  .code({
    file: SOC, fn: 'SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, CONFIG_KERNEL_INIT_PRIORITY_DEVICE);', end: 'SYS_INIT(uart_stellaris_init,',
    focus: { p: { has: 'SYS_INIT(uart_stellaris_init, PRE_KERNEL_1, CONFIG_KERNEL_INIT_PRIORITY_DEVICE);', refs: ['o-4'] } },
  })
  .p('它的優先級是 <code>CONFIG_KERNEL_INIT_PRIORITY_DEVICE</code>，也是 50。<code>SYS_INIT</code> 的子順序固定是 <code>0</code>，裝置的子順序是 <code>00018</code> 這種 5 位數。linker 比的是字串：',
     { cite: [['build/zephyr/.config', 'CONFIG_KERNEL_INIT_PRIORITY_DEVICE=50'], [LD, 'KEEP(*(SORT(.z_##object##_##level##_P_??_*)));']] })
  .fig({
    type: 'table', id: 'o', title: '清單前 5 筆（位址由低到高）',
    cols: ['順位', '分區名稱結尾', '做什麼'],
    rows: [
      { id: 'o-1', cells: ['1', '<code>50_SUB_00018_</code>', 'UART0 裝置初始化'] },
      { id: 'o-2', cells: ['2', '<code>50_SUB_00019_</code>', 'UART1 裝置初始化'] },
      { id: 'o-3', cells: ['3', '<code>50_SUB_00022_</code>', 'UART2 裝置初始化'] },
      { id: 'o-4', cells: ['4', '<code>50_SUB_0_</code>', '打開 UART 時脈'], cls: 'hot' },
      { id: 'o-5', cells: ['5', '<code>60_SUB_0_</code>', '掛上 console'] },
    ],
    caption: '字串比較逐字進行。「00…」和「0_」第二個字元是 0 和底線，0 的字碼比底線小，所以 00018 排在 0 前面。',
  })
  .p(`結果是：${r('o-4', '時脈')}在三個 UART 初始化<b>之後</b>才打開。QEMU 照樣能印字。`)
  .aside('<p>實體的 LM3S6965 板子上，在時脈關著時寫 UART 暫存器會發生什麼事，未確認。確認方法：查晶片 datasheet 的 RCGC1 段落，或在實體板上用除錯器停在 <code>uart_stellaris_init</code> 觀察是否出現 fault。</p>', { kind: 'warn', title: '模擬器和實體板不一定相同' })
  .conclude('實際順序是三個 UART 先初始化，SoC 的時脈開啟排第 4，console 第 5；順序由分區名稱的字串決定。',
    { proof: 'GDB：三次 driver init 之後，SoC 函式進入時 <code>RCGC1=0x0</code>，返回後 <code>0x7</code>（<code>verify/ch13-init.gdb</code>）' })

  .section('讓 printf 有地方送字', {
    goal: '知道 console 掛上之前，字元沒有地方去；掛上之後送到 UART0。',
    problem: '<code>printk</code> 只負責把文字組好，然後一個字元一個字元交給一個「函式指標」。開機時它指向一個什麼都不做的函式，要有人換掉。' })
  .code({
    file: C, fn: 'static int uart_console_init(void)',
    focus: { r: { has: 'if (!device_is_ready(uart_console_dev)) {', refs: ['h-b'] }, h: { has: 'uart_console_hook_install();', refs: ['h-c'] } },
  })
  .p(`先${r('h-b', '檢查 UART 是否就緒')}，不就緒就回傳 <code>-ENODEV</code>，否則${r('h-c', '安裝 hook')}：`)
  .code({
    file: C, fn: 'static void uart_console_hook_install(void)',
    focus: { p: { has: '__printk_hook_install(console_out);', refs: ['h-c'] }, o: { has: '__stdout_hook_install(console_out);', refs: ['h-c'] } },
  })
  .p('<code>printk</code> 和標準函式庫的 <code>printf</code> 各有一個指標，兩個都指向 <code>console_out</code>。註冊在清單上的優先級是 60，所以排在 UART 後面。',
     { cite: [C, 'SYS_INIT(uart_console_init, PRE_KERNEL_1, CONFIG_CONSOLE_INIT_PRIORITY);'] })
  .fig({
    type: 'table', id: 'h', title: 'printk 的輸出指標',
    cols: ['時間點', '指向'],
    rows: [
      { id: 'h-a', cells: ['剛進 <code>z_cstart</code>', '<code>arch_printk_char_out</code>（什麼都不做）'] },
      { id: 'h-b', cells: ['檢查 UART 就緒', '沒改'] },
      { id: 'h-c', cells: ['<code>main</code> 開始時', '<code>console_out</code>'], cls: 'hot' },
    ],
  })
  .conclude('console 在優先級 60 確認 UART 就緒後，把 console_out 掛成 printk 和 printf 的輸出函式。',
    { proof: 'GDB：<code>z_cstart</code> 時 <code>_char_out is weak=1</code>，<code>main</code> 時 <code>_char_out is console_out=1</code>（<code>verify/ch13-init.gdb</code>）' })

  .verify('<p><code>verify/run.sh ch13-init</code> 在 <code>B1</code> 依序停在每一步：</p>',
    { fig: {
      type: 'table', id: 'v', cols: ['步驟', 'initialized(UART0)', 'RCGC1'],
      rows: [
        { cells: ['進入 z_cstart', '0', '—'] },
        { cells: ['UART1、UART2 init', '1', '—'] },
        { cells: ['SoC 開時脈', '1', '0x0 → 0x7'], cls: 'hot' },
        { cells: ['console init', '1', '—'] },
      ],
    } })
  .next('裝置都好了。最後一回看呼叫 <code>uart_poll_out</code> 時，程式怎麼在不認識 driver 的情況下找到正確的函式。')
  .emit();
