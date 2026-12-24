// overview：CPU1 喚醒 high，CPU0 重新排程。數值是 GDB 實測（verify/ch14-wake）。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch14 總覽：CPU1 叫醒 high，CPU0 換人',
  gist: '叫醒的一方把人排進共用清單、敲另一顆處理器一下；被敲的那顆在中斷結束前自己挑人。',
  lanes: ['CPU1（waker）', 'CPU0（low → high）'],
  variant: 'B17：qemu_cortex_a53 雙核 / 本 repo 的 apps/smp，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-smp-app/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的值是在 QEMU 上用 GDB 讀到的值。',
  notes: [
    '數值來源：verify/ch14-wake.expected（aarch64 GDB），用 verify/ch14-run.sh ch14-wake 重跑。',
    '不涵蓋：CONFIG_IPI_OPTIMIZE、IPI work queue、執行緒被遠端暫停或中止、真實硬體的時序。',
    '文字詳解見 codestory/14-smp/ 第 4、5 回。',
  ],
});

const Z = 'zephyr/', APP = 'apps/smp/src/main.c';
T.fn('waker', { file: APP, name: 'waker_entry()', start: 145 })
 .fn('give', { file: Z + 'kernel/sem.c', name: 'z_impl_k_sem_give()', start: 116 })
 .fn('ready', { file: Z + 'kernel/sched.c', name: 'ready_thread()', start: 101 })
 .fn('sig', { file: Z + 'kernel/smp/ipi.c', name: 'signal_pending_ipi()', start: 223 })
 .fn('sgi', { file: Z + 'drivers/interrupt_controller/intc_gicv3.c', name: 'gic_raise_sgi()', start: 395 })
 .fn('isr', { file: Z + 'arch/arm64/core/isr_wrapper.S', name: '_isr_wrapper', start: 33, end: 167 })
 .fn('ipi', { file: Z + 'kernel/smp/ipi.c', name: 'z_sched_ipi()', start: 342 })
 .fn('next', { file: Z + 'kernel/smp/sched_smp.c', name: 'next_up()', start: 39 })
 .fn('handle', { file: Z + 'kernel/smp/sched_smp.c', name: 'z_get_next_switch_handle()', start: 144 })
 .fn('sw', { file: Z + 'arch/arm64/core/switch.S', name: 'z_arm64_context_switch', start: 26, end: 160 })
 .fn('high', { file: APP, name: 'high_entry()', start: 136 });
T.anchors({
  'waker.give': ['waker', 151, 'k_sem_give(&wake_sem);'],
  'give.w': ['give', 124, 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {'],
  'ready.flag': ['ready', 116, 'flag_ipi(ipi_mask_create(thread));'],
  'sig.and': ['sig', 245, 'cpu_bitmap = (uint32_t)atomic_and(&_kernel.pending_ipi,'],
  'sgi.w': ['sgi', 414, 'write_sysreg(sgi_val, ICC_SGI1R);'],
  'isr.call': ['isr', 103, 'blr	x3'],
  'ipi.ts': ['ipi', 354, 'z_time_slice();'],
  'isr.get': ['isr', 151, 'bl	z_get_next_switch_handle'],
  'next.pre': ['next', 84, 'if (!should_preempt(thread, _current_cpu->swap_ok)) {'],
  'handle.add': ['handle', 195, 'runq_add(old_thread);'],
  'sw.pub': ['sw', 99, '#___thread_t_switch_handle_OFFSET]'],
  'high.cpu': ['high', 141, 'high_cpu = this_cpu();'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '方框上的值是 GDB 在 B17 上讀到的值。箭頭 = 這一步發生的寫入或訊號。' });

const H = 'handoff.html';
const v = { 'kern.ipi': '0', 'kern.cur0': 'low', 'kern.cur1': 'waker', 'rq.head': '空', 'thr.hst': '0x2 PENDING', 'thr.lst': '執行中', 'thr.sh': '—', 'sem.wq': 'high', waker: '忙等後叫醒', low: '空轉', isr: '—', s0: '—', s1: '—', gic: '—', high: '睡眠中' };
function st(anchor, text, o) {
  Object.assign(v, o.v || {});
  T.step(anchor, text, { exec: 'narr', lane: o.lane, short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, drill: o.drill,
    P: { map: { values: { ...v }, active: o.active || [], focus: o.focus || [] } } });
}

T.phase('① CPU1 叫醒 high');
st('waker.give', '<code>waker</code>（優先級 1）在 CPU1 上呼叫 <code>k_sem_give(&amp;wake_sem)</code>。<code>high</code>（優先級 5）正在這個 semaphore 上睡覺，CPU0 正在跑 <code>low</code>（優先級 10）。',
  { lane: 0, short: 'give', simple: '第二顆處理器上的執行緒叫醒一個在睡覺的人。', focus: ['waker', 'sem.wq'] });
st('give.w', '<code>z_sched_wake</code> 拿排程器的鎖，把 <code>high</code> 從 <code>wait_q</code> 取出，再放進共用的 <code>ready_q</code>。',
  { lane: 0, short: '放回清單', simple: '把醒來的人排進兩顆處理器共用的隊伍。', active: ['w-sem', 'w-rq'], v: { 'sem.wq': '空', 'rq.head': 'high', 'thr.hst': '0x80 QUEUED' },
    drill: { page: H, short: '放回清單', label: '清單和位元圖逐步變化' } });
st('ready.flag', '<code>ready_thread</code> 的最後一行：<code>flag_ipi</code> 把「要敲哪些 CPU」記進 <code>_kernel.pending_ipi</code>。B17 沒開 <code>IPI_OPTIMIZE</code>，所以兩個位元都設：3。',
  { lane: 0, short: '記下', simple: '先在黑板上記下要敲誰，還沒真的敲。', active: ['w-ipi'], v: { 'kern.ipi': '3 (0b11)', s1: 'flag' },
    drill: { page: H, short: '記下位元', label: '位元圖怎麼算' } });
T.phase('② CPU1 送出 IPI');
st('sig.and', '<code>k_sem_give</code> 重新排程，<code>next_up</code> 挑到的仍是 <code>waker</code>，接著 <code>signal_pending_ipi</code> 取走別人的位元，留下自己的 2。',
  { lane: 0, short: '取走位元', simple: '把黑板上給別人的記號抄走，只留下給自己的。', active: ['s1-ipi'], v: { 'kern.ipi': '2 (0b10)', s1: '要敲 CPU0' },
    cite: ['zephyr/kernel/smp/sched_smp.c', 'signal_pending_ipi();', 139],
    drill: { page: H, short: '取走位元', label: 'atomic_and 的結果' } });
st('sgi.w', '寫系統暫存器 <code>ICC_SGI1R</code>，GIC 對 CPU0 發出 0 號 SGI。',
  { lane: 0, short: '送出 IPI', simple: '請硬體去敲第一顆處理器。', active: ['s1-gic'], v: { gic: 'SGI 0 → CPU0', s1: '—' } });
T.phase('③ CPU0 收中斷');
st('isr.call', 'CPU0 進 <code>_isr_wrapper</code>，查中斷表呼叫 <code>z_arm64_sched_ipi_handler</code>。',
  { lane: 1, short: '進中斷', simple: '第一顆處理器被打斷，查出是哪一種敲門。', active: ['gic-isr'], v: { isr: 'IPI 處理函式', low: '被打斷', gic: '—' } });
st('ipi.ts', '<code>z_sched_ipi</code> 只做雜事（致命錯誤檢查、時間切片、IPI 工作）。<b>沒有挑執行緒。</b>',
  { lane: 1, short: '處理函式', simple: '敲門的處理程序幾乎什麼都不做。', focus: ['isr'], v: { isr: 'z_sched_ipi' },
    ask: 'IPI 的處理函式會直接把 high 換上來嗎？', answer: '不會。它裡面沒有挑人的呼叫；換人在下一步，中斷返回之前。' });
st('isr.get', '最外層中斷返回前，固定呼叫 <code>z_get_next_switch_handle</code>，問「要不要換人」。',
  { lane: 1, short: '返回前檢查', simple: '離開中斷之前，固定檢查一次該換誰。', focus: ['s0'], v: { isr: '返回前', s0: '挑人' } });
st('next.pre', '<code>next_up</code>：清單最好的是 <code>high</code>，比 <code>low</code> 重要；<code>low</code> 可被搶占，所以換。',
  { lane: 1, short: '挑人', simple: '比較兩個人誰重要，以及現在這位能不能被搶。', active: ['s0-rq'], v: { s0: 'high 勝', 'rq.head': '空' },
    drill: { page: H, short: '挑人', label: '挑人的判斷' } });
st('handle.add', '<code>current</code> 改成 <code>high</code>，<code>low</code> 放回共用清單。接著清掉 CPU1 的位元，回敲 CPU1。',
  { lane: 1, short: '放回 low', simple: '新的人上場，原本那位回到隊伍裡。', active: ['s0-cur', 's0-rq'], v: { 'kern.cur0': 'high', 'rq.head': 'low', 'kern.ipi': '0', 'thr.lst': '0x80 QUEUED', 'thr.hst': '執行中', 'thr.sh': 'NULL', gic: 'SGI 0 → CPU1' },
    drill: { page: H, short: '放回 low', label: 'current、清單與位元圖' } });
st('sw.pub', '組語先存 <code>low</code> 的暫存器，最後才寫 <code>switch_handle</code>。寫完之前，別的 CPU 不能開始跑 <code>low</code>。',
  { lane: 1, short: '存好 low', simple: '把原本那位的手上東西收好，才舉牌說「可以叫我了」。', active: ['low-sh'], v: { 'thr.sh': 'low（已存好）', low: '等下次', gic: '—' },
    drill: { page: H, short: '存好了', label: 'switch_handle 的前後' } });
st('high.cpu', '<code>high</code> 在 CPU0 上執行，寫下 <code>high_cpu=0</code>。此時 <code>low_finished</code> 還是 0：<code>low</code> 是被中途換下的。',
  { lane: 1, short: 'high 執行', simple: '被叫醒的人在第一顆處理器上開始跑。', focus: ['high'], v: { high: 'high_cpu = 0', s0: '—', isr: '—' } });

T.emit(path.join(__dirname, 'overview.html'));
