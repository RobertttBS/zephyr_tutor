// detail：一次 z_swap 加上 PendSV 時，暫存器和堆疊的變化（B1，main → idle）。
// 移植 arch_swap 與 z_arm_pendsv（B1 實際編譯的 ARMv7-M 分支，24 條指令）逐條執行；
// 例外進入與例外返回是硬體行為，用 ARMv7-M 規格模型計算。初始值與結束值都和 GDB 實測比對（見檔尾 assert）。
'use strict';
const path = require('path');
const { trace } = require('./project');
const hx = (v) => '0x' + (v >>> 0).toString(16);
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch4 細看：PendSV 換人時，暫存器和堆疊怎麼變',
  gist: '舊執行緒的暫存器一半由硬體推進它的堆疊、一半由處理程式存進它的結構；新執行緒則反過來載回，最後由硬體彈出它堆疊上的那一半。',
  lanes: ['main 執行緒（C）', 'PendSV（handler 模式）', '硬體'],
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a）；USE_SWITCH、FPU_SHARING、MPU_STACK_GUARD、USERSPACE 都沒開，PendSV 走 ARMv7-M 分支',
  scale: '不是玩具規模：所有位址與初始值都是 B1 在 QEMU 上用 GDB 讀到的真值；只畫出這次換人會碰到的欄位與堆疊字組。',
  model: 'ARMv7-M 架構的例外進入（把 r0–r3、r12、lr、返回位址、xPSR 推進目前堆疊，lr 設為 EXC_RETURN）與例外返回（依 EXC_RETURN 從 PSP 彈出同樣 8 個字）。格式寫在 cortex_m/cpu.h 的註解。',
  notes: [
    '起點是 arch_swap 寫入 key 之前（GDB 停在 0xfc6 時的狀態往前一行）；r0–r3、r12、lr 取自 GDB 在 PendSV 入口讀到的硬體 frame，也就是 CPU 被打斷時的值。',
    '產生頁面時，移植程式的結果會和 GDB 實測比對：stmia 後的 main.callee_saved、bx lr 時的 PSP/current/z_arm_tls_ptr、進入 z_thread_entry 時的 r0/r1/PSP。不一致就產生失敗。',
    '本頁只錨在 B1 會編譯的那幾行（已用 objdump 0x808–0x848 對照）。',
    '第 5–19 步的 xPSR 只畫例外編號（14）和 Thumb 位元。進入例外後的條件旗標沒有量測（未確認；確認方法：GDB 停在 z_arm_pendsv 讀 $xpsr）。',
    '不涵蓋：被中斷搶的路徑（z_arm_exc_exit）、FPU 與 MPU 的分支、換回一個曾經被換下的執行緒。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});

const KAF = 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h';
const SWH = 'zephyr/arch/arm/core/cortex_m/swap_helper.S';
const CPU = 'zephyr/include/zephyr/arch/arm/cortex_m/cpu.h';
T.fn('swap', { file: KAF, name: 'arch_swap()', start: 84 })
 .fn('hwsf', { file: CPU, name: '硬體例外 frame（cpu.h 註解）', start: 36, end: 48 })
 .fn('pendsv', { file: SWH, name: 'z_arm_pendsv（swap_helper.S）', start: 48, end: 375 });
T.anchors({
  'swap.bp':     ['swap', 87, '_current->arch.basepri = key;'],
  'swap.ret':    ['swap', 88, '_current->arch.swap_return_value = -EAGAIN;'],
  'swap.pend':   ['swap', 95, 'SCB->ICSR = SCB_ICSR_PENDSVSET_Msk;'],
  'swap.unlock': ['swap', 98, 'irq_unlock(0);'],
  'hwsf.size':   ['hwsf', 46, '#define _EXC_HW_SAVED_BASIC_SF_SIZE'],
  'p.kernel':    ['pendsv', 67, 'ldr r1, =_kernel'],
  'p.cur':       ['pendsv', 69, 'ldr r2, [r1, #_kernel_offset_to_current]'],
  'p.off':       ['pendsv', 78, 'add r0, r2'],
  'p.mrs':       ['pendsv', 81, 'mrs ip, PSP'],
  'p.stm':       ['pendsv', 95, 'stmia r0, {r4-r11, ip}'],
  'p.lock':      ['pendsv', 123, 'msr BASEPRI_MAX, r0'],
  'p.cache':     ['pendsv', 153, 'ldr r2, [r1, #_kernel_offset_to_ready_q_cache]'],
  'p.setcur':    ['pendsv', 155, 'str r2, [r1, #_kernel_offset_to_current]'],
  'p.unpend':    ['pendsv', 167, 'str r6, [r7, #0]'],
  'p.tls':       ['pendsv', 176, 'ldr r0, [r2, #_thread_offset_to_tls]'],
  'p.tlsst':     ['pendsv', 184, 'str r0, [r4]'],
  'p.bp':        ['pendsv', 209, 'str r3, [r2, #_thread_offset_to_basepri]'],
  'p.msrbp':     ['pendsv', 270, 'msr BASEPRI, r0'],
  'p.ldm':       ['pendsv', 345, 'ldmia r0, {r4-r11, ip}'],
  'p.psp':       ['pendsv', 350, 'msr PSP, ip'],
  'p.bx':        ['pendsv', 375, 'bx lr'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '方框裡的值由本頁的移植程式算出。實線外框 = 這一步寫入，虛線外框 = 這一步讀取。' })
 .panel({ id: 'stk', type: 'ds', title: '兩塊堆疊頂端（每列 4 B）',
  legend: '左邊是 main 堆疊，右邊是 idle 堆疊。PSP 箭頭指向目前 PSP 所在的字組。' })
 .panel({ id: 'regs', type: 'grid', title: 'CPU 暫存器', legend: 'r0–r4、r6、r7、r12 在 PendSV 裡被當成暫存用。' })
 .panel({ id: 'vars', type: 'kv', title: '記憶體裡的欄位' });

// ── 狀態：位址與初值都是 B1 的 GDB 實測 ─────────────────────────
const KERNEL = 0x2000021c, MAIN = 0x200000d0, IDLE = 0x20000050, TLSPTR = 0x200001f0;
const OFF = { cur: 8, cache: 20, cs: 48, psp: 80, tls: 100, bp: 120, ret: 124 };   // objdump：[r1,#8] [r1,#20] #48 [r2,#100] [r2,#120]
const MEM = new Map();
const wr = (a, v) => MEM.set(a, v >>> 0);
const rd = (a) => { if (!MEM.has(a)) throw new Error('read of unknown word ' + hx(a)); return MEM.get(a); };
// _kernel、z_arm_tls_ptr
wr(KERNEL + OFF.cur, MAIN); wr(KERNEL + OFF.cache, IDLE); wr(TLSPTR, 0x2000104c);
// z_main_thread：callee_saved 是建立時的值（r4–r11 = 0、psp = 初始 frame 0x20001028）
for (let i = 0; i < 8; i++) wr(MAIN + OFF.cs + 4 * i, 0);
wr(MAIN + OFF.psp, 0x20001028); wr(MAIN + OFF.tls, 0x2000104c);
// z_idle_threads[0]
for (let i = 0; i < 8; i++) wr(IDLE + OFF.cs + 4 * i, 0);
wr(IDLE + OFF.psp, 0x20000c28); wr(IDLE + OFF.tls, 0x20000c4c); wr(IDLE + OFF.bp, 0);
// idle 堆疊上的初始 frame（GDB x/8wx 0x20000c28）
[0x1e0b, KERNEL, 0, 0, 0, 0, 0x15c, 0x01000000].forEach((v, i) => wr(0x20000c28 + 4 * i, v));
const mainState = 0x08;                       // halt_thread 已設 DEAD

const c = { r: [0, 0x10000000, 0, KERNEL, 0, MAIN, 0, 0, 0, 8, 0, 0, 0x20001088], lr: 0x12c9, pc: 0xfce, xpsr: 0x41000000,
            psp: 0x20001018, msp: 0x20000b58, basepri: 0x20, mode: 'thread', pendsv: 0 };
const NAMES = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12'];

// ── snap：同一份狀態畫出地圖、堆疊與表格 ─────────────────────────
const MF = ['r0', 'r1', 'r2', 'r3', 'r12', 'lr', 'pc', 'xPSR'];
function stackRows(base, tlsLabel, hl) {
  const rows = MF.map((n, i) => {
    const a = base + 4 * i;
    const v = MEM.has(a) ? hx(MEM.get(a)) : '?';
    const cls = (hl.mw || []).includes(a) ? 'need hw' : (hl.mr || []).includes(a) ? 'good hr' : (MEM.has(a) ? 'good' : 'ff');
    return { id: 'w' + i, at: a - base, size: 4, label: n, val: v, cls };
  });
  rows.push({ id: 'tl', at: 32, size: 16, label: tlsLabel, val: '', cls: 'pool' });
  return rows;
}
function snap(hl = {}) {
  const f = (k, v) => ((hl.w || []).includes(k) ? [v, 'hw'] : (hl.r || []).includes(k) ? [v, 'hr'] : v);
  const m = (a) => (MEM.has(a) ? hx(MEM.get(a)) : '—');
  // 只列非 0 的暫存器，避免值太長
  const nz = (vals) => { const t = vals.map((x, i) => (x ? `r${4 + i}=${hx(x)}` : '')).filter(Boolean); return t.length ? t.join(' ') + ' 其餘 0' : '全 0'; };
  const short = (vals) => { const t = vals.map((x, i) => (x ? 'r' + (4 + i) : '')).filter(Boolean); return !t.length ? '全 0' : (t.length <= 3 ? t.join(',') + ' 非 0' : `${t.length} 格非 0`); };
  const short03 = (vals) => { const t = vals.map((x, i) => (x ? 'r' + i : '')).filter(Boolean); return !t.length ? '全 0' : (t.length <= 3 ? t.join(',') + ' 非 0' : `${t.length} 格非 0`); };
  const csTxt = (b) => short(Array.from({ length: 8 }, (_, i) => MEM.get(b + OFF.cs + 4 * i) || 0));
  const r411 = short(c.r.slice(4, 12));
  const values = {
    'kern.cache': f('kern.cache', m(KERNEL + OFF.cache)), 'kern.cur': f('kern.cur', m(KERNEL + OFF.cur)), 'kern.tls': f('kern.tls', m(TLSPTR)),
    'scb.ICSR': f('scb.ICSR', c.pendsv ? 'PENDSVSET=1' : (c.mode === 'handler' ? 'PendSV 中' : 'PENDSVSET=0')),
    'core.BASEPRI': f('core.BASEPRI', hx(c.basepri)), 'core.PSP': f('core.PSP', hx(c.psp)),
    'core.r411': f('core.r411', r411), 'core.r03': f('core.r03', short03(c.r.slice(0, 4))),
    'core.lr': f('core.lr', hx(c.lr)), 'core.pc': f('core.pc', hx(c.pc)),
    'mth.st': '0x08 DEAD', 'mth.cs': f('mth.cs', csTxt(MAIN)), 'mth.psp': f('mth.psp', m(MAIN + OFF.psp)),
    'mth.bp': f('mth.bp', m(MAIN + OFF.bp)), 'mth.ret': f('mth.ret', MEM.has(MAIN + OFF.ret) ? String(MEM.get(MAIN + OFF.ret) | 0) : '—'),
    'mstk.frame': f('mstk.frame', MEM.has(0x20000ff8) ? '8 字' : '?'),
    'ith.st': '0x00', 'ith.cs': f('ith.cs', csTxt(IDLE)), 'ith.psp': f('ith.psp', m(IDLE + OFF.psp)),
    'ith.tls': f('ith.tls', m(IDLE + OFF.tls)), 'ith.bp': f('ith.bp', m(IDLE + OFF.bp)),
    'istk.frame': f('istk.frame', hl.popped ? '已彈出' : '8 字'),
    swap: hl.at === 'swap' ? '執行中' : '', pendsv: c.mode === 'handler' ? '執行中' : '', entry: hl.at === 'entry' ? '即將執行' : '',
  };
  for (const k of Object.keys(values)) if (values[k] === '') delete values[k];
  const inMain = c.psp >= 0x20000ff8 && c.psp <= 0x20001018, inIdle = c.psp >= 0x20000c28 && c.psp <= 0x20000c48;
  return {
    map: { active: hl.act || [], focus: hl.focus || [], values },
    stk: {
      items: [
        { id: 'ms', shape: 'memory', label: 'main 堆疊', base: 0x20000ff8, rows: stackRows(0x20000ff8, '用過的部分', hl),
          ptrs: inMain ? { PSP: c.psp } : {} },
        { id: 'is', shape: 'memory', label: 'idle 堆疊', base: 0x20000c28, rows: stackRows(0x20000c28, 'TLS 區', hl),
          ptrs: inIdle ? { PSP: c.psp } : {} },
      ],
      focus: hl.dsf || [],
    },
    regs: {
      cols: ['值'],
      rows: [
        ...NAMES.map((n, i) => ({ h: n, c: [[hx(c.r[i]), (hl.rw || []).includes(n) ? 'need hw' : (hl.rr || []).includes(n) ? 'home hr' : 'home']] })),
        ...[['lr', c.lr], ['pc', c.pc], ['xPSR', c.xpsr], ['PSP', c.psp], ['MSP', c.msp], ['BASEPRI', c.basepri]].map(([n, v]) =>
          ({ h: n, c: [[hx(v), (hl.rw || []).includes(n) ? 'need hw' : 'home']] })),
        { h: '模式', c: [[c.mode === 'handler' ? 'handler 模式（用 MSP）' : '執行緒模式（用 PSP）', 'pool']] },
      ],
    },
    vars: {
      '_kernel.cpus[0].current': m(KERNEL + OFF.cur), '_kernel.ready_q.cache': m(KERNEL + OFF.cache), z_arm_tls_ptr: m(TLSPTR),
      'ICSR.PENDSVSET': String(c.pendsv),
      'main.callee_saved r4–r11': nz(Array.from({ length: 8 }, (_, i) => MEM.get(MAIN + OFF.cs + 4 * i) || 0)),
      'main.callee_saved.psp': m(MAIN + OFF.psp), 'main.arch.basepri': m(MAIN + OFF.bp),
      'main.arch.swap_return_value': MEM.has(MAIN + OFF.ret) ? String(MEM.get(MAIN + OFF.ret) | 0) : '—',
      'idle.callee_saved.psp': m(IDLE + OFF.psp), 'idle.arch.basepri': m(IDLE + OFF.bp),
    },
  };
}
const MAINL = 0, PSV = 1, HW = 2;
const st = (a, simple, text, o = {}) => T.step(a, text, { lane: o.lane ?? PSV, exec: o.exec || 'run', short: o.short, simple,
  deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl || {}) });

// ── ① arch_swap ──────────────────────────────────────────
T.phase('① arch_swap：留下兩個值、掛號');
const key = 0;
wr(MAIN + OFF.bp, key);
st('swap.bp', '先記下這個執行緒被換下前，中斷是開著的。', `<code>key</code> 是 ${key}：main 在 <code>z_thread_abort</code> 上鎖之前 BASEPRI 是 0，<code>key</code> 一路傳進來。把它存進 <code>z_main_thread.arch.basepri</code>。pc、r1、r2、xPSR 在第 1–3 步先顯示第 4 步被打斷時的值（pc 是 <code>0xfce</code> 那條 <code>isb</code>），不是這三步當下的值（未逐步量測）。`,
  { lane: MAINL, short: '存 key', hl: { at: 'swap', act: ['s-arch'], focus: ['mth.bp'], w: ['mth.bp'] } });
wr(MAIN + OFF.ret, -11);
st('swap.ret', '再放一個預設的回傳值，之後有人叫醒它時可以改掉。', '<code>swap_return_value</code> 設成 <code>-EAGAIN</code>（-11）。',
  { lane: MAINL, short: '預設回傳值', hl: { at: 'swap', act: ['s-arch'], focus: ['mth.ret'], w: ['mth.ret'] } });
c.pendsv = 1;
st('swap.pend', '寫一個位元，替換人的例外掛號；但中斷還擋著，它暫時進不來。', `寫 ICSR 的 PENDSVSET。此刻 BASEPRI 是 <code>${hx(c.basepri)}</code>，PendSV 是最低優先級，所以只是掛號。`,
  { lane: MAINL, short: '掛號 PendSV', hl: { at: 'swap', act: ['s-icsr'], focus: ['scb.ICSR'], w: ['scb.ICSR'] },
    deep: 'PendSV 的優先級是 <code>_EXC_PENDSV_PRIO</code>（0xff，實際存成 0xe0），Ch3 第 2 回由 <code>z_arm_exc_setup</code> 設定。',
    cite: ['zephyr/include/zephyr/arch/arm/cortex_m/exception.h', '#define _EXC_PENDSV_PRIO      0xff'] });
c.basepri = 0; c.pc = 0xfce;
st('swap.unlock', '把擋中斷的門檻拿掉，掛號的例外馬上就能進來。', '<code>irq_unlock(0)</code> 把 BASEPRI 寫成 0。下一條 <code>isb</code>（<code>0xfce</code>）就在這時被打斷。',
  { lane: MAINL, short: '打開中斷', hl: { at: 'swap', act: ['s-bp'], focus: ['core.BASEPRI'], w: ['core.BASEPRI'], rw: ['BASEPRI'] } });

// ── ② 例外進入（硬體） ──────────────────────────────────────────
T.phase('② 硬體進入例外');
const frame = [c.r[0], c.r[1], c.r[2], c.r[3], c.r[12], c.lr, c.pc, c.xpsr];
c.psp -= 32;
frame.forEach((v, i) => wr(c.psp + 4 * i, v));
c.lr = 0xfffffffd; c.mode = 'handler'; c.pc = 0x808; c.xpsr = 0x0100000e; c.pendsv = 0;
const pushed = frame.map((_, i) => 0x20000ff8 + 4 * i);
st('hwsf.size', '進入例外前，硬體自動把被打斷的那一半暫存器推進執行緒自己的堆疊。',
  `CPU 接受 PendSV：把 r0–r3、r12、lr、返回位址、xPSR 共 32 B 推進 <b>PSP</b> 指的 main 堆疊，PSP 從 <code>0x20001018</code> 降到 <code>${hx(c.psp)}</code>。` +
  `接著 lr 設成 EXC_RETURN <code>0xfffffffd</code>，CPU 從執行緒模式進入 handler 模式（處理例外時的執行模式），改用 MSP。PendSV 的掛號位元也在進入時被硬體清掉。`,
  { lane: HW, exec: 'model', short: '硬體推 frame',
    hl: { act: ['hw-push'], focus: ['mstk.frame', 'core.PSP'], w: ['mstk.frame', 'core.PSP', 'core.lr', 'scb.ICSR'], mw: pushed, rw: ['PSP', 'lr', 'pc', 'xPSR'], dsf: ['ms'] },
    deep: '返回位址是 <code>0xfce</code>（<code>isb</code>），lr 那格 <code>0x12c9</code> 是 <code>z_swap_irqlock</code> 返回 <code>z_thread_halt</code> 的位址。GDB 在 PendSV 入口 <code>x/8wx $psp</code> 讀到的 8 個字和本頁一致；ICSR 讀到 <code>0x80e</code>：VECTACTIVE=14，bit 28（PENDSVSET）是 0。',
    cite: [CPU, '*      Total: 32 bytes', 44] });

// ── ③ PendSV：存 ──────────────────────────────────────────
T.phase('③ PendSV：存下 main');
c.r[1] = KERNEL; c.pc = 0x80a;
st('p.kernel', '處理程式先拿到核心資料的位址。', '<code>ldr r1, =_kernel</code>：r1 = <code>0x2000021c</code>。', { short: '_kernel', hl: { rw: ['r1'] } });
c.r[2] = rd(c.r[1] + OFF.cur); c.pc = 0x80c;
st('p.cur', '目前執行緒的欄位還沒改，所以它指的就是被換下的那一個。',
  `r2 = <code>[r1 + 8]</code> = <code>_kernel.cpus[0].current</code> = <code>${hx(c.r[2])}</code>，也就是 <code>z_main_thread</code>。`,
  { short: '找到 main', hl: { focus: ['kern.cur'], r: ['kern.cur'], rw: ['r2'] } });
c.r[0] = c.r[2] + OFF.cs; c.pc = 0x812;
st('p.off', '算出這個執行緒存暫存器的那一格在哪裡。', `r0 = r2 + 48 = <code>${hx(c.r[0])}</code>：<code>z_main_thread.callee_saved</code> 的位址。`,
  { short: 'callee_saved', hl: { focus: ['mth.cs'], rw: ['r0'] },
    cite: ['zephyr/kernel/include/offsets_short.h', '#define _thread_offset_to_callee_saved \\'] });
c.r[12] = c.psp; c.pc = 0x816;
st('p.mrs', '讀出執行緒的堆疊位置，等一下和其他暫存器一起存。', `<code>mrs ip, PSP</code>：ip（r12）= <code>${hx(c.r[12])}</code>，就是剛推完 frame 的位置。`,
  { short: '讀 PSP', hl: { r: ['core.PSP'], rw: ['r12'] } });
const saved = [...c.r.slice(4, 12), c.r[12]];
saved.forEach((v, i) => wr(c.r[0] + 4 * i, v)); c.pc = 0x81a;
st('p.stm', '把剩下的一半暫存器和堆疊位置，一次存進舊執行緒的結構。',
  `<code>stmia r0, {r4-r11, ip}</code>：9 個字依序寫進 <code>v1</code>…<code>v8</code> 和 <code>psp</code>。main 的 <code>callee_saved.psp</code> 變成 <code>${hx(rd(MAIN + OFF.psp))}</code>。`,
  { short: 'stmia 存', hl: { act: ['p-save'], focus: ['mth.cs', 'mth.psp'], w: ['mth.cs', 'mth.psp'], r: ['core.r411'] },
    ask: 'stmia 之後，z_main_thread.callee_saved.psp 會是多少？',
    answer: `<code>${hx(rd(MAIN + OFF.psp))}</code>。ip 在上一步讀了 PSP，而 PSP 在硬體推 frame 時已經從 <code>0x20001018</code> 降了 32 B；stmia 把 ip 寫進最後一格 <code>psp</code>。` });

// ── ④ 選人 ──────────────────────────────────────────
T.phase('④ PendSV：換成 idle');
c.r[0] = 0x20; c.basepri = 0x20; c.pc = 0x820;
st('p.lock', '改核心資料之前，先把一般中斷擋住。', '<code>msr BASEPRI_MAX, r0</code>：r0 = <code>0x20</code>，BASEPRI 只會變得更嚴格，從 0 變成 <code>0x20</code>。',
  { short: '鎖住', hl: { focus: ['core.BASEPRI'], w: ['core.BASEPRI'], rw: ['BASEPRI', 'r0'] },
    deep: 'objdump：<code>0x81a movs r0, #32</code>，也就是 <code>_EXC_IRQ_DEFAULT_PRIO</code>。',
    cite: ['zephyr/include/zephyr/arch/arm/cortex_m/exception.h', '#define _EXC_IRQ_DEFAULT_PRIO Z_EXC_PRIO(_IRQ_PRIO_OFFSET)'] });
c.r[7] = 0xe000ed04; c.r[6] = 1 << 27;
c.r[2] = rd(c.r[1] + OFF.cache); c.pc = 0x828;
st('p.cache', '讀出事先選好的下一個執行緒。', `r2 = <code>[r1 + 20]</code> = <code>ready_q.cache</code> = <code>${hx(c.r[2])}</code>（idle）。r7、r6 先備好 ICSR 位址和 PENDSVCLR 位元。`,
  { short: '讀 cache', hl: { focus: ['kern.cache'], r: ['kern.cache'], rw: ['r2', 'r6', 'r7'] } });
wr(c.r[1] + OFF.cur, c.r[2]); c.pc = 0x82a;
st('p.setcur', '把下一個執行緒記成目前執行緒。', `<code>str r2, [r1, #8]</code>：<code>current</code> 從 main 變成 <code>${hx(rd(KERNEL + OFF.cur))}</code>。`,
  { short: 'current = idle', hl: { act: ['p-kern'], focus: ['kern.cur'], w: ['kern.cur'] } });
c.pendsv = 0; c.pc = 0x82c;
st('p.unpend', '清掉換人期間可能又被掛上的舊請求，之後根據新狀態的請求才算數。', '<code>str r6, [r7]</code>：寫 ICSR 的 PENDSVCLR（bit 27）。這一次進入時硬體已經清過，所以值不變；若 PendSV 執行到這裡之前有中斷又掛號，這一行會把那個根據舊狀態的請求取消。',
  { short: '清掉掛號', hl: { act: ['p-icsr'], focus: ['scb.ICSR'], w: ['scb.ICSR'] },
    cite: [CPU, '#define _SCS_ICSR_UNPENDSV  (1 << 27)'] });

// ── ⑤ 載入 idle ──────────────────────────────────────────
T.phase('⑤ PendSV：載入 idle');
c.r[0] = rd(c.r[2] + OFF.tls);
c.r[4] = TLSPTR; wr(TLSPTR, c.r[0]); c.pc = 0x832;
st('p.tlsst', '把新執行緒的私有資料位置，放到編譯器會去找的地方。',
  `r0 = idle 的 <code>tls</code> = <code>${hx(c.r[0])}</code>，寫進 <code>z_arm_tls_ptr</code>。r4 被拿來暫存位址，等一下會被 idle 的值蓋掉。`,
  { short: '換 TLS', hl: { focus: ['kern.tls', 'ith.tls'], r: ['ith.tls'], w: ['kern.tls'], rw: ['r0', 'r4'] } });
c.r[0] = rd(c.r[2] + OFF.bp); c.r[3] = 0; wr(c.r[2] + OFF.bp, 0); c.pc = 0x838;
st('p.bp', '取出新執行緒上次被換下時的中斷狀態，並把那一格清掉。',
  `r0 = idle 的 <code>arch.basepri</code> = <code>${hx(c.r[0])}</code>；再把那一格寫成 0。`,
  { short: '取 basepri', hl: { focus: ['ith.bp'], w: ['ith.bp'], rw: ['r0', 'r3'] } });
c.basepri = c.r[0]; c.pc = 0x83c;
st('p.msrbp', '中斷遮罩恢復成新執行緒自己的值。', `<code>msr BASEPRI, r0</code>：BASEPRI = <code>${hx(c.basepri)}</code>。`,
  { short: '恢復 BASEPRI', hl: { focus: ['core.BASEPRI'], w: ['core.BASEPRI'], rw: ['BASEPRI'] } });
c.r[0] = c.r[2] + OFF.cs;
const loaded = Array.from({ length: 9 }, (_, i) => rd(c.r[0] + 4 * i));
for (let i = 0; i < 8; i++) c.r[4 + i] = loaded[i];
c.r[12] = loaded[8]; c.pc = 0x844;
st('p.ldm', '把新執行緒存著的那一半暫存器和堆疊位置，一次載回 CPU。',
  `<code>add r0, r2, #48</code>，再 <code>ldmia r0, {r4-r11, ip}</code>：r4–r11 = idle 的值（全 0），ip = <code>${hx(c.r[12])}</code>。`,
  { short: 'ldmia 載回', hl: { act: ['p-load'], focus: ['ith.cs', 'ith.psp'], r: ['ith.cs', 'ith.psp'], w: ['core.r411'],
    rw: ['r0', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12'] } });
c.psp = c.r[12]; c.pc = 0x848;
st('p.psp', '堆疊指標換到新執行緒的堆疊上。', `<code>msr PSP, ip</code>：PSP = <code>${hx(c.psp)}</code>，指著 idle 堆疊上的初始 frame。`,
  { short: '換 PSP', hl: { act: ['p-core'], focus: ['core.PSP', 'istk.frame'], w: ['core.PSP'], rw: ['PSP'], dsf: ['is'] },
    ask: 'PSP 換好了。接下來 bx lr，CPU 會從哪個位址開始執行？',
    answer: 'PSP 指的 frame 裡，第 7 格（返回位址）是 <code>0x15c</code>。下一步硬體會把它彈進 pc。' });

// ── ⑥ 例外返回（硬體） ──────────────────────────────────────────
T.phase('⑥ 硬體例外返回');
const popAddr = Array.from({ length: 8 }, (_, i) => c.psp + 4 * i);
const fr = popAddr.map(rd);
[c.r[0], c.r[1], c.r[2], c.r[3], c.r[12], c.lr, c.pc, c.xpsr] = fr;
c.pc &= ~1; c.psp += 32; c.mode = 'thread';
st('p.bx', '用例外返回離開，硬體從新執行緒的堆疊彈出另一半暫存器，CPU 就在新執行緒裡了。',
  `<code>bx lr</code>，lr 是 EXC_RETURN <code>0xfffffffd</code>：硬體從 PSP 彈出 8 個字，PSP 加 32 變成 <code>${hx(c.psp)}</code>。` +
  `pc = <code>${hx(c.pc)}</code>（<code>z_thread_entry</code>），r0 = <code>${hx(c.r[0])}</code>（<code>idle</code>），r1 = <code>${hx(c.r[1])}</code>（<code>&amp;_kernel</code>，和建立時寫的 <code>&amp;_kernel.cpus[0]</code> 是同一個位址）。`,
  { lane: HW, exec: 'model', short: '例外返回',
    hl: { at: 'entry', popped: true, act: ['hw-pop', 'p-entry'], focus: ['istk.frame', 'entry'], r: ['istk.frame'], w: ['core.PSP', 'core.pc', 'core.r03', 'core.lr', 'scb.ICSR'],
      mr: popAddr, rw: ['r0', 'r1', 'r2', 'r3', 'r12', 'lr', 'pc', 'xPSR', 'PSP'], dsf: ['is'] },
    deep: 'EXC_RETURN 的 bit 2（<code>_EXC_RETURN_SPSEL_Msk</code>）是 1，所以從 PSP 彈出並回到執行緒模式。r0 的最低位元 1 表示 Thumb；xPSR 的 bit 24 是 Thumb 位元。',
    cite: [CPU, '#define _EXC_RETURN_SPSEL_Msk (1 << 2)'] });

// ── 與 GDB 實測比對（不一致就讓產生失敗） ─────────────────────────
const eq = (what, got, want) => { if (got !== want) throw new Error(`port ≠ GDB: ${what} = ${hx(got)}, GDB ${hx(want)}`); };
eq('main.callee_saved.v2', rd(MAIN + OFF.cs + 4), MAIN);
eq('main.callee_saved.v6', rd(MAIN + OFF.cs + 20), 8);
eq('main.callee_saved.psp', rd(MAIN + OFF.psp), 0x20000ff8);
eq('current', rd(KERNEL + OFF.cur), IDLE);
eq('z_arm_tls_ptr', rd(TLSPTR), 0x20000c4c);
eq('PSP at z_thread_entry', c.psp, 0x20000c48);
eq('r0 at z_thread_entry', c.r[0], 0x1e0b);
eq('r1 at z_thread_entry', c.r[1], KERNEL);
eq('pc at z_thread_entry', c.pc, 0x15c);

T.emit(path.join(__dirname, 'pendsv.html'));
