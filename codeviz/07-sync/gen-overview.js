// overview：B10 的 lab_wait_queue 與 lab_wait_timeout。所有步驟為 narr；關鍵停點的值是 GDB 實測（verify/ch07-lab、ch07-wait），其餘依原始碼推出，見 notes。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch7 等待與叫醒總覽：兩個人等同一個 semaphore',
  gist: '等的人關著門排進隊伍才睡，叫醒的人請出排頭並寫好答案；沒有人叫，鬧鐘會響。',
  lanes: ['main', 'wait_high / wait_low', 'SysTick'],
  variant: 'B10：qemu_cortex_m3 / 本 repo 的 apps/lab，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-lab/zephyr/.config 灰化；單核、WAITQ_SIMPLE=y',
  scale: '不是玩具規模：關鍵停點的值由 GDB 在 QEMU 上讀到，其餘依原始碼推出（見下方說明）。',
  notes: [
    '數值來源：verify/ch07-lab.expected 與 verify/ch07-wait.expected，可以用 verify/run.sh 重跑。',
    '兩個停點之間沒有另外量的欄位，沿用前一個停點的值。',
    '依原始碼推出、沒有另外量的值：low 開始等時的 BASEPRI、狀態、bitmask 0x400000 和 -11；main 睡著時的 SLEEPING；high、low 結束後的 DEAD；第二次 give 之後的狀態與 bitmask；逾時醒來時的 BASEPRI。',
    '不涵蓋：多核、mutex 與 message queue 各自的規則（Ch8）。',
    '文字詳解見連載第 1～6 回。',
  ],
});

const SCH = 'zephyr/kernel/sched.c', SEM = 'zephyr/kernel/sem.c', KSH = 'zephyr/kernel/include/ksched.h';
T.fn('take', { file: SEM, name: 'z_impl_k_sem_take()', start: 149 })
 .fn('pend', { file: SCH, name: 'z_pend_curr()', start: 348 })
 .fn('addq', { file: SCH, name: 'add_to_waitq_locked()', start: 263 })
 .fn('swap', { file: 'zephyr/arch/arm/include/cortex_m/kernel_arch_func.h', name: 'arch_swap()', start: 84 })
 .fn('give', { file: SEM, name: 'z_impl_k_sem_give()', start: 116 })
 .fn('wake', { file: KSH, name: 'z_sched_wake()', start: 368 })
 .fn('res', { file: SCH, name: 'reschedule()', start: 229 })
 .fn('tout', { file: SCH, name: 'z_thread_timeout()', start: 328 });
T.anchors({
  'take.cnt': ['take', 161, 'if (likely(sem->count > 0U)) {'],
  'take.pend': ['take', 176, 'ret = z_pend_curr(lock, key, &sem->wait_q, timeout);'],
  'pend.pend': ['pend', 376, 'pend_locked(_current, wait_q, timeout);'],
  'addq.add': ['addq', 275, '_priq_wait_add(&wait_q->waitq, thread);'],
  'swap.ul': ['swap', 98, 'irq_unlock(0);'],
  'swap.rv': ['swap', 110, 'return _current->arch.swap_return_value;'],
  'give.w': ['give', 124, 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {'],
  'wake.ret': ['wake', 376, 'z_thread_return_value_set_with_data(thread,'],
  'res.un': ['res', 235, 'k_spin_unlock(lock, key);'],
  'tout.wk': ['tout', 342, 'z_sched_wake_thread_locked(thread);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '關鍵停點的值由 GDB 在 B10 上讀到，其餘依原始碼推出。實線外框 = 和上一步不同的值，虛線 = 這一步讀取。執行緒那一欄的值是 thread_state。' });

const D = 'pend-wake.html';
const v = {
  'thr.main': '0x4 SLEEPING', 'thr.hi': '還沒啟動', 'thr.lo': '0x80 QUEUED', 'thr.idle': '—',
  evt: '', pend: '—', wake: '—', 'cpu.bp': '0x0', 'cpu.ipsr': '0',
  'sem.wq': '空', 'sem.cnt': '0', 'wtr.ret': '—', 'wtr.on': 'NULL', 'wtr.to': '沒有登記',
  'runq.q16': '空', 'runq.q21': '空', 'runq.q22': 'low', 'runq.bm': '0x400000', 'kern.cur': 'low', 'kern.cache': 'low',
};
function st(anchor, text, o) {
  Object.assign(v, o.set || {});
  const values = {};
  for (const [k, x] of Object.entries(v)) values[k] = Object.keys(o.set || {}).includes(k) && !['evt', 'pend', 'wake'].includes(k) ? [x, 'hw'] : (o.r || []).includes(k) ? [x, 'hr'] : x;
  T.step(anchor, text, { lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill, P: { map: { active: o.active || [], focus: o.focus || [], values } } });
}

T.phase('① low 先等');
st('take.cnt', 'main 啟動 low（優先級 6）後去睡。low 呼叫 <code>k_sem_take</code>，先關中斷，再檢查 <code>count</code>：是 0，要等。', {
  short: 'low 檢查 count', lane: 1, simple: '先把門關上，再檢查還有沒有名額；沒有，所以要等。',
  set: { evt: 'low：k_sem_take(K_FOREVER)', pend: 'k_sem_take', 'cpu.bp': '0x20' }, r: ['sem.cnt'], active: ['p-cnt'], focus: ['sem.cnt'],
  drill: { page: D, short: 'low：count 是 0', label: '第一個等待者，一步一步看' },
});
st('pend.pend', '<code>z_pend_curr</code> 把 low 從 ready queue 移到 <code>lab_sem</code> 的 wait queue，再換人。沒有人能跑，換成 idle。（方框是排好隊、寫好 -11、換成 idle 之後的樣子。）', {
  short: 'low 排隊後睡著', lane: 1, simple: '把自己從能跑的隊伍搬到等待的隊伍，然後睡著。',
  set: { pend: 'z_pend_curr', 'thr.lo': '0x2 PENDING', 'runq.q22': '空', 'runq.bm': '0x0', 'sem.wq': 'low', 'wtr.on': '&lab_sem.wait_q', 'wtr.ret': 'low: -11', 'cpu.bp': '0x0', 'kern.cur': 'idle', 'kern.cache': 'idle' },
  active: ['p-wq', 'p-bm'], focus: ['sem.wq'],
  deep: 'GDB：PendSV 時 head 和 tail 都是 low，low 的狀態是 <code>0x2</code>。',
});

T.phase('② high 後到，排在前面');
st('take.pend', 'main 睡醒後啟動 high（優先級 5），high 也來等。它帶著鎖進入 <code>z_pend_curr</code>：BASEPRI 是 <code>0x20</code>，high 還在 ready queue。', {
  short: 'high 帶著鎖進來', lane: 1, simple: '第二個人也來了，一樣關著門走進來。',
  set: { evt: 'high：k_sem_take(K_FOREVER)', 'thr.hi': '0x80 QUEUED', 'runq.q21': 'high', 'runq.bm': '0x200000', 'cpu.bp': '0x20', 'kern.cur': 'high', 'kern.cache': 'high', 'wtr.ret': 'high: —', 'wtr.on': 'NULL' },
  focus: ['cpu.bp', 'thr.hi'],
  drill: { page: D, short: 'high 進入等待', label: 'high 的等待' },
});
st('addq.add', '加入時依優先級比較：5 比 6 重要，所以 high 插到 low 前面。', {
  short: 'high 插到前面', lane: 1, simple: '比較重要的人後到，也排在前面。',
  set: { 'thr.hi': '0x2 PENDING', 'runq.q21': '空', 'runq.bm': '0x0', 'sem.wq': 'high → low', 'wtr.on': '&lab_sem.wait_q', 'kern.cache': 'idle' },
  active: ['p-wq', 'p-bm'], focus: ['sem.wq'],
  ask: 'low 先等，high（優先級 5）後到。誰排在前面？',
  answer: 'high：wait queue 依優先級排，不是依先來後到。GDB 讀到 head 是 high、tail 是 low。',
  drill: { page: D, short: 'high 插到前面', label: '插入時怎麼比較' },
});
st('swap.ul', '直到 <code>arch_swap</code> 的 <code>irq_unlock(0)</code>，中斷才打開。這時 high 已經在隊伍裡，從現在起進來的 ISR 呼叫 give，都找得到它。', {
  short: '換人時才開中斷', lane: 1, simple: '全部安排好了才打開門，同時換別人上場。',
  set: { pend: 'arch_swap', 'cpu.bp': '0x0', 'wtr.ret': 'high: -11', 'kern.cur': 'idle' }, active: ['p-ret'], focus: ['cpu.bp'],
  deep: 'GDB：在 <code>z_pend_curr</code> 開頭手動掛起 SysTick。它是中斷打開後第一個進來的例外（IPSR = 15），當時 high 的狀態是 <code>0x2</code>、在排頭。接著才是 PendSV（14）。',
  drill: { page: D, short: 'high 睡著', label: '打開中斷的那一刻' },
});

T.phase('③ main 叫醒兩個人');
st('give.w', 'main 醒來呼叫 <code>k_sem_give</code>。隊伍裡有人，所以直接叫醒排頭，<code>count</code> 不變。', {
  short: 'main 呼叫 give', simple: '有人在等，名額直接給他，不放回架上。',
  set: { evt: 'main：k_sem_give', pend: '—', wake: 'k_sem_give', 'thr.main': '0x80 QUEUED', 'runq.q16': 'main', 'runq.bm': '0x10000', 'kern.cur': 'main', 'kern.cache': 'main', 'cpu.bp': '0x20' },
  r: ['sem.cnt', 'sem.wq'], active: ['w-wq'], focus: ['sem'],
  drill: { page: D, short: 'main 呼叫 give', label: 'give 的兩條路' },
});
st('wake.ret', '<code>z_sched_wake</code> 做三件事：取出排頭 high、把回傳值從 -11 改成 0、放回 ready queue。', {
  short: '叫醒 high', simple: '請出排頭，把預先寫好的「失敗」改成「成功」，搬回能跑的隊伍。',
  set: { wake: 'z_sched_wake', 'sem.wq': 'low', 'thr.hi': '0x80 QUEUED', 'wtr.ret': 'high: 0', 'wtr.on': 'NULL', 'runq.q21': 'high', 'runq.bm': '0x210000' },
  active: ['w-ret', 'w-bm'], focus: ['wtr.ret', 'runq.bm'],
  ask: 'high 被叫醒後，count 會變成 1 嗎？',
  answer: '不會，仍是 0。名額直接交給 high，沒有經過 count。',
  drill: { page: D, short: '回傳值改成 0', label: '叫醒的每一步' },
});
st('res.un', '<code>z_reschedule</code> 比較 cache 和 current，都是 main（優先級 0）。不換人，main 接著做第二次 give，叫醒 low。', {
  short: '先不換人', simple: '叫醒了，但現在做事的人更重要，所以他先繼續。',
  set: { wake: 'z_reschedule', 'cpu.bp': '0x0', 'sem.wq': '空', 'thr.lo': '0x80 QUEUED', 'runq.q22': 'low', 'runq.bm': '0x610000' }, r: ['kern.cur', 'kern.cache'], focus: ['kern'],
  drill: { page: D, short: '不換人', label: '要不要換人的判斷' },
});
st('swap.rv', 'main 去睡，high 先跑，再輪到 low。各自從 <code>arch_swap</code> 的最後一行讀到 0，<code>k_sem_take</code> 回傳 0。', {
  short: 'high、low 依序醒來', lane: 1, simple: '從睡著的地方接著做，看到答案是「成功」。',
  set: { evt: 'main：k_msleep(20)', wake: '—', pend: 'arch_swap 返回', 'thr.main': '0x4 SLEEPING', 'runq.q16': '空', 'runq.bm': '0x600000', 'kern.cur': 'high', 'kern.cache': 'high' }, r: ['wtr.ret'], focus: ['wtr.ret'],
  deep: '序列埠：<code>wait_queue: order=HL ret=0,0</code>。',
});

T.phase('④ 沒有人叫，等到逾時');
st('pend.pend', '兩個等待者都結束了。main 用 <code>K_MSEC(20)</code> 等同一個 semaphore，除了排隊，還登記一個逾時。（方框是排好隊、寫好 -11、換成 idle 之後的樣子。）', {
  short: 'main 只等 20 ms', simple: '排隊的同時設好鬧鐘。',
  set: { evt: 'main：k_sem_take(K_MSEC(20))', pend: 'z_pend_curr', 'thr.main': '0x2 PENDING', 'thr.hi': '0x8 DEAD', 'thr.lo': '0x8 DEAD', 'sem.wq': 'main', 'wtr.ret': 'main: -11', 'wtr.on': '&lab_sem.wait_q', 'wtr.to': '計時中', 'runq.q21': '空', 'runq.q22': '空', 'runq.bm': '0x0', 'kern.cur': 'idle', 'kern.cache': 'idle' },
  active: ['p-wq', 'p-to'], focus: ['wtr.to'],
  drill: { page: D, short: 'main 登記逾時', label: '登記逾時' },
});
st('tout.wk', '時間到了，SysTick 呼叫 <code>z_thread_timeout</code>，把 main 放回 ready queue。它不改回傳值，所以 <code>k_sem_take</code> 回傳 -11（<code>-EAGAIN</code>）。', {
  short: '逾時醒來', lane: 2, simple: '沒有人來叫，鬧鐘自己響了，答案還是「失敗」。',
  set: { evt: 'SysTick：逾時到了', pend: '—', wake: 'z_thread_timeout', 'cpu.bp': '0x20', 'cpu.ipsr': '15', 'thr.main': '0x80 QUEUED', 'sem.wq': '空', 'wtr.on': 'NULL', 'wtr.to': '沒有登記', 'runq.q16': 'main', 'runq.bm': '0x10000', 'kern.cache': 'main' },
  r: ['wtr.ret'], active: ['w-wq', 'w-bm'], focus: ['wtr.ret'],
  ask: '沒有人 give，main 醒來後 k_sem_take 回傳什麼？',
  answer: '-11：睡前 <code>arch_swap</code> 就寫好了，逾時的路徑沒有改它。',
  deep: 'GDB：<code>ipsr=15</code>、<code>swap_ret=-11</code>；完成後 main 的狀態是 <code>0x80</code>、隊伍是空的。',
  drill: { page: D, short: '鬧鐘響了', label: '逾時的兩步' },
});
T.emit(__dirname + '/overview.html');
