// overview：alice 的兩次 k_sem_give。所有步驟為 narr；數值是 GDB 實測（verify/ch10-svc、ch10-deny）。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch10 一次系統呼叫的完整來回',
  gist: '權限低的程式敲核心的門，核心換到自己的桌子、查證件，通過才代做，做完原路送回。',
  lanes: ['alice（user）', '例外處理', '核心（特權）'],
  variant: 'B14：mps2/an385 / 本 repo 的 apps/userspace，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-user-app/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的位址與暫存器值是在 QEMU 上用 GDB 讀到的值。',
  notes: [
    '數值來源：verify/ch10-svc.expected 與 verify/ch10-deny.expected，可以用 verify/run.sh 重跑。',
    '兩個停點之間沒有另外量的欄位，沿用前一個停點的值。',
    '不涵蓋：執行期建立的物件、多核、FPU、參數超過 6 個的系統呼叫。',
    '文字詳解見 codestory/10-userspace/ 第 3～5 回。',
  ],
});

const GEN = 'build-user-app/zephyr/include/generated/zephyr/syscalls/';
const SVC = 'zephyr/arch/arm/core/cortex_m/svc.S', US = 'zephyr/arch/arm/core/userspace.S';
T.fn('wrap', { file: GEN + 'kernel.h', name: 'k_sem_give()（產生的）', start: 1115 })
 .fn('inv', { file: 'zephyr/include/zephyr/arch/arm/syscall.h', name: 'arch_syscall_invoke1()', start: 151 })
 .fn('svc', { file: SVC, name: 'z_arm_svc', start: 54, end: 488 })
 .fn('ret', { file: US, name: 'z_arm_do_syscall', start: 322, end: 620 })
 .fn('mrsh', { file: GEN + 'k_sem_give_mrsh.c', name: 'z_mrsh_k_sem_give()', start: 7 })
 .fn('find', { file: 'build-user-app/zephyr/kobject_hash.c', name: 'z_object_lookup()', start: 128, end: 150 })
 .fn('val', { file: 'zephyr/kernel/userspace/userspace.c', name: 'k_object_validate()', start: 978, end: 1015 })
 .fn('impl', { file: 'zephyr/kernel/sem.c', name: 'z_impl_k_sem_give()', start: 116 })
 .fn('oops', { file: 'zephyr/arch/arm/core/fatal.c', name: 'arch_syscall_oops()', start: 181 });
T.anchors({
  'wrap.trap': ['wrap', 1118, 'if (z_syscall_trap()) {'],
  'inv.svc': ['inv', 157, '__asm__ volatile("svc %[svid]'],
  'svc.num': ['svc', 75, 'ldrb r1, [r1, #-2]'],
  'svc.psp': ['svc', 415, 'msr PSP, ip'],
  'svc.ctl': ['svc', 461, 'msr CONTROL, r2'],
  'ret.disp': ['ret', 436, 'blx ip'],
  'mrsh.v': ['mrsh', 20, 'z_vrfy_k_sem_give(parm0.val);'],
  'find.cmp': ['find', 143, 'if (str == s)'],
  'val.perm': ['val', 995, 'if (unlikely(thread_perms_test(ko) == 0)) {'],
  'impl.cnt': ['impl', 127, 'sem->count += (sem->count != sem->limit) ? 1U : 0U;'],
  'ret.psp': ['ret', 491, 'msr PSP, ip'],
  'ret.ctl': ['ret', 536, 'msr CONTROL, ip'],
  'oops.z': ['oops', 189, 'z_arm_fatal_error(K_ERR_KERNEL_OOPS, &oops_esf);'],
});
T.panel({ id: 'map', type: 'diagram', title: '走到哪裡、誰寫了哪一格', layout: LAYOUT,
  legend: '實線外框 = 這一步寫入，虛線 = 讀取。' });

const D = 'stack.html';
const v = {
  user: '要 give', svc: '—', chk: '—', ustk: 'PSP 在這裡', pstk: '沒在用',
  'obj.name': '—', 'obj.type': '—', 'obj.perms': '—', 'sem.cnt': 'granted_sem: 0',
  'cpu.ctl': '0x3', 'cpu.psp': '0x20002fd8', 'cpu.ipsr': '0',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = (o.w || []).includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① 敲門');
st('wrap.trap', 'alice 呼叫 <code>k_sem_give(&amp;granted_sem)</code>。包裝函式先問 <code>z_syscall_trap()</code>：現在是 user mode 嗎？<code>CONTROL</code> 是 <code>0x3</code>，是。', {
  short: '我是 user 嗎', simple: '先看自己是什麼身分：權限低，不能自己動手。',
  set: { user: 'k_sem_give(&granted_sem)' }, r: ['cpu.ctl'], focus: ['cpu.ctl'],
});
st('inv.svc', '把 semaphore 位址放進 <code>r0</code>、號碼 84 放進 <code>r6</code>，執行 <code>svc 3</code>。硬體把 8 個字壓到 alice 的堆疊上，進入例外。', {
  short: 'svc 3', simple: '把要辦的事寫在紙上，按門鈴。',
  lane: 1, set: { svc: 'SVC 例外', ustk: '壓入 8 字，PSP=0x20002fa8', 'cpu.psp': '0x20002fa8', 'cpu.ipsr': '11', 'cpu.ctl': '0x1' }, w: ['ustk', 'cpu.psp', 'cpu.ipsr'], active: ['u-svc'], focus: ['ustk'],
  deep: '例外處理中 <code>CONTROL</code> 讀出來是 <code>0x1</code>：CPU 用 MSP，SPSEL 位元是 0；nPRIV 仍是 1。',
});
st('svc.num', '<code>z_arm_svc</code> 從壓好的返回位址往回 2 個位元組，讀出 <code>svc</code> 指令裡的數字 3：這是系統呼叫。', {
  short: '讀 svc 號碼', simple: '接待員看門鈴是哪一顆，知道是要辦事。',
  lane: 1, set: { svc: '號碼 3 = 系統呼叫' }, r: ['ustk'], active: ['svc-ustk'], focus: ['svc'],
});

T.phase('② 換桌子、拿通行證');
st('svc.psp', '核心在 alice 的特權堆疊上仿造一份返回資料，返回位址改成 <code>z_arm_do_syscall</code>，然後把 <code>PSP</code> 指過去。', {
  short: '換到特權堆疊', simple: '不在客人的桌上辦事，換到只有員工能碰的桌子。',
  lane: 1, set: { pstk: '仿造的返回資料', ustk: '壓好的 8 字', 'cpu.psp': '0x20003bd8' }, w: ['pstk', 'cpu.psp'], active: ['svc-pstk'], focus: ['pstk'],
  drill: { page: D, short: 'PSP 換到特權堆疊', label: '堆疊上到底放了什麼' },
});
st('svc.ctl', '清掉 <code>CONTROL</code> 的 bit 0，再用 <code>bx lr</code> 結束例外。結束後就在特權模式。', {
  short: '拿掉非特權', simple: '暫時換上員工證。',
  lane: 1, set: { 'cpu.ctl': '0x0（仍在例外中）' }, w: ['cpu.ctl'], focus: ['cpu.ctl'],
  drill: { page: D, short: '清掉 nPRIV', label: '什麼時候換權限' },
});
st('ret.disp', '<code>z_arm_do_syscall</code> 用號碼 84 查 <code>_k_syscall_table</code>，呼叫 <code>z_mrsh_k_sem_give</code>。', {
  short: '查表呼叫', simple: '依號碼找到負責的櫃台。',
  lane: 2, set: { svc: 'z_arm_do_syscall', 'cpu.ipsr': '0', 'cpu.ctl': '0x2', 'cpu.psp': '0x20003bf8', pstk: '處理函式的堆疊' }, r: ['cpu.psp'], active: ['svc-chk'], focus: ['chk'],
});

T.phase('③ 查證件');
st('mrsh.v', '解開參數，交給 <code>z_vrfy_k_sem_give</code>。手上只有一個數字 <code>0x20000938</code>。', {
  short: '交給檢查', simple: '櫃台只拿到一個編號，先查證再說。',
  lane: 2, set: { chk: 'z_vrfy：0x20000938' }, focus: ['chk'],
});
st('find.cmp', '<code>k_object_find</code> 在建置時產生的表裡算一次格號、比一次位址，找到 <code>granted_sem</code> 的那一筆。', {
  short: '查物件表', simple: '在事先印好的名冊上，一次翻到那一頁。',
  lane: 2, set: { chk: 'k_object_find', 'obj.name': '0x20000938', 'obj.type': '8 = SEM', 'obj.perms': '0x0001' }, r: ['obj.name'], active: ['chk-obj'], focus: ['obj.name'],
  ask: '如果 alice 傳的是 kernel_secret 的位址 0x20000868，表裡查得到嗎？',
  answer: '查不到：<code>kernel_secret</code> 是普通的 <code>uint32_t</code>，不是核心物件型別，建置時不會列進表。<code>k_object_find</code> 回 <code>NULL</code>，檢查回 <code>-EBADF</code>。（依程式碼推得，未實測。）',
});
st('val.perm', '<code>k_object_validate</code> 看型別、再看 <code>perms</code> 的 bit 0（alice 的編號是 0）：是 1，回傳 0。', {
  short: '看權限位元', simple: '名冊上寫著你可以用，放行。',
  lane: 2, set: { chk: 'validate = 0' }, r: ['obj.type', 'obj.perms'], active: ['chk-obj'], focus: ['obj.perms'],
});
st('impl.cnt', '通過了才到 <code>z_impl_k_sem_give</code>。沒人在等，<code>count</code> 從 0 變 1。', {
  short: 'count 加 1', simple: '代你把事情做完。',
  lane: 2, set: { chk: 'z_impl', 'sem.cnt': 'granted_sem: 1' }, w: ['sem.cnt'], active: ['chk-sem'], focus: ['sem.cnt'],
});

T.phase('④ 原路送回');
st('ret.psp', '處理函式返回後，<code>z_arm_do_syscall</code> 把 <code>PSP</code> 指回 alice 的堆疊。', {
  short: '換回原桌子', simple: '回到客人的桌子。',
  lane: 2, set: { 'cpu.psp': '0x20002fc8', pstk: '沒在用', ustk: 'PSP 回來了', chk: '—', svc: '返回中' }, w: ['cpu.psp'], focus: ['cpu.psp'],
  drill: { page: D, short: '回到 user 堆疊', label: '回程的最後幾步' },
});
st('ret.ctl', '把 <code>CONTROL</code> bit 0 設回 1，跳回 <code>svc</code> 的下一條指令。alice 繼續執行，身分和呼叫前一樣。', {
  short: '交回通行證', simple: '交回員工證，回到原本的身分。',
  lane: 2, set: { 'cpu.ctl': '0x3', user: 'k_sem_give 返回了', svc: '—' }, w: ['cpu.ctl'], active: ['chk-user'], focus: ['cpu.ctl'],
});

T.phase('⑤ 沒有鑰匙的那一次');
st('val.perm', 'alice 接著 <code>k_sem_give(&amp;other_sem)</code>，走同一條路。這次 <code>perms</code> 是 <code>0x0000</code>，<code>validate</code> 回 -1（<code>-EPERM</code>）。', {
  short: '權限是 0', simple: '名冊上沒有你的名字。',
  lane: 2, set: { user: 'k_sem_give(&other_sem)', svc: 'z_arm_do_syscall', ustk: '停在 svc', pstk: '處理函式的堆疊', chk: 'validate = -1', 'obj.name': '0x20000948', 'obj.perms': '0x0000', 'sem.cnt': 'other_sem: 0', 'cpu.psp': '特權堆疊', 'cpu.ctl': '0x2' }, r: ['obj.perms'], active: ['chk-obj'], focus: ['obj.perms'],
  ask: 'k_sem_give 沒有回傳值。沒通過時，alice 會收到什麼？',
  answer: '什麼都收不到。<code>K_OOPS</code> 讓核心中止 alice；畫面上 <code>perms</code> 是 <code>0x0000</code>。',
});
st('oops.z', '<code>K_OOPS</code> 呼叫 <code>arch_syscall_oops</code>，變成 Kernel oops。alice 被中止，<code>other_sem</code> 的 <code>count</code> 仍是 0。', {
  short: '中止 alice', simple: '不代做，直接請出去。',
  lane: 2, set: { chk: 'Kernel oops', user: '已中止' }, r: ['sem.cnt'], focus: ['user'],
});
T.emit(__dirname + '/overview.html');
