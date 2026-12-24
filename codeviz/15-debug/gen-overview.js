// overview：B6 上一次除以 0 一路走到 coredump 和停機。所有步驟為 narr；數值是 GDB 與序列埠實測（verify/ch15-fatal）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch15 當機總覽：一次除以 0 到 coredump',
  gist: '晶片一算錯就自己停下手邊工作，核心記下原因、把現場印出來，然後停住。',
  lanes: ['crasher', 'ARM fault 層', '通用核心'],
  variant: 'B6：qemu_cortex_m3 / 本 repo 的 apps/debug，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-debug/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的值是在 QEMU 上用 GDB 或序列埠讀到的真實值。',
  notes: [
    '數值來源：verify/ch15-fatal.expected，可以用 verify/run.sh ch15-fatal 重跑。位址在重新 build 後可能不同。',
    '不涵蓋：stack sentinel 的路徑（連載第 3 回）、多核、flash 或 UDP 後端。',
    '文字詳解見 codestory/15-debug/ 第 5、6 回。',
  ],
});

const APP = 'apps/debug/src/main.c', FAULT = 'zephyr/arch/arm/core/cortex_m/fault.c', AF = 'zephyr/arch/arm/core/fatal.c';
const FAT = 'zephyr/kernel/fatal.c', CD = 'zephyr/subsys/debug/coredump/coredump_core.c', LOG = 'zephyr/subsys/debug/coredump/coredump_backend_logging.c';
T.fn('avg', { file: APP, name: 'average()', start: 76 })
 .fn('arm', { file: FAULT, name: 'z_arm_fault()', start: 1106 })
 .fn('usage', { file: FAULT, name: 'usage_fault()', start: 501 })
 .fn('afat', { file: AF, name: 'z_arm_fatal_error()', start: 95 })
 .fn('fat', { file: FAT, name: 'z_fatal_error()', start: 103 })
 .fn('cd', { file: CD, name: 'coredump()', start: 380 })
 .fn('dt', { file: CD, name: 'dump_thread()', start: 183 })
 .fn('log', { file: LOG, name: 'coredump_logging_backend_buffer_output()', start: 47 })
 .fn('halt', { file: FAT, name: 'arch_system_halt()', start: 23 });
T.anchors({
  'avg.div': ['avg', 78, 'return total / count;'],
  'arm.esf': ['arm', 1132, 'esf = get_esf(msp, psp, exc_return, &nested_exc, &context);'],
  'usage.div': ['usage', 509, 'reason = K_ERR_ARM_USAGE_DIV_0;'],
  'afat.go': ['afat', 116, 'z_fatal_error(reason, esf);'],
  'fat.lock': ['fat', 109, 'unsigned int key = arch_irq_lock();'],
  'fat.cd': ['fat', 154, 'coredump(reason, esf, thread);'],
  'cd.hdr': ['cd', 416, 'dump_header(reason);'],
  'cd.arch': ['cd', 419, 'arch_coredump_info_dump(esf);'],
  'dt.mem': ['dt', 203, 'coredump_memory_dump(start_addr, end_addr);'],
  'log.hex': ['log', 76, 'LOG_ERR(COREDUMP_PREFIX_STR "%s", log_buf);'],
  'fat.h': ['fat', 157, 'k_sys_fatal_error_handler(reason, esf);'],
  'halt.loop': ['halt', 32, 'for (;;) {'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰把什麼交給誰', layout: LAYOUT,
  legend: '方框上的值是在 B6 上實測的值。實線外框 = 這一步寫入，虛線 = 讀取。' });

const v = {
  app: 'total=0xcafe count=0', 'cpu.ipsr': '0', 'cpu.cfsr': '0', 'cpu.bp': '0x0', 'esf.r0': '—', 'esf.r1': '—', 'esf.pc': '—',
  fault: '—', fatal: '—', hdl: '—', 'ram.th': '4 × 208 B', 'ram.st': '2560 B', 'ram.irq': '2048 B', cd: '—', uart: '—', pc: '—',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, link: o.link, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 出事');
st('avg.div', '<code>crasher</code> 執行緒走到 <code>average</code> 裡的除法。<code>count</code> 是 0。', {
  short: '除以 0', simple: '程式要做一次不可能的除法。', focus: ['app'], active: ['div'],
  deep: 'Zephyr 開機時設定 <code>SCB_CCR_DIV_0_TRP_Msk</code>，除以 0 才會報錯。',
  cite: [['zephyr/arch/arm/core/cortex_m/fault.c', 'SCB->CCR |= SCB_CCR_DIV_0_TRP_Msk;']],
});
st('arm.esf', 'CPU 進入 usage fault，硬體先把暫存器推進 crasher 的堆疊。<code>z_arm_fault</code> 找到這疊資料，稱為 exception stack frame。', {
  short: '硬體存現場', lane: 1, simple: '晶片自己把手上的數字存好，再跳去處理錯誤的程式。',
  set: { 'cpu.ipsr': '6', 'cpu.cfsr': '0x02000000', 'esf.r0': '0xcafe', 'esf.r1': '0x0', 'esf.pc': '&average', fault: 'z_arm_fault' },
  active: ['push', 'exc'], focus: ['esf'],
  deep: 'GDB：<code>ipsr=6</code>、<code>cfsr=0x02000000</code>（硬體在出事當下設好「除以 0」位元）、<code>exc_return=0xfffffffd</code>。<code>r0</code> 是第一個參數 <code>total</code>，<code>r1</code> 是 <code>count</code>。',
  ask: '現場存在哪一個堆疊：crasher 自己的，還是中斷用的？',
  answer: 'crasher 自己的。出事時 CPU 正在跑執行緒，硬體推進目前的堆疊（PSP）。處理程式本身才換用中斷堆疊。',
});
st('usage.div', '<code>usage_fault</code> 讀 <code>CFSR</code>，看到除以 0 的位元，把原因設成 <code>K_ERR_ARM_USAGE_DIV_0</code>。', {
  short: '翻成代號 30', lane: 1, simple: '把晶片的訊號翻成一個大家看得懂的編號。',
  set: { fault: '原因 30' }, r: ['cpu.cfsr'], active: ['rd'], focus: ['cpu.cfsr'],
  deep: '架構專屬代號從 <code>K_ERR_ARCH_START</code>（16）開始。',
  cite: [['zephyr/include/zephyr/fatal_types.h', 'K_ERR_ARCH_START = 16']],
});
st('afat.go', 'ARM 層印出暫存器，把原因和現場交給通用的 <code>z_fatal_error</code>。', {
  short: '交給通用核心', lane: 1, simple: '處理晶片細節的部分做完了，交給不分晶片的部分。',
  set: { fatal: 'reason=30', 'cpu.cfsr': '0' }, active: ['c1'], focus: ['fatal'],
  deep: '<code>usage_fault</code> 返回前把 <code>CFSR</code> 的旗標清掉，所以暫存器回到 0。序列埠印出的 <code>CFSR: 0x02000000</code> 是清掉之前存下的副本。',
  cite: [['zephyr/arch/arm/core/cortex_m/fault.c', 'SCB->CFSR |= SCB_CFSR_USGFAULTSR_Msk;']],
});

T.phase('② 記錄');
st('fat.lock', '<code>z_fatal_error</code> 第一件事是擋住中斷，接著印出原因和目前的執行緒。', {
  short: '先擋中斷', lane: 2, simple: '記錄現場之前，不准任何人插手。',
  set: { 'cpu.bp': '0x20', fatal: '印出訊息' }, focus: ['cpu.bp'],
  deep: '序列埠印出 <code>ZEPHYR FATAL ERROR 30: Unknown error</code>。通用核心只認得 0 到 4 的名字。',
  cite: [['zephyr/kernel/fatal.c', 'return "Unknown error";']],
});
st('fat.cd', '在決定系統命運之前，先呼叫 <code>coredump()</code>。', {
  short: '呼叫 coredump', lane: 2, simple: '停下來之前，先把現場拍下來。',
  set: { cd: '開始' }, active: ['c2'], focus: ['cd'],
});
st('cd.hdr', '先送標頭：字元 <code>ZE</code>、版本、CPU 種類、指標大小和原因。', {
  short: '送標頭', lane: 2, simple: '第一行寫明這是什麼、為什麼出事。',
  set: { uart: '#CD:5a45…1e000000' }, active: ['out'], focus: ['uart'],
  deep: '最後四個 byte <code>1e 00 00 00</code> 就是 30，低位在前。',
});
st('cd.arch', '再送暫存器。堆疊指標填的是出事前的值，不是現場那疊資料的起點。', {
  short: '送暫存器', lane: 2, simple: '把晶片手上的數字抄下來。',
  set: { cd: '暫存器段 76 B', uart: '#CD:41…feca0000…' }, r: ['esf.r0', 'esf.pc'], active: ['out'], focus: ['uart', 'esf'],
  deep: 'GDB：<code>z_arm_coredump_fault_sp</code> 比硬體推入的位置高 32 byte，正好是 8 個暫存器。',
  cite: [['zephyr/arch/arm/include/cortex_m/exception.h', 'z_arm_coredump_fault_sp += sizeof(esf->basic);']],
});
st('dt.mem', '最後送記憶體：4 個執行緒各送結構和堆疊，再加中斷堆疊。全域變數不送。', {
  short: '送記憶體', lane: 2, simple: '只抄看懂現場用得到的那幾塊記憶體。',
  set: { cd: '9 段記憶體' }, r: ['ram.th', 'ram.st', 'ram.irq'], active: ['mr', 'out'], focus: ['ram'],
  deep: '<code>CONFIG_DEBUG_COREDUMP_MEMORY_DUMP_THREADS</code>。整份轉回二進位後是 5957 byte。',
  ask: '之後在 GDB 裡查全域變數 dbg_sem，查得到嗎？',
  answer: '查不到。送出的 9 段裡沒有它，GDB 回報 Cannot access memory。',
});
st('log.hex', 'logging 後端把每個 byte 印成兩個十六進位字元，一行 32 byte，行首加 <code>#CD:</code>。', {
  short: '印成文字', lane: 2, simple: '用一般文字送出去，任何終端機都收得到。',
  set: { uart: '#CD:BEGIN# … END#' }, active: ['out'], focus: ['uart'],
});

T.phase('③ 結局');
st('fat.h', 'coredump 完成後呼叫處理函式。<code>B6</code> 用預設版本。', {
  short: '交給處理函式', lane: 2, simple: '最後問一聲：系統要怎麼辦？',
  set: { cd: '完成', hdl: 'k_sys_fatal_error_handler' }, active: ['c3'], focus: ['hdl'],
});
st('halt.loop', '預設版本印出 <code>Halting system</code>，關中斷後在空迴圈裡停住。之後在電腦上用序列埠紀錄和 <code>zephyr.elf</code> 重看現場。', {
  short: '停機', lane: 2, simple: '晶片停住不動，現場已經帶走，可以在電腦上慢慢看。',
  set: { hdl: 'arch_system_halt', pc: 'average(count=0)' }, active: ['take'], focus: ['pc'],
  deep: 'GDB 讀 coredump 得到 <code>average (total=51966, count=0)</code>。指令見連載第 6 回。',
  link: { href: '../../codestory/15-debug/06-coredump.html', label: '第 6 回：在電腦上重看現場' },
});
T.emit(__dirname + '/overview.html');
