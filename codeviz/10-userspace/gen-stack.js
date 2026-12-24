// detail：svc 之後 PSP、CONTROL 和兩塊堆疊怎麼變。狀態由下面的 port 算出，關鍵點和 verify/ch10-svc.expected 比對。
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch10 細看：系統呼叫時兩塊堆疊和兩個暫存器',
  gist: '硬體先在客人的堆疊記下返回資料，核心把它抄到自己的堆疊、改掉返回位址，回程再指回去。',
  variant: 'B14：mps2/an385 / 本 repo 的 apps/userspace，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-user-app/zephyr/.config 灰化（無 FPU_SHARING、無 BUILTIN_STACK_GUARD）',
  scale: '不是縮小版：位址是 GDB 讀到的 alice 的真實值。壓好的 8 個字只列本頁需要的值，其餘寫「…」。',
  notes: [
    '狀態由本頁的 JavaScript port 執行 z_arm_svc 的系統呼叫分支與 z_arm_do_syscall 的首尾算出。',
    '產生頁面時會和 verify/ch10-svc.expected（GDB 實測）比對 PSP 與返回位址，不一致就失敗。',
    '不涵蓋：8 位元組對齊的補位（本例沒有）、FPU、非法號碼。',
    '文字詳解見 codestory/10-userspace/ 第 3、5 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});
const SVC = 'zephyr/arch/arm/core/cortex_m/svc.S', US = 'zephyr/arch/arm/core/userspace.S';
T.fn('inv', { file: 'zephyr/include/zephyr/arch/arm/syscall.h', name: 'arch_syscall_invoke1()', start: 151 })
 .fn('svc', { file: SVC, name: 'z_arm_svc', start: 54, end: 488 })
 .fn('ds', { file: US, name: 'z_arm_do_syscall', start: 322, end: 620 });
T.anchors({
  'inv.svc': ['inv', 157, '__asm__ volatile("svc %[svid]'],
  'svc.size': ['svc', 280, 'add ip, #CONFIG_PRIVILEGED_STACK_SIZE'],
  'svc.sub': ['svc', 291, 'sub ip, r8'],
  'svc.orig': ['svc', 366, 'str r2,[ip, r8]'],
  'svc.cpy': ['svc', 373, 'stmia r2!, {r4-r7}'],
  'svc.lr': ['svc', 381, 'str r5, [ip, r8]'],
  'svc.pc': ['svc', 384, 'str r1, [ip, #_EXC_HW_SAVED_BASIC_SF_RETADDR_OFFSET]'],
  'svc.psp': ['svc', 415, 'msr PSP, ip'],
  'svc.ctl': ['svc', 461, 'msr CONTROL, r2'],
  'svc.bx': ['svc', 488, 'bx lr'],
  'ds.push': ['ds', 427, 'push {r4,r5,ip}'],
  'ds.psp': ['ds', 491, 'msr PSP, ip'],
  'ds.ctl': ['ds', 536, 'msr CONTROL, ip'],
  'ds.bx': ['ds', 615, 'bx ip'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT, show: ['user', 'svc', 'cpu', 'ustk', 'pstk'], legend: '值由本頁的 port 算出。實線外框 = 這一步寫入。' })
 .panel({ id: 'ds', type: 'ds', title: '兩塊堆疊（上面是低位址）', legend: '只畫和系統呼叫有關的幾格。' });

// ── port ──────────────────────────────────────────────
const exp = fs.readFileSync(path.join(__dirname, '../../verify/ch10-svc.expected'), 'utf8');
const num = (re) => { const m = exp.match(re); assert(m, 'expected 檔沒有 ' + re); return parseInt(m[1], 16); };
const hx = (x) => '0x' + (x >>> 0).toString(16);
const PRIV_START = num(/priv_start=0x([0-9a-f]+)/), SIZE = 1024, FRAME = 32;
const RET = num(/r8=0x([0-9a-f]+)/);                          // svc 的下一條指令
const LR = num(/lr=0x([0-9a-f]+) pc=/);
const userFrame = num(/svc entry: .* psp=0x([0-9a-f]+)/);
const ORIG = userFrame + FRAME;                                // xPSR 的 bit 9 沒設：沒有補位
const s = { psp: ORIG, ctl: 0x3, ipsr: 0, u: {}, p: {} };
const WORDS = ['r0', 'r1', 'r2', 'r3', 'r12', 'lr', 'pc', 'xPSR'];
const v = { r0: '0x20000938', r1: '…', r2: '…', r3: '…', r12: '…', lr: hx(LR), pc: hx(RET), xPSR: '…' };
const put = (m, addr, val, label) => { m[addr] = { val, label }; };

let svcTxt = '—', userTxt = '呼叫 k_sem_give';
function mem(id, label, m, base, size, psp) {
  const rows = [];
  const addrs = Object.keys(m).map(Number).sort((a, b) => a - b);
  for (const a of addrs) rows.push({ id: 'w' + a.toString(16), at: a, size: 4, label: m[a].label, val: m[a].val, cls: m[a].cls || 'good' });
  if (!rows.length) rows.push({ id: 'empty', at: base + size - 4, size: 4, label: '（沒有系統呼叫的資料）', val: '', cls: 'ff' });
  const inside = psp >= base && psp < base + size;
  // PSP 指在沒畫出的格子時補一列，箭頭才有落點
  if (inside && !m[psp]) rows.push({ id: 'sp', at: psp, size: 4, label: '（PSP 位置）', val: '', cls: 'ff' });
  rows.sort((a, b) => a.at - b.at);
  return { id, shape: 'memory', label, rows, ptrs: inside ? { PSP: psp } : {} };
}
function snap(hl = {}) {
  const values = {
    user: userTxt, svc: svcTxt, 'cpu.ctl': hx(s.ctl), 'cpu.psp': hx(s.psp), 'cpu.ipsr': String(s.ipsr),
    ustk: s.psp < PRIV_START ? 'PSP 在這裡' : 'PSP 不在這裡', pstk: s.psp >= PRIV_START ? 'PSP 在這裡' : '沒在用',
  };
  for (const k of hl.w || []) values[k] = [values[k], 'hw'];
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items: [mem('p', '特權堆疊 ' + hx(PRIV_START) + '–' + hx(PRIV_START + SIZE), s.p, PRIV_START, SIZE, s.psp),
                  mem('u', 'alice_stack（user 可寫）', s.u, 0x20002c00, SIZE, s.psp)] },
  };
}
function st(anchor, text, o = {}) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

T.phase('① 進去');
st('inv.svc', `呼叫前：<code>PSP</code> 是 ${hx(s.psp)}，在 alice 自己的堆疊裡；<code>CONTROL</code> 是 <code>0x3</code>。`, {
  short: '呼叫前', simple: '出發前：在自己的桌上，權限低。',
  hl: { focus: ['cpu.psp', 'cpu.ctl'] }, deep: `這裡的 PSP 是硬體壓資料之前的值，${hx(ORIG)}。總覽頁寫的 <code>0x20002fd8</code> 是剛進包裝函式時的值；函式開頭又壓了 4 個暫存器（16 B）。`,
});
s.psp = userFrame; s.ipsr = 11; s.ctl = 0x1; svcTxt = 'z_arm_svc'; userTxt = '停在 svc';
WORDS.forEach((w, i) => put(s.u, userFrame + i * 4, v[w], '壓好的 ' + w));
st('inv.svc', `<code>svc 3</code> 觸發例外。硬體把 8 個字壓到 alice 的堆疊，<code>PSP</code> 降到 ${hx(s.psp)}。`, {
  short: '硬體壓 8 字', simple: '硬體自動在客人的桌上留一張紙條，寫好回程資料。',
  hl: { w: ['cpu.psp', 'cpu.ipsr', 'cpu.ctl'], active: ['u-svc'], focus: ['ustk'] },
});
const top = PRIV_START + SIZE;
const ip = top - 8 - FRAME;
st('svc.size', `核心讀執行緒的 <code>priv_stack_start</code>（${hx(PRIV_START)}），加上大小 1024，得到頂端 ${hx(top)}。`, {
  short: '算出頂端', simple: '找到自己那張桌子的邊緣。',
  hl: { r: [], focus: ['pstk'] },
});
st('svc.sub', `從頂端往下留 8 個位元組，再留 32 個位元組：<code>ip</code> = ${hx(ip)}。`, {
  short: '留 40 個位元組', simple: '先空出放紙條副本和兩個備忘的位置。',
  hl: { focus: ['pstk'] },
});
assert.strictEqual(ORIG, num(/\[psp\]=0x([0-9a-f]+)/), '原本的堆疊指標和 GDB 不同');
put(s.p, ip, hx(ORIG), '原 user SP'); put(s.p, ip + FRAME, hx(ORIG), '原 user SP（副本）');
st('svc.orig', `把 alice 原本的堆疊指標 ${hx(ORIG)} 記下來（寫兩處，回程用上面那一格）。`, {
  short: '記下原堆疊', simple: '先記住客人原本坐在哪裡。',
  hl: { w: ['pstk'], active: ['svc-pstk'], focus: ['pstk'] },
});
WORDS.slice(0, 6).forEach((w, i) => put(s.p, ip + i * 4, v[w], '副本 ' + w));
put(s.p, ip + 28, v.xPSR, '副本 xPSR');
st('svc.cpy', '把前面幾個字抄到特權堆疊。<code>pc</code> 那一格先不抄。', {
  short: '抄過去', simple: '把紙條抄一份到自己的桌上。',
  hl: { w: ['pstk'], active: ['svc-ustk', 'svc-pstk'], focus: ['pstk'] },
});
assert.strictEqual(LR, num(/\[psp\+4\]=0x([0-9a-f]+)/), '返回位址和 GDB 不同');
put(s.p, ip + FRAME + 4, hx(LR), '原本的 lr');
st('svc.lr', `把 alice 原本的 <code>lr</code>（${hx(LR)}）存到 <code>ip+36</code>。`, {
  short: '存 lr', simple: '再抄下客人的一個暫存器 lr，回程原樣還她。', hl: { w: ['pstk'], focus: ['pstk'] },
  deep: '這個 <code>lr</code> 不是回到 alice 的位址；回程跳的是硬體壓的 <code>pc</code>（放在 <code>r8</code>）。r8 在這裡是 32（紙條大小），加 4 成為 36。副本和原本的 6 個字是用兩次 <code>ldmia</code>/<code>stmia</code> 抄的。',
});
put(s.p, ip + 24, 'z_arm_do_syscall', '副本 pc（改掉）'); s.p[ip + 24].cls = 'need';
st('svc.pc', '副本的 <code>pc</code> 那一格寫 <code>z_arm_do_syscall</code>，不是 alice 的下一行。', {
  short: '改返回位址', simple: '紙條上的「回到哪裡」改成核心的辦事處。',
  hl: { w: ['pstk'], active: ['svc-pstk'], focus: ['pstk'] },
  ask: '例外結束時，CPU 會跳到哪裡？', answer: '跳到 <code>z_arm_do_syscall</code>：硬體只看 <code>PSP</code> 指到的那一份，它的 <code>pc</code> 已經改過。',
});
s.psp = ip;
st('svc.psp', `<code>msr PSP, ip</code>：<code>PSP</code> 變成 ${hx(s.psp)}，硬體返回時會看特權堆疊。`, {
  short: 'PSP 換到特權堆疊', simple: '不在客人的桌上辦事，換到只有員工能碰的桌子。', hl: { w: ['cpu.psp'], focus: ['cpu.psp'] },
});
s.ctl = 0x0;
st('svc.ctl', '清掉 <code>CONTROL</code> 的 bit 0（nPRIV）。例外處理中 bit 1 讀出來本來就是 0。', {
  short: '清掉 nPRIV', simple: '換上員工證。', hl: { w: ['cpu.ctl'], focus: ['cpu.ctl'] },
});
s.psp = ip + FRAME; s.ipsr = 0; s.ctl = 0x2; svcTxt = 'z_arm_do_syscall';
assert.strictEqual(s.psp, num(/do_syscall: .* psp=0x([0-9a-f]+)/), 'PSP 和 GDB 不同');
for (let i = 0; i < 8; i++) delete s.p[ip + i * 4];
st('svc.bx', `<code>bx lr</code> 結束例外：硬體取走 32 個位元組，<code>PSP</code> 升到 ${hx(s.psp)}，跳到 <code>z_arm_do_syscall</code>。`, {
  short: '進到特權模式', simple: '門關上了，現在是員工在辦事。',
  hl: { w: ['cpu.psp', 'cpu.ipsr', 'cpu.ctl'], focus: ['cpu.psp'] },
});
T.phase('② 出來');
put(s.p, s.psp - 12, '—', '參數 5、6 與 ssf');
s.psp -= 12;
st('ds.push', '<code>z_arm_do_syscall</code> 在特權堆疊上放參數 5、6 和 <code>ssf</code>，然後呼叫處理函式（檢查與 <code>k_sem_give</code> 本身都在這塊堆疊上跑）。', {
  short: '處理函式執行中', simple: '在自己的桌上辦事。', hl: { w: ['cpu.psp'], focus: ['pstk'] },
});
delete s.p[s.psp]; s.psp = num(/back in user: .* psp=0x([0-9a-f]+)/); assert.strictEqual(s.psp, ORIG);
for (const k of Object.keys(s.u)) delete s.u[k];
st('ds.psp', `處理完，從特權堆疊讀回原本的 user 堆疊指標，<code>PSP</code> 回到 ${hx(s.psp)}。這時 <code>CONTROL</code> 還是特權。`, {
  short: '回到 user 堆疊', simple: '回到客人的桌子，員工證還沒脫。', hl: { w: ['cpu.psp'], focus: ['cpu.psp'] },
});
s.ctl = 0x3;
st('ds.ctl', '把 <code>CONTROL</code> bit 0 設回 1。從下一條指令起是非特權。', {
  short: '放下特權', simple: '交回員工證。', hl: { w: ['cpu.ctl'], focus: ['cpu.ctl'] },
  ask: '這一步要放在換回 user 堆疊之前還是之後？為什麼？', answer: '之後。上一步讀的是特權堆疊上的值，非特權讀不到那塊記憶體；畫面上 <code>PSP</code> 已經回到 alice_stack。',
});
userTxt = 'svc 的下一行'; svcTxt = '—';
st('ds.bx', `跳回 <code>${hx(RET)}</code>，<code>svc</code> 的下一條指令。alice 的堆疊、身分都和呼叫前一樣。`, {
  short: '回到 alice', simple: '回到原本的地方，好像什麼都沒發生。', hl: { active: ['chk-user'].slice(0, 0), focus: ['user'] },
});
T.emit(path.join(__dirname, 'stack.html'));
