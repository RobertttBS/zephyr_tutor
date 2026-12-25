// overview：B1 唯一的一次換人（main → idle），從 main() 返回到 idle 開始執行。所有步驟為 narr；數值是 GDB 實測。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch4 換人總覽：main 結束，CPU 交給 idle',
  gist: '舊執行緒先由一般程式選好下一個並請求換人，再由一個專門的例外把舊的存起來、新的載進來，最後回到新執行緒。',
  lanes: ['main 執行緒（C）', 'PendSV（handler 模式）', 'idle 執行緒'],
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a），C 檔的 #if 依 build/zephyr/.config 灰化；USE_SWITCH 沒開',
  scale: '不是玩具規模：方框上的值是在 QEMU 上用 GDB 讀到的真實值，只列每一步改變的那幾格。',
  notes: [
    '數值來源：arm-zephyr-eabi-gdb 停在 z_thread_halt、arch_swap 的 0xfc6、z_arm_pendsv 入口、0x81a（stmia 後）、0x848（bx lr）、z_thread_entry、idle。',
    '這是 B1 整次執行唯一的一次換人：hello_world 只有 main 和 idle。',
    '不涵蓋：被中斷搶的換人（z_arm_exc_exit 掛號 PendSV）、USE_SWITCH、FPU 與 MPU 的分支、換回一個曾被換下的執行緒。',
    '文字詳解見連載第 4～6 回（左上角的「本章連載」）。',
  ],
});

const SCH = 'zephyr/kernel/sched.c';
T.fn('entry', { file: 'zephyr/kernel/sys/thread_entry.c', name: 'z_thread_entry()', start: 36 })
 .fn('halt', { file: SCH, name: 'halt_thread()', start: 606 })
 .fn('upd', { file: SCH, name: 'update_cache()', start: 76 })
 .fn('zhalt', { file: SCH, name: 'z_thread_halt()', start: 168 })
 .fn('swap', { file: 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h', name: 'arch_swap()', start: 84 })
 .fn('hwsf', { file: 'zephyr/include/zephyr/arch/arm/cortex_m/cpu.h', name: '硬體例外 frame（cpu.h 註解）', start: 36, end: 48 })
 .fn('pendsv', { file: 'zephyr/arch/arm/core/cortex_m/swap_helper.S', name: 'z_arm_pendsv（swap_helper.S）', start: 48, end: 375 })
 .fn('idle', { file: 'zephyr/kernel/idle.c', name: 'idle()', start: 22 });

T.anchors({
  'entry.abort': ['entry', 62, 'k_thread_abort(k_current_get());'],
  'halt.dead':   ['halt', 614, 'thread->base.thread_state |= new_state;'],
  'upd.cache':   ['upd', 94, '_kernel.ready_q.cache = thread;'],
  'zhalt.swap':  ['zhalt', 192, 'z_swap_locked(key);'],
  'swap.bp':     ['swap', 87, '_current->arch.basepri = key;'],
  'swap.pend':   ['swap', 95, 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;'],
  'swap.unlock': ['swap', 98, 'irq_unlock(0);'],
  'hwsf.size':   ['hwsf', 46, '#define _EXC_HW_SAVED_BASIC_SF_SIZE'],
  'p.stm':       ['pendsv', 95, 'stmia r0, {r4-r11, ip}'],
  'p.setcur':    ['pendsv', 155, 'str r2, [r1, #_kernel_offset_to_current]'],
  'p.tlsst':     ['pendsv', 184, 'str r0, [r4]'],
  'p.ldm':       ['pendsv', 345, 'ldmia r0, {r4-r11, ip}'],
  'p.psp':       ['pendsv', 350, 'msr PSP, ip'],
  'p.bx':        ['pendsv', 375, 'bx lr'],
  'idle.lock':   ['idle', 51, 'unsigned int key = arch_irq_lock();'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '方框上的值是 GDB 在 B1 上讀到的值。實線外框 = 這一步寫入。' });

const D = 'pendsv.html';
const v = {
  'kern.cache': '0x200000d0', 'kern.cur': '0x200000d0', 'kern.tls': '0x2000104c', 'scb.ICSR': 'PENDSVSET=0',
  'core.BASEPRI': '0x0', 'core.PSP': '0x20001040', 'core.r411': 'r4,r5,r9 非 0', 'core.pc': '在 C 程式',
  'mth.st': '0x80 QUEUED', 'mth.cs': '全 0', 'mth.psp': '0x20001028', 'mth.bp': '—', 'mth.ret': '—',
  'mstk.frame': '?', 'ith.st': '0x00', 'ith.cs': '全 0', 'ith.psp': '0x20000c28', 'ith.tls': '0x20000c4c', 'ith.bp': '0x0',
  'istk.frame': '8 字',
  halt: '', swap: '', pendsv: '', entry: '',
};
const set = (o) => Object.assign(v, o);
function st(anchor, text, o) {
  const values = {};
  for (const [k, x] of Object.entries(v)) if (x !== '') values[k] = (o.hw || []).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, {
    lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill,
    P: { map: { active: o.active || [], focus: o.focus || [], values, label: o.label || {} } },
  });
}

// ── ① C 程式決定換人 ──────────────────────────────────────────
T.phase('① C 程式：決定換人');
st('entry.abort', '<code>main()</code> 返回、<code>bg_thread_main</code> 也返回之後，共用入口 <code>z_thread_entry</code> 呼叫 <code>k_thread_abort</code>：main 執行緒要結束自己。', {
  short: 'main 結束', simple: '主程式跑完了，這個執行緒要結束自己，所以一定要把處理器交出去。', focus: ['halt'],
  deep: 'GDB 在 <code>z_thread_halt</code> 的 <code>bt</code>：<code>z_thread_entry</code> → <code>k_thread_abort</code> → <code>z_impl_k_thread_abort</code>（Cortex-M 版）→ <code>z_thread_abort</code> → <code>z_thread_halt</code>。在 <code>z_impl_k_thread_abort</code> 第一行：BASEPRI=<code>0x0</code>、PSP=<code>0x20001040</code>、r4=<code>0x2000104c</code>、r5=<code>0xd05</code>、r9=<code>8</code>。<code>z_thread_abort</code> 上鎖之後 BASEPRI=<code>0x20</code>；PSP 隨每層 C 函式變動，到 <code>arch_swap</code> 第一行是 <code>0x20001018</code>。',
});
set({ 'mth.st': '0x08 DEAD', halt: '執行中', 'core.BASEPRI': '0x20', 'core.PSP': '—', 'core.r411': '—' });
st('halt.dead', '<code>z_thread_abort</code> 先上排程鎖，BASEPRI 變成 <code>0x20</code>。接著 <code>halt_thread</code> 把 main 的 <code>thread_state</code> 設成 DEAD，並移出 ready queue（清掉 QUEUED）。', {
  short: '標成 DEAD', simple: '先在狀態欄記下「這個執行緒已經結束」，它也不再排隊。',
  active: ['h-state'], focus: ['mth.st', 'core.BASEPRI'], hw: ['mth.st', 'core.BASEPRI'],
});
set({ 'kern.cache': '0x20000050' });
st('upd.cache', '<code>update_cache(1)</code>：ready queue 空了，<code>next_up()</code> 回傳 idle，寫進 <code>_kernel.ready_q.cache</code>。<code>current</code> 還是 main。', {
  short: 'cache = idle', simple: '選出下一個要跑的，寫在一個固定的位置；現在跑的那一格還沒改。',
  active: ['h-cache'], focus: ['kern.cache'], hw: ['kern.cache'],
  ask: 'ready queue 裡已經沒有任何執行緒了。cache 會被寫成什麼？',
  answer: 'idle（<code>0x20000050</code>）。<code>next_up()</code> 的最後一行：佇列空時回傳 <code>_current_cpu-&gt;idle_thread</code>。',
  cite: [SCH, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;'],
});
set({ halt: '', swap: '執行中' });
st('zhalt.swap', '停掉的是自己、而且不在中斷裡，<code>K_ESSENTIAL</code> 也已清掉，所以 <code>z_thread_halt</code> 呼叫 <code>z_swap_locked</code>。<code>B1</code> 沒開 <code>USE_SWITCH</code>，一路走到 <code>arch_swap</code>。', {
  short: '呼叫 arch_swap', simple: '停掉的是自己，所以馬上走進換人的函式。', active: ['h-swap'], focus: ['swap'],
});
set({ 'mth.bp': '0x0', 'mth.ret': '-11', 'core.PSP': '0x20001018', 'core.r411': 'r5, r9 非 0' });
st('swap.bp', '<code>arch_swap</code> 把 <code>key</code>（0）存進 main 的 <code>arch.basepri</code>，<code>swap_return_value</code> 預設成 <code>-EAGAIN</code>。', {
  short: '存 key', simple: '先記下這個執行緒被換下前，中斷是開著的。',
  active: ['s-arch'], focus: ['mth.bp', 'mth.ret'], hw: ['mth.bp', 'mth.ret'],
  drill: { page: D, short: '存 key', label: 'arch_swap 留下的兩個值' },
});
set({ 'scb.ICSR': 'PENDSVSET=1' });
st('swap.pend', '寫 ICSR 的 PENDSVSET：替 PendSV 掛號。BASEPRI 還是 <code>0x20</code>，PendSV 暫時進不來。', {
  short: '掛號 PendSV', simple: '寫一個位元，替換人的例外掛號；但中斷還擋著，它暫時進不來。',
  active: ['s-icsr'], focus: ['scb.ICSR'], hw: ['scb.ICSR'],
  drill: { page: D, short: '掛號 PendSV', label: '掛號與擋板' },
});
set({ 'core.BASEPRI': '0x0' });
st('swap.unlock', '<code>irq_unlock(0)</code> 把 BASEPRI 寫成 0。PendSV 立刻在下一條 <code>isb</code>（<code>0xfce</code>）進來。', {
  short: '打開中斷', simple: '把擋中斷的門檻拿掉，掛號的例外馬上就能進來。',
  active: ['s-bp'], focus: ['core.BASEPRI'], hw: ['core.BASEPRI'],
  drill: { page: D, short: '打開中斷', label: 'BASEPRI 歸 0 的那一刻' },
});

// ── ② 硬體與 PendSV：存 ──────────────────────────────────────────
T.phase('② PendSV：存下 main');
set({ swap: '', pendsv: '執行中', 'core.PSP': '0x20000ff8', 'mstk.frame': '8 字', 'scb.ICSR': 'PendSV 中', 'core.pc': '0x808' });
st('hwsf.size', '硬體把 main 的 r0–r3、r12、lr、返回位址、xPSR 推進 main 堆疊，PSP 從 <code>0x20001018</code> 降到 <code>0x20000ff8</code>，lr 變成 EXC_RETURN <code>0xfffffffd</code>。', {
  lane: 1, short: '硬體推 frame', simple: '進入例外前，硬體自動把被打斷的那一半暫存器推進執行緒自己的堆疊。',
  active: ['hw-push'], focus: ['mstk.frame', 'core.PSP'], hw: ['mstk.frame', 'core.PSP'],
  drill: { page: D, short: '硬體推 frame', label: '例外進入時推了哪 8 個字' },
});
set({ 'mth.cs': 'r5、r9 非 0', 'mth.psp': '0x20000ff8', 'core.pc': 'PendSV 中' });
st('p.stm', 'PendSV 從 <code>current</code>（還是 main）找到 <code>callee_saved</code>，<code>stmia</code> 一次存下 r4–r11 和 PSP。非 0 的只有 r5（<code>0x200000d0</code>）和 r9（8）。', {
  lane: 1, short: 'stmia 存', simple: '把剩下的一半暫存器和堆疊位置，一次存進舊執行緒的結構。',
  active: ['p-save'], focus: ['mth.cs', 'mth.psp'], hw: ['mth.cs', 'mth.psp'],
  drill: { page: D, short: 'stmia 存', label: 'stmia 存了什麼' },
});

// ── ③ PendSV：換人並載入 ──────────────────────────────────────────
T.phase('③ PendSV：載入 idle');
set({ 'kern.cur': '0x20000050', 'core.BASEPRI': '0x20（暫時）', 'core.r411': '4 格非 0' });
st('p.setcur', 'PendSV 先用 <code>BASEPRI_MAX</code> 擋住中斷，再讀 <code>ready_q.cache</code>，寫進 <code>current</code>：從這一刻起，目前執行緒是 idle。', {
  lane: 1, short: 'current = idle', simple: '把下一個執行緒記成目前執行緒。',
  active: ['p-kern'], focus: ['kern.cur'], hw: ['kern.cur', 'core.BASEPRI', 'core.r411'],
  deep: 'main 的 r4–r11 已經存好，所以 PendSV 可以拿 r6、r7 當暫存：r7 = <code>0xe000ed04</code>（ICSR 的位址），r6 = <code>0x8000000</code>（PENDSVCLR）。加上原本的 r5、r9，共 4 格非 0。GDB 停在 <code>0x828</code>（<code>verify/ch04-regs.gdb</code>）。',
  drill: { page: D, short: 'current = idle', label: '選人與鎖' },
});
set({ 'kern.tls': '0x20000c4c', 'core.r411': '5 格非 0' });
st('p.tlsst', 'idle 的 <code>tls</code> 寫進 <code>z_arm_tls_ptr</code>，之後讀 TLS 變數拿到的是 idle 那一份。', {
  lane: 1, short: '換 TLS', simple: '把新執行緒的私有資料位置，放到編譯器會去找的地方。',
  focus: ['kern.tls', 'ith.tls'], hw: ['kern.tls', 'core.r411'],
  deep: 'r4 也被拿來暫存 <code>z_arm_tls_ptr</code> 的位址 <code>0x200001f0</code>，所以變成 5 格非 0。下一步的 <code>ldmia</code> 會把這些全部換成 idle 的值。',
  drill: { page: D, short: '換 TLS', label: 'TLS 與 BASEPRI' },
});
set({ 'core.BASEPRI': '0x0', 'core.r411': '全 0' });
st('p.ldm', 'BASEPRI 恢復成 idle 存的 0；<code>ldmia</code> 從 idle 的 <code>callee_saved</code> 載回 r4–r11 和 ip。', {
  lane: 1, short: 'ldmia 載回', simple: '把新執行緒存著的那一半暫存器和堆疊位置，一次載回 CPU。',
  active: ['p-load'], focus: ['ith.cs', 'core.r411'], hw: ['core.r411', 'core.BASEPRI'],
  drill: { page: D, short: 'ldmia 載回', label: 'ldmia 載了什麼' },
});
set({ 'core.PSP': '0x20000c28' });
st('p.psp', '<code>msr PSP, ip</code>：PSP 指到 idle 堆疊上的初始 frame <code>0x20000c28</code>。', {
  lane: 1, short: '換 PSP', simple: '堆疊指標換到新執行緒的堆疊上。',
  active: ['p-core'], focus: ['core.PSP', 'istk.frame'], hw: ['core.PSP'],
  drill: { page: D, short: '換 PSP', label: 'PSP 換到哪裡' },
});
set({ pendsv: '', entry: '執行中', 'core.PSP': '0x20000c48', 'core.pc': '0x15c', 'istk.frame': '已彈出', 'scb.ICSR': 'PENDSVSET=0' });
st('p.bx', '<code>bx lr</code> 以 EXC_RETURN 觸發例外返回：硬體從 idle 堆疊彈出 8 個字，pc = <code>0x15c</code>（<code>z_thread_entry</code>），r0 = <code>idle</code>。', {
  lane: 2, short: '例外返回', simple: '用例外返回離開，硬體從新執行緒的堆疊彈出另一半暫存器，CPU 就在新執行緒裡了。',
  active: ['hw-pop', 'p-entry'], focus: ['istk.frame', 'entry'], hw: ['core.PSP', 'core.pc', 'scb.ICSR', 'istk.frame'],
  drill: { page: D, short: '例外返回', label: '例外返回彈出了什麼' },
  ask: 'PSP 已經指到 idle 的初始 frame。bx lr 之後 CPU 會從哪裡開始執行？',
  answer: '<code>z_thread_entry</code>（<code>0x15c</code>）。那塊 frame 是建立 idle 時偽造的，返回位址那格寫的就是 <code>z_thread_entry</code>；r0 那格是 <code>idle</code>，成為它的第一個參數。',
});
set({ entry: '', 'core.pc': '0x1e0a idle', 'core.PSP': '—', 'core.r411': '—' });
st('idle.lock', '<code>z_thread_entry</code> 呼叫 <code>idle(&amp;_kernel, NULL, NULL)</code>（建立時寫的是 <code>&amp;_kernel.cpus[0]</code>，同一個位址）。idle 進入它的迴圈：鎖中斷、讓 CPU 睡覺。main 的狀態留在 <code>z_main_thread</code> 和 main 堆疊上，不會再被載回。', {
  lane: 2, short: 'idle 執行', simple: '新執行緒開始做自己的事；舊執行緒的狀態留在它自己的結構和堆疊上。',
  focus: ['entry', 'ith'],
  deep: '這一步不列 PSP 和 r4–r11：<code>z_thread_entry</code> 自己會推堆疊、用到 r4–r9，所以它們和上一步不同，這裡沒有量測。',
});

T.emit(path.join(__dirname, 'overview.html'));
