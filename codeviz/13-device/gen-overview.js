// overview：B1 的 hello_world 印出第一個字元 'H'。所有步驟為 narr；數值是 GDB 實測（verify/ch13-poll、ch13-struct）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch13 總覽：printf 的第一個字元走到 UART',
  gist: '呼叫端拿著裝置的索引卡查函式表，跳進 driver；driver 再從卡上找到暫存器位址，等硬體有空就寫進去。',
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build/zephyr/.config 灰化；沒有開 CONFIG_USERSPACE',
  scale: '不是玩具規模：方框上的位址和暫存器值是在 QEMU 上用 GDB 讀到的真實值。',
  notes: [
    '數值來源：verify/ch13-poll.expected 與 verify/ch13-struct.expected，可以用 verify/run.sh 重跑。',
    'r2、r3 的值來自三個 ldr 指令執行後的讀數。「序列線」框是示意。',
    '只走第一個字元；換行字元前多送的 \\r 不走。不涵蓋中斷模式（本 build 沒開）。',
    '文字詳解見 codestory/13-device/ 第 1～5 回。',
  ],
});

const MAIN = 'zephyr/samples/hello_world/src/main.c', STDIO = 'zephyr/lib/libc/picolibc/stdio.c';
const CON = 'zephyr/drivers/console/uart_console.c', U = 'zephyr/include/zephyr/drivers/uart/uart_internal.h';
const D = 'zephyr/drivers/serial/uart_stellaris.c';
T.fn('main', { file: MAIN, name: 'main()', start: 9 })
 .fn('fputc', { file: STDIO, name: 'z_impl_zephyr_fputc()', start: 11 })
 .fn('con', { file: CON, name: 'console_out()', start: 80, end: 115 })
 .fn('api', { file: U, name: 'z_impl_uart_poll_out()', start: 182 })
 .fn('rdy', { file: D, name: 'poll_tx_ready()', start: 249 })
 .fn('out', { file: D, name: 'uart_stellaris_poll_out()', start: 288 });
T.anchors({
  'main.p': ['main', 11, 'printf("Hello World! %s\\n", CONFIG_BOARD_TARGET);'],
  'fputc.h': ['fputc', 13, '(*_stdout_hook)(a);'],
  'con.out': ['con', 102, 'uart_poll_out(uart_console_dev, c);'],
  'api.call': ['api', 184, 'DEVICE_API_GET(uart, dev)->poll_out(dev, out_char);'],
  'out.cfg': ['out', 291, 'const struct uart_stellaris_config *config = dev->config;'],
  'out.wait': ['out', 293, 'while (!poll_tx_ready(dev)) {'],
  'rdy.fr': ['rdy', 253, 'return (config->uart->fr & UARTFR_TXFE);'],
  'out.dr': ['out', 297, 'config->uart->dr = (uint32_t)c;'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰讀了哪一格', layout: LAYOUT,
  legend: '虛線外框 = 這一步讀取，實線外框 = 寫入。數值是 GDB 在 B1 上讀到的值。' });

const v = {
  app: '—', con: '—', drv: '—', line: '—',
  'dev.name': 'uart@4000c000', 'dev.config': '0x22c0', 'dev.api': '0x2298', 'dev.data': '0x20000024',
  'api.in': '0x1d7b', 'api.out': '0x1d91', 'cfg.uart': '0x4000c000', 'cfg.clk': '12000000',
  'cpu.r0': '—', 'cpu.r1': '—', 'cpu.r2': '—', 'cpu.r3': '—', 'uart.dr': '—', 'uart.fr': '0x90',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = (o.w || []).includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 文字變成一個個字元');
st('main.p', '<code>main</code> 呼叫 <code>printf</code>。C 函式庫把格式字串展開，一次處理一個字元。第一個是 <code>H</code>。', {
  short: 'main 呼叫 printf', simple: '程式想印一句話，先拆成一個個字元。',
  set: { app: "'H' (0x48)" }, focus: ['app'],
});
st('fputc.h', '每個字元交給一個函式指標 <code>_stdout_hook</code>。開機時 console 把它指向 <code>console_out</code>（第 4 回）。', {
  short: '交給 hook', simple: '每個字元交給開機時掛好的那個函式。',
  set: { con: "c = 'H'" }, active: ['a-c'], focus: ['con'],
  deep: 'GDB 的 backtrace：<code>console_out</code> ← <code>z_impl_zephyr_fputc</code> ← <code>picolibc_put</code> ← <code>printf</code> ← <code>main</code>。',
});
T.phase('② 透過函式表跳進 driver');
st('con.out', '<code>console_out</code> 呼叫 <code>uart_poll_out(uart_console_dev, c)</code>。它只帶兩樣東西：UART0 的 <code>struct device</code> 位址和字元。', {
  short: 'console 呼叫 API', simple: '帶著裝置的索引卡和字元去呼叫通用的送字函式。',
  set: { 'cpu.r0': '0x2124', 'cpu.r1': "'H'" }, w: ['cpu.r0', 'cpu.r1'], focus: ['dev', 'cpu.r0'],
  deep: '<code>uart_console_dev</code> 在編譯時就是 <code>&amp;__device_dts_ord_18</code>（<code>0x2124</code>）。',
  cite: [CON, 'DEVICE_DT_GET(DT_CHOSEN(zephyr_console));'],
});
st('api.call', '這個函式沒有任何判斷：讀 <code>dev->api</code>，再讀表裡的 <code>poll_out</code>，直接跳過去。編譯器把它塞進 <code>console_out</code> 裡。', {
  short: '查表跳轉', simple: '看索引卡上寫的函式表，跳到表裡那個送字的函式。',
  set: { drv: 'uart_stellaris_poll_out' }, r: ['dev.api', 'api.out'], active: ['c-dev', 'c-api'], focus: ['api.out'],
  ask: '板子上有三個 UART，程式在這裡怎麼知道要呼叫哪一個函式？',
  answer: '不需要知道。它只跳到 <code>dev->api->poll_out</code>。換成別種 driver 的 <code>dev</code>，同一行就跳到別的函式（連載第 5 回）。',
  deep: '表裡的 <code>0x1d91</code> 就是 <code>uart_stellaris_poll_out</code>（位址最低位 1 表示 Thumb 指令）。反組譯：<code>ldr r3, [r5, #8]</code>、<code>ldr r3, [r3, #4]</code>、<code>blx r3</code>。',
});
T.phase('③ driver 找到暫存器');
st('out.cfg', 'driver 從 <code>dev->config</code> 取得這個 UART 專屬的設定。<code>config->uart</code> 是暫存器區的起點。', {
  short: '讀 config', simple: '從卡上找到這一個硬體的設定，裡面記著它住在哪個位址。',
  set: { 'cpu.r3': '0x22c0' }, w: ['cpu.r3'], r: ['dev.config', 'cfg.uart'], active: ['d-cfg'], focus: ['cfg'],
});
st('out.wait', '進入等待迴圈：硬體還在送上一個字元時，不能寫新的。', {
  short: '等硬體有空', simple: '硬體忙的時候，原地等。',
  set: { 'cpu.r3': '0x4000c000' }, w: ['cpu.r3'], r: ['cfg.uart'], focus: ['drv'],
});
st('rdy.fr', '<code>poll_tx_ready</code> 讀 <code>FR</code>（偏移 <code>0x18</code>）的 bit 7（<code>TXFE</code>）。讀到 <code>0x90</code>，bit 7 是 1，可以送。', {
  short: '讀 FR', simple: '看狀態暫存器的一個位元：可以送了。',
  set: { 'cpu.r2': '0x90' }, w: ['cpu.r2'], r: ['uart.fr'], active: ['d-fr'], focus: ['uart.fr'],
  deep: '反組譯：<code>ldr r2, [r3, #24]</code>、<code>lsls r2, r2, #24</code>、<code>bpl</code> 往回跳。左移 24 位把 bit 7 移到符號位。',
  cite: [D, '#define UARTFR_TXFE 0x00000080'],
  ask: 'FR 讀到 0x90，迴圈會繼續轉嗎？',
  answer: '不會。<code>0x90</code> = <code>0x80 | 0x10</code>，bit 7（<code>TXFE</code>）是 1，<code>!poll_tx_ready</code> 為假，離開迴圈。',
});
st('out.dr', '把字元寫進 <code>DR</code>。硬體接手，從序列線送出。函式返回，<code>printf</code> 接著處理下一個字元。', {
  short: '寫 DR', simple: '把字元放進資料暫存器，硬體自己送出去。',
  set: { 'uart.dr': "'H'", line: 'H' }, w: ['uart.dr'], r: ['cpu.r1'], active: ['d-dr', 'u-l'], focus: ['uart.dr'],
});
T.emit(__dirname + '/overview.html');
