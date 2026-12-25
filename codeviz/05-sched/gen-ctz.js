// detail：MULTIQ 的 bitmask + __builtin_ctz 選人。狀態由下面的 port 實際執行 z_priq_mq_add/remove/best 算出；
// 輸入是 B7 的真實順序（main、thread_b、thread_a 加入；main、thread_b、thread_a 依序離開），最後換一個輸入驗證 ctz。
'use strict';
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch5 細看：bitmask 加 ctz 選出下一個執行緒',
  gist: '每個優先級一條排隊的串列，再用一個位元圖（bitmask）記住哪幾條有人；找最重要的那條只要找最低位的 1。',
  variant: 'B7：qemu_cortex_m3 / samples/synchronization，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-sync/zephyr/.config 灰化（SCHED_MULTIQ=y、多核（SMP）沒開）',
  scale: '不是縮小版：32 個優先級、1 個 32 位元字和 B7 相同。只畫出 queues[16]～[31]；0～15 是 cooperative 優先級，B7 沒有執行緒用到，永遠是空的。',
  notes: [
    '狀態由本頁的 JavaScript port 執行 z_priq_mq_add、z_priq_mq_remove、z_priq_mq_best_queue_index、z_priq_mq_best 算出；rbit 和 clz 也逐位元計算。',
    '前 15 步（① 到 ④）的輸入順序和結果，與 GDB 在 B7 上量到的 bitmask（0x10000、0x810000、0x800000、0x0）和格號（31、16、23、31）一致。',
    '第 16 步讓 thread_a 睡醒，這一步的值只由 port 算出，沒有用 GDB 量。',
    '最後兩步是換一個輸入：假想一個 prio -3 的 cooperative 執行緒 X 進來，B7 沒有這個執行緒。',
    '不涵蓋：多核（SMP；每次重算、不快取）、CPU mask、時間片的 yield（只是同一格內移到隊尾，不動 bitmask）。',
    '文字詳解見連載第 4、5 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});

const PQ = 'zephyr/kernel/include/priority_q.h';
const MX = 'zephyr/include/zephyr/sys/math_extras_impl.h';
T.fn('info', { file: PQ, name: 'get_prio_info()', start: 279 })
 .fn('bqi', { file: PQ, name: 'z_priq_mq_best_queue_index()', start: 291 })
 .fn('init', { file: PQ, name: 'z_priq_mq_init()', start: 305 })
 .fn('add', { file: PQ, name: 'z_priq_mq_add()', start: 316 })
 .fn('rem', { file: PQ, name: 'z_priq_mq_remove()', start: 331 })
 .fn('best', { file: PQ, name: 'z_priq_mq_best()', start: 356 })
 .fn('ctz', { file: MX, name: 'u32_count_trailing_zeros()', start: 233 })
 .fn('next', { file: 'zephyr/kernel/sched.c', name: 'next_up()', start: 53 });

T.anchors({
  'init.ci':  ['init', 312, 'q->cached_queue_index = K_NUM_THREAD_PRIO - 1;'],
  'info.off': ['info', 284, 'ret.offset_prio = old_prio - K_HIGHEST_THREAD_PRIO;'],
  'add.app':  ['add', 321, 'sys_dlist_append(&pq->queues[pos.offset_prio], &thread->base.qnode_dlist);'],
  'add.bit':  ['add', 322, 'pq->bitmask[pos.idx] |= BIT(pos.bit);'],
  'add.ci':   ['add', 326, 'pq->cached_queue_index = pos.offset_prio;'],
  'add.cmp':  ['add', 325, 'if (pos.offset_prio < pq->cached_queue_index) {'],
  'rem.deq':  ['rem', 335, 'sys_dlist_dequeue(&thread->base.qnode_dlist);'],
  'rem.emp':  ['rem', 337, 'if (unlikely(sys_dlist_is_empty(&pq->queues[pos.offset_prio]))) {'],
  'rem.clr':  ['rem', 338, 'pq->bitmask[pos.idx] &= ~BIT(pos.bit);'],
  'rem.ci':   ['rem', 340, 'pq->cached_queue_index = z_priq_mq_best_queue_index(pq);'],
  'bqi.ctz':  ['bqi', 297, 'return i * NBITS + TRAILING_ZEROS(pq->bitmask[i]);'],
  'bqi.none': ['bqi', 302, 'return K_NUM_THREAD_PRIO - 1;'],
  'ctz.b':    ['ctz', 235, 'return (x == 0) ? 32 : __builtin_ctz(x);'],
  'best.ci':  ['best', 361, 'unsigned int index = pq->cached_queue_index;'],
  'best.hd':  ['best', 364, 'sys_dnode_t *n = sys_dlist_peek_head(&pq->queues[index]);'],
  'next.idle': ['next', 65, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰寫了哪一格', layout: LAYOUT,
  legend: '值由本頁的 port 算出。實線外框 = 這一步寫入，虛線 = 讀取。' })
 .panel({ id: 'ds', type: 'ds', title: 'queues[16..31] 與 bitmask 的對應位元',
  legend: '上排是每一格的串列（排頭在左），下排是同一個格號在 bitmask 裡的位元；ci 指向 cached_queue_index。這裡左邊是低位（第 16 位），和「數值」面板的二進位寫法相反。' })
 .panel({ id: 'kv', type: 'kv', title: '數值' });

// ── port ──────────────────────────────────────────────
const K_HIGHEST = -16, NPRIO = 32, NBITS = 32;
const prioOf = { main: 0, thread_b: 7, thread_a: 7, idle: 15, X: -3 };
const s = { q: Array.from({ length: NPRIO }, () => []), bm: 0, ci: 0, cache: '—', cur: '_thread_dummy', src: null, rbit: null, clz: null, evt: '' };
const info = (p) => { const off = p - K_HIGHEST; return { off, idx: Math.floor(off / NBITS), bit: off % NBITS }; };
const rbit = (x) => { let r = 0; for (let i = 0; i < 32; i++) if (x & (1 << i)) r |= 1 << (31 - i); return r >>> 0; };
const clz = (x) => Math.clz32(x);
function bestIndex() {                         // z_priq_mq_best_queue_index，PRIQ_BITMAP_SIZE = 1
  if (s.bm !== 0) { s.src = s.bm; s.rbit = rbit(s.bm); s.clz = clz(s.rbit); return s.clz; }
  s.src = null; s.rbit = null; s.clz = null; return NPRIO - 1;
}
function init() { s.ci = NPRIO - 1; }
// 每一行 C 一個函式，讓子步驟各自只做自己那一行。
const addApp = (t) => { const p = info(prioOf[t]); s.q[p.off].push(t); return p; };
const addBit = (p) => { s.bm = (s.bm | (1 << p.bit)) >>> 0; };
const addCi = (p) => { if (p.off < s.ci) s.ci = p.off; };
function add(t) { const p = addApp(t); addBit(p); addCi(p); return p; }
const remDeq = (t) => { const p = info(prioOf[t]); s.q[p.off] = s.q[p.off].filter((x) => x !== t); return { p, empty: s.q[p.off].length === 0 }; };
const remClr = (p) => { s.bm = (s.bm & ~(1 << p.bit)) >>> 0; };
function remove(t) { const r = remDeq(t); if (r.empty) { remClr(r.p); s.ci = bestIndex(); } return r; }
const best = () => (s.q[s.ci][0] || null);
const nextUp = () => best() || 'idle';

// ── snapshot ──────────────────────────────────────────
const hex = (x) => '0x' + (x >>> 0).toString(16);
const qtxt = (i) => (s.q[i].length ? s.q[i].map((t) => t.replace('thread_', '')).join('→') : '空');
function snap(hl = {}) {
  const mk = (id, txt) => (hl.w || []).includes(id) ? [txt, 'hw'] : (hl.r || []).includes(id) ? [txt, 'hr'] : txt;
  const values = {
    'runq.q16': mk('runq.q16', qtxt(16)), 'runq.q23': mk('runq.q23', qtxt(23)), 'runq.q31': mk('runq.q31', qtxt(31)),
    'runq.bm': mk('runq.bm', hex(s.bm)), 'runq.ci': mk('runq.ci', String(s.ci)),
    'kern.cur': mk('kern.cur', s.cur), 'kern.cache': mk('kern.cache', s.cache),
    evt: s.evt, ctz: s.src === null ? '—' : `${hex(s.src)} → ${s.clz}`,   // 輸入的 bitmask → 格號，和總覽同一寫法
  };
  const idx = Array.from({ length: 16 }, (_, k) => String(16 + k));
  const qcells = idx.map((_, k) => { const i = 16 + k; return s.q[i].length ? [qtxt(i), (hl.cells || []).includes(i) ? 'need hw' : 'good'] : null; });
  const bcells = idx.map((_, k) => { const i = 16 + k; const on = (s.bm >>> i) & 1; return [String(on), (on ? 'good' : 'ff') + ((hl.bits || []).includes(i) ? ' hw' : '')]; });
  const cw = 52;   // 每一步同樣格寬，換步時格子不移動
  const items = [
    { id: 'queues', shape: 'array', label: 'queues[16..31]', cells: qcells, cw, index: idx, ptrs: s.ci >= 16 ? { ci: s.ci - 16 } : {} },
    { id: 'bits', shape: 'array', label: 'bitmask 第 16～31 位（左邊是低位）', cells: bcells, cw, index: idx },
  ];
  if (s.q[13].length) items.push({ id: 'q13', shape: 'array', label: 'queues[13]（X）', cells: [[qtxt(13), (hl.cells || []).includes(13) ? 'need hw' : 'good']], cw, index: ['13'], ptrs: s.ci === 13 ? { ci: 0 } : {} });
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values },
    ds: { items, focus: hl.dsf || [] },
    kv: { bitmask: hex(s.bm), '二進位第 23..16 位（左邊是高位）': ((s.bm >>> 16) & 0xff).toString(2).padStart(8, '0'),
          'rbit(bitmask)': s.rbit === null ? '—' : hex(s.rbit), 'clz(…) = 格號': s.clz === null ? '—' : s.clz,
          ...(s.q[13].length ? { '第 13 位': (s.bm >>> 13) & 1 } : {}),
          cached_queue_index: s.ci, 'queues[ci] 的排頭': best() || 'NULL', 'ready_q.cache': s.cache },
  };
}
function st(anchor, text, o = {}) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

// ── ① 開機：放進 main、thread_b ─────────────────────────
T.phase('① 開機：準備空佇列，放進 main 和 thread_b');
s.evt = 'z_sched_init'; init(); s.cache = 'main';
st('init.ci', `開機時 <code>z_priq_mq_init</code> 把 32 條串列都設成空的，<code>cached_queue_index</code> 設成 ${s.ci}（最後一格，idle 的優先級）。bitmask 是 0。接著 <code>prepare_multithreading</code> 先把 <code>ready_q.cache</code> 填成 main，因為 cache 不能是空的。`, {
  short: '初始化', simple: '開機時每一條隊伍都是空的，「目前最好的一格」先指向最後一格。',
  hl: { w: ['runq.q16', 'runq.q23', 'runq.q31', 'runq.ci', 'kern.cache'], focus: ['runq.ci'] },
  cite: [['zephyr/kernel/init.c', '_kernel.ready_q.cache = &z_main_thread;'], ['zephyr/kernel/init.c', 'the cache can never be NULL']],
  deep: '<code>_kernel</code> 在 .bss，原本全 0；<code>sys_dlist_init</code> 讓每條串列的 head、tail 指回自己。GDB：<code>z_cstart</code> 時格號是 0，<code>z_sched_init</code> 返回後是 31。',
});
s.evt = 'main 執行緒建立'; let p = addApp('main');
st('add.app', `main 的 prio 是 0，<code>get_prio_info</code> 算出格號 ${p.off}（0 − (−16)）。<code>z_priq_mq_add</code> 把它接到 queues[${p.off}] 的尾端。`, {
  short: 'main 進第 16 格', simple: '優先級加 16 就是格號，執行緒排到那一格的隊尾。',
  hl: { w: ['runq.q16'], active: ['a-q16'], focus: ['thr.main'], cells: [16] },
  deep: `位元的編號：字 ${p.idx}、第 ${p.bit} 位（${p.off} ÷ 32、${p.off} mod 32）。目前還沒有換人，current 仍是假的 <code>_thread_dummy</code>。`,
  cite: [[PQ, 'ret.bit = ret.offset_prio % NBITS;'], ['zephyr/kernel/init.c', 'z_dummy_thread_init(&_thread_dummy);']],
});
addBit(p);
st('add.bit', `同一個函式把 bitmask 的第 ${p.bit} 位設成 1：bitmask 從 0 變成 ${hex(s.bm)}。`, {
  short: '點亮第 16 位', simple: '位元圖上這一格的燈亮起來，表示這條隊伍有人。',
  hl: { w: ['runq.bm'], active: ['a-bm'], bits: [16] },
});
addCi(p);
st('add.ci', `16 比原本的格號 31 小（比較重要），所以 <code>cached_queue_index</code> 改成 ${s.ci}。這是放進去時唯一可能改格號的地方，只要一次比較。`, {
  short: '格號 31 → 16', simple: '新來的比原本最好的一格更重要，就直接把「最好的一格」改成它。',
  hl: { w: ['runq.ci'], focus: ['runq.ci'] },
  deep: 'GDB：換到 main 之後，<code>bg_thread_main</code> 入口 bitmask = <code>0x10000</code>、格號 16。',
});
s.evt = '啟動 thread_b'; s.cur = 'main'; p = add('thread_b');
st('add.cmp', `CPU 已經換到 main，由它的 <code>bg_thread_main</code> 啟動靜態執行緒。thread_b（prio 7）放進格號 ${p.off}，第 ${p.bit} 位亮起，bitmask = ${hex(s.bm)}。${p.off} 不比 ${s.ci} 小，格號不變。`, {
  short: 'thread_b 進第 23 格', simple: '比較不重要的人進來，只亮它的燈，最好的一格不變。',
  hl: { w: ['runq.q23', 'runq.bm', 'kern.cur'], r: ['runq.ci'], active: ['a-q', 'a-bm'], focus: ['thr.tb'], cells: [23], bits: [23] },
  deep: 'GDB：<code>main</code> 入口 bitmask = <code>0x810000</code>、格號 16。',
});

// ── ② main 在跑 ─────────────────────────────────────
T.phase('② main 啟動 thread_a');
s.evt = '啟動 thread_a'; p = add('thread_a');
st('add.app', `main 呼叫 <code>k_thread_start(&amp;thread_a_data)</code>。thread_a 也是 prio 7，接在 queues[${p.off}] 的 thread_b <b>後面</b>。第 ${p.bit} 位本來就是 1，bitmask 仍是 ${hex(s.bm)}。`, {
  short: 'thread_a 排在 b 後', simple: '同一格已經有人，新人排到他後面；燈本來就亮著，位元圖不變。',
  hl: { w: ['runq.q23'], active: ['a-q'], focus: ['thr.ta'], cells: [23] },
  ask: 'thread_a 加入後，bitmask 和 cached_queue_index 會變嗎？',
  answer: `都不變：第 23 位在上一步已經是 1（${hex(s.bm)}），而 23 不比格號 ${s.ci} 小。只有 queues[23] 多了一個人。`,
});
s.cache = nextUp();
st('best.hd', `<code>update_cache</code> 呼叫 <code>next_up</code>：讀格號 ${s.ci}、取 queues[${s.ci}] 的排頭，得到 ${s.cache}。main 是 preemptible，<code>should_preempt</code> 放行，cache 寫入的仍是 main，所以不換人。`, {
  short: '選人仍是 main', simple: '選人只看最好那一格的排頭，還是正在跑的主程式。',
  hl: { r: ['runq.ci', 'runq.q16'], w: ['kern.cache'], active: ['n-cache'], focus: ['kern.cache'] },
  deep: '單核時正在跑的執行緒也留在佇列裡，所以 main 仍在 queues[16]。GDB：<code>main.c</code> 的 <code>return 0;</code> 時 cache = <code>0x20000250</code>（main）。',
  cite: ['zephyr/kernel/sched.c', 'In uniprocessor mode, we can leave the current thread in'],
});

// ── ③ main 結束 ─────────────────────────────────────
T.phase('③ main 結束：第 16 格清空，重算格號');
s.evt = 'main 返回 → halt_thread'; let rr = remDeq('main');
st('rem.emp', `main 結束，<code>z_priq_mq_remove</code> 把它從 queues[16] 拆下。拆完這一格${rr.empty ? '<b>空了</b>' : '還有人'}，所以要清位元、重算格號。`, {
  short: 'main 離開', simple: '主程式結束、離開隊伍，它那一格變成空的。',
  hl: { w: ['runq.q16'], active: ['r-q'], focus: ['thr.main'] },
});
remClr(rr.p);
st('rem.clr', `清掉第 16 位：bitmask 從 0x810000 變成 ${hex(s.bm)}。格號還沒重算，仍是 ${s.ci}。`, {
  short: '熄掉第 16 位', simple: '那一格沒人了，就把它的燈熄掉。',
  hl: { w: ['runq.bm'], active: ['r-bm'], bits: [16] },
  deep: '機器碼是一條 <code>bic.w r3, r3, r6</code>（<code>0x15a8</code>，r6 = 1 &lt;&lt; 16）。',
});
const nci = bestIndex();
st('ctz.b', `重算最好的格號就是找 bitmask 最低位的 1。Cortex-M3 用兩條指令：<code>rbit</code> 把 ${hex(s.bm)} 前後顛倒成 ${hex(s.rbit)}，<code>clz</code> 從第 31 位往下數，數到第一個 1 之前有 ${s.clz} 個 0。`, {
  short: 'rbit + clz = 23', simple: '把位元前後顛倒，再從第 31 位往下數有幾個 0，就是最低那盞亮燈的位置。',
  hl: { active: ['r-ctz'], focus: ['ctz'] },
  deep: `第 23 位顛倒後到第 31 − 23 = 8 位，所以是 <code>0x100</code>；<code>clz(0x100)</code> = 32 − 9 = 23。objdump：<code>0x15b0 rbit r3, r3</code>、<code>0x15b4 clz r3, r3</code>。<code>x == 0</code> 的檢查被編譯成前一條 <code>cbz</code>。`,
  cite: [PQ, '#define TRAILING_ZEROS u32_count_trailing_zeros'],
});
s.ci = nci;
st('rem.ci', `結果 ${s.ci} 寫進 <code>cached_queue_index</code>。從現在起，選人時直接讀這一格，不用再算。`, {
  short: '格號 16 → 23', simple: '算出來的新位置記下來，之後選人直接用。',
  hl: { w: ['runq.ci'], active: ['c-ci'], focus: ['runq.ci'] },
  deep: '<code>str.w r3, [r0, #284]</code>：offset 284 就是 <code>cached_queue_index</code>（<code>0x200004f8</code> − <code>_kernel</code> 的 <code>0x200003dc</code>）。',
});
s.cache = nextUp(); s.cur = s.cache;
st('best.ci', `<code>next_up</code> 讀格號 ${s.ci}、取 queues[${s.ci}] 的排頭：${s.cache}。它比 thread_a 先排隊，所以先跑。`, {
  short: '選出 thread_b', simple: '選人只讀記下的位置，取那一格排第一的人。',
  hl: { r: ['runq.ci', 'runq.q23'], w: ['kern.cache', 'kern.cur'], active: ['n-cache'], focus: ['kern.cache', 'kern.cur'] },
  ask: 'main 結束後，下一個跑的是 thread_a 還是 thread_b？',
  answer: `thread_b：cached_queue_index 是 ${s.ci}，queues[${s.ci}] 的排頭是 thread_b（它比 thread_a 先加入）。GDB 在 <code>thread_b_entry_point</code> 讀到 cache = <code>0x20000060</code>。`,
});

// ── ④ 兩個執行緒依序停下 ──────────────────────────────
T.phase('④ thread_b 去等、thread_a 去睡：全空交給 idle');
s.evt = 'thread_b：k_sem_take'; rr = remove('thread_b');
s.cache = nextUp(); s.cur = s.cache;
st('rem.emp', `thread_b 去等 <code>thread_b_sem</code>，離開 queues[23]。這一格<b>還有</b> thread_a，所以不清位元、不重算：bitmask 仍是 ${hex(s.bm)}、格號仍是 ${s.ci}。下一個是 ${s.cache}。`, {
  short: 'thread_b 去等', simple: '同一格還有人，燈就繼續亮著，什麼都不用重算。',
  hl: { w: ['runq.q23', 'kern.cache', 'kern.cur'], r: ['runq.bm'], active: ['r-q23'], focus: ['thr.tb', 'kern.cur'], cells: [23] },
  ask: 'thread_b 離開後，bitmask 的第 23 位會被清掉嗎？',
  answer: `不會：拆下 thread_b 後 queues[23] 還有 thread_a，<code>sys_dlist_is_empty</code> 為假，跳過清位元。bitmask 仍是 ${hex(s.bm)}。`,
});
s.evt = 'thread_a：k_msleep'; rr = remove('thread_a');
st('bqi.none', `thread_a 去睡，queues[23] 空了，第 23 位清掉，bitmask = ${hex(s.bm)}。全 0 時不跑 rbit/clz，直接回傳 ${s.ci}。`, {
  short: '全空：格號 31', simple: '所有燈都熄了，「最好的一格」退回最後一格。',
  hl: { w: ['runq.q23', 'runq.bm', 'runq.ci'], active: ['r-bm'], focus: ['thr.ta'], bits: [23] },
  deep: '<code>k_msleep</code> 走的是 <code>z_sched_unready_locked</code> 裡內聯的另一份 remove：<code>0x136c cbz r3, 13b6</code> 跳到 <code>0x13b6 movs r3, #31</code>。',
});
s.cache = nextUp(); s.cur = s.cache;
st('next.idle', `queues[31] 永遠是空的（只有 idle 是 prio 15，而 idle 不進佇列），<code>z_priq_mq_best</code> 回傳 NULL，<code>next_up</code> 換成 ${s.cache}。`, {
  short: '交給 idle', simple: '最後一格永遠沒人排，取不到人就交給閒置執行緒。',
  hl: { r: ['runq.ci', 'runq.q31'], w: ['kern.cache', 'kern.cur'], active: ['n-cache'], focus: ['thr.idle', 'kern.cache', 'kern.cur'] },
  deep: 'GDB 停在 <code>idle</code>：bitmask = 0、格號 31、queues[31] 指回自己、cache = <code>0x200001b0</code>。',
});

// ── ⑤ 換一個輸入 ──────────────────────────────────────
T.phase('⑤ 換一個輸入：假想 prio −3 的執行緒');
s.evt = 'thread_a 睡醒'; p = add('thread_a');
s.cache = nextUp(); s.cur = s.cache;
st('add.ci', `先讓 thread_a 睡醒：放回第 ${p.off} 格，第 ${p.bit} 位亮起，bitmask = ${hex(s.bm)}；${p.off} 比 31 小，格號改成 ${s.ci}。idle 被換下，輪到 ${s.cache}。`, {
  short: 'thread_a 睡醒', simple: '有人醒來就排回自己那一格，燈亮起，最好的一格改成他那一格。',
  hl: { w: ['runq.q23', 'runq.bm', 'runq.ci', 'kern.cache', 'kern.cur'], active: ['a-q', 'a-bm'], focus: ['thr.ta', 'runq.ci'], cells: [23], bits: [23] },
});
s.evt = '（假想）X 變成能跑'; p = add('X');
s.cache = nextUp(); s.cur = s.cache;
st('add.ci', `假想再來一個 prio −3 的 cooperative 執行緒 X：格號 ${p.off}，第 ${p.bit} 位亮起，bitmask = ${hex(s.bm)}；${p.off} 比 23 小，格號直接改成 ${s.ci}。thread_a 可以被搶，所以 cache 也換成 X。`, {
  short: '假想 X 進第 13 格', simple: '更重要的人一進來，最好的一格立刻改成他那一格，不用搜尋。',
  hl: { w: ['runq.bm', 'runq.ci', 'kern.cache', 'kern.cur'], active: ['a-bm'], focus: ['runq.ci'], cells: [13], bits: [13] },
  ask: '若此時 X 離開、只剩 thread_a，rbit + clz 會算出幾？',
  answer: '23：清掉第 13 位後 bitmask 回到 0x800000，<code>rbit</code> 得 <code>0x100</code>，<code>clz</code> = 23。',
});
s.evt = '（假想）X 離開'; remove('X');
s.cache = nextUp(); s.cur = s.cache;
st('rem.ci', `X 離開，第 13 格空了，清位元後 bitmask = ${hex(s.bm)}，rbit = ${hex(s.rbit)}、clz = ${s.clz}，格號回到 ${s.ci}，又輪到 ${s.cache}。`, {
  short: 'X 離開：回到 23', simple: '有一格變空就重算一次，回到最低那盞亮燈的位置。',
  hl: { w: ['runq.bm', 'runq.ci', 'kern.cache', 'kern.cur'], active: ['r-ctz', 'c-ci'], focus: ['ctz', 'runq.ci'] },
});

T.emit(__dirname + '/ctz.html');
