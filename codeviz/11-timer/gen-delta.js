// detail：timeout_list 插入、取消與到期逐步改了什麼。狀態由下面的 port 算出，
// 和 verify/ch11-list、ch11-expire、ch11-cancel 的 GDB 輸出比對，不一致就失敗。
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'detail',
  title: 'Ch11 細看：差分串列怎麼插入、到期、取消',
  gist: '每個節點只記和前一個差多少，時間一過只要改排頭。',
  variant: 'B12：qemu_cortex_m3 / 本 repo 的 apps/timeout，Zephyr 4.5.99（commit f6d6c71e94a），#if 依 build-timeout/zephyr/.config 灰化（DLIST backend、單核、TICKLESS）',
  scale: '不是縮小版：節點名稱、順序和 tick 數都是 apps/timeout 的 lab_three 與 lab_cancel。curr_tick 從 103 開始，是 GDB 讀到的值。',
  notes: [
    '狀態由本頁的 JavaScript port 執行 z_timeout_q_insert、z_timeout_q_advance、z_timeout_q_pop_due、z_timeout_q_remove 與通報迴圈算出。',
    '插入、每次到期後和取消後的串列，會和 verify/ch11-list、ch11-expire、ch11-cancel 的 GDB 輸出比對。',
    '取消那一段省略重新排下一次中斷的步驟。不涵蓋其他 timeout backend 和多核。',
    '文字詳解見 codestory/11-timer/ 第 2、4 回。',
  ],
  up: { href: 'overview.html', label: '回總覽' },
});

const TO = 'zephyr/kernel/timeout.c', LS = 'zephyr/kernel/timeout/list.h', TM = 'zephyr/kernel/timer.c';
T.fn('add', { file: TO, name: 'z_add_timeout()', start: 176 })
 .fn('ins', { file: LS, name: 'z_timeout_q_insert()', start: 44 })
 .fn('rem', { file: LS, name: 'z_timeout_q_remove()', start: 66 })
 .fn('adv', { file: LS, name: 'z_timeout_q_advance()', start: 128 })
 .fn('pop', { file: LS, name: 'z_timeout_q_pop_due()', start: 143 })
 .fn('ann', { file: TO, name: 'sys_clock_announce_locked()', start: 359 })
 .fn('exp', { file: TM, name: 'z_timer_expiration_handler()', start: 116 });
T.anchors({
  'add.rel': ['add', 211, 'dticks = timeout.ticks + ticks_elapsed +'],
  'ins.set': ['ins', 48, 'to->dticks = dticks;'],
  'ins.bef': ['ins', 51, 't->dticks -= to->dticks;'],
  'ins.sub': ['ins', 55, 'to->dticks -= t->dticks;'],
  'ins.app': ['ins', 58, 'sys_dlist_append(&timeout_list, &to->node);'],
  'ann.gap': ['ann', 387, 'int32_t dt = z_timeout_q_next_gap();'],
  'ann.cur': ['ann', 407, 'curr_tick += dt;'],
  'ann.call': ['ann', 417, 'handler(t);'],
  'adv.sub': ['adv', 133, 't->dticks -= dt;'],
  'pop.rm': ['pop', 151, 'sys_dlist_remove(&t->node);'],
  'rem.add': ['rem', 72, 'n->dticks += to->dticks;'],
  'rem.rm': ['rem', 74, 'sys_dlist_remove(&to->node);'],
});

T.panel({ id: 'map', type: 'diagram', title: '誰在動串列', layout: LAYOUT, show: ['app', 'core', 'list', 'tick', 'cb', 'start', 'ins', 'tk', 'fn'],
  legend: '細看頁只留和串列有關的方框。' })
 .panel({ id: 'ds', type: 'ds', title: 'timeout_list', legend: '左邊是排頭。每格裡「+」後面的數字是 dticks：和前一格差幾個 tick。' })
 .panel({ id: 'v', type: 'kv', title: '變數與累加值' });

// ── port ──────────────────────────────────────────────
let list = [], curr = 103, remaining = 0, evt = '', fnv = '', appv = '';
const exp = (f) => fs.readFileSync(path.join(__dirname, `../../verify/${f}.expected`), 'utf8');
const txt = () => list.map((n) => `${n.name}=${n.d}`).join(' ');
function check(file, l = txt()) {
  assert(exp(file).split('\n').some((x) => x.includes(`list: ${l} `) || x.includes(`list: ${l}  `)), `${file} 沒有「${l}」`);
}
const abs = () => { let a = 0; return list.map((n) => `${n.name}:${(a += n.d)}`).join(' ') || '—'; };

function snap(hl = {}) {
  const cells = list.map((n) => [`${n.name} +${n.d}`, (hl.w || []).includes(n.name) ? 'need hw' : (hl.r || []).includes(n.name) ? 'good hr' : 'good']);
  while (cells.length < 4) cells.push(null);
  return {
    map: { active: hl.active || [], focus: hl.focus || [], values: {
      app: appv || '—', core: evt || '—', list: txt() || '空', 'tick.cur': String(curr), cb: fnv || '—' } },
    ds: { items: [{ id: 'q', shape: 'array', label: 'timeout_list（排頭 → 尾）', cells, index: false }] },
    v: { curr_tick: curr, '剩下要通報的 tick': remaining, '還要等幾個 tick（累加）': abs(), '到期的絕對 tick': hl.stale ? '（下一步更新 curr_tick 後才正確）' : list.length ? (() => { let a = curr; return list.map((n) => `${n.name}:${(a += n.d)}`).join(' '); })() : '—' },
  };
}
function st(anchor, text, o = {}) {
  T.step(anchor, text, { exec: 'run', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite, ask: o.ask, answer: o.answer, P: snap(o.hl) });
}

// ── 插入 ──────────────────────────────────────────────
function insert(name, dticks, who) {
  const to = { name, d: dticks };
  appv = who; evt = `z_add_timeout(${name})`;
  st('add.rel', `${who}。<code>z_add_timeout</code> 算出 <code>dticks = ${dticks}</code>（要等的 tick 數加 1）。`, {
    short: `${name}：算出 ${dticks}`, simple: `先算出還要等幾格：${dticks}。`, hl: { active: ['start'], focus: ['app'] },
  });
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t.d > to.d) {
      t.d -= to.d; list.splice(i, 0, to);
      st('ins.bef', `${t.name} 比 ${name} 晚。${name} 插在它前面，${t.name} 的差值改成 <code>${t.d}</code>。`, {
        short: `${name} 插到 ${t.name} 前`, simple: '新來的比較早，插在前面，後面那格的差值變小。',
        hl: { w: [name, t.name], active: ['ins'], focus: ['list'] },
      });
      return;
    }
    to.d -= t.d;
    st('ins.sub', `${t.name} 比較早（或同時）。${name} 的數字減掉 ${t.name} 的 ${t.d}，剩 <code>${to.d}</code>，往後走。`, {
      short: `${name} 走過 ${t.name}`, simple: '前面的人已經代表一段時間，自己的數字扣掉它。', hl: { r: [t.name], focus: ['list'] },
    });
  }
  list.push(to);
  st(list.length === 1 ? 'ins.set' : 'ins.app', `${name} ${list.length === 1 ? '是第一個節點，直接存' : '接在尾端，存'} <code>${to.d}</code>。`, {
    short: `${name} 接上`, simple: list.length === 1 ? '排進隊伍，現在排第一。' : '走到最後，接在尾巴。', hl: { w: [name], active: ['ins'], focus: ['list'] },
  });
}

T.phase('① 依序插入 A、B、C 和 main');
evt = ''; appv = 'k_msleep(10) 剛醒';
insert('A', 5, 'main 啟動 A（40 ms）'); check('ch11-list');
insert('B', 3, 'main 啟動 B（20 ms）'); check('ch11-list');
insert('C', 10, 'main 啟動 C（90 ms）'); check('ch11-list');
insert('main', 16, 'main 呼叫 k_msleep(150)'); check('ch11-list');

// ── 到期 ──────────────────────────────────────────────
T.phase('② 四次中斷，節點一個一個離開');
appv = '睡眠中';
const spans = [];
while (list.length) {
  fnv = '';
  remaining = list[0].d; spans.push(remaining); evt = `通報 ${remaining} 個 tick`;
  const dt = list[0].d;
  st('ann.gap', `SysTick 中斷通報 <code>${remaining}</code> 個 tick。迴圈讀排頭 ${list[0].name} 還差 <code>${dt}</code> 格。`, {
    short: `通報 ${remaining}`, simple: `鬧鐘響了，已經過了 ${remaining} 格。`, hl: { r: [list[0].name], focus: ['core'] },
    ...(spans.length === 1 ? { ask: '過了 3 格。串列是 B=3、A=2、C=5、main=6，要改幾個節點的數字？', answer: '<b>只改排頭 B</b>。A 記的是「比 B 晚 2 格」，B 走掉之後這句話仍然成立。' } : {}),
  });
  list[0].d -= dt;
  st('adv.sub', `只有排頭扣掉 ${dt}，變成 <code>0</code>。其他節點不動。`, {
    short: `${list[0].name} 歸零`, simple: '只改排頭，到期的人離開。', hl: { w: [list[0].name], active: ['ins'], focus: ['list'], stale: true },
  });
  curr += dt; remaining -= dt;
  st('ann.cur', `<code>curr_tick</code> 走到 <code>${curr}</code>。`, { short: `curr_tick=${curr}`, simple: '核心的時鐘跟著走到這一格。', hl: { active: ['tk'], focus: ['tick.cur'] } });
  const t = list.shift();
  st('pop.rm', `${t.name} 的 dticks 是 0，從串列摘下。新的排頭的差值本來就是從 ${t.name} 算起，現在剛好從此刻算起。`, {
    short: `摘下 ${t.name}`, simple: '到期的人離開隊伍，下一個的數字自然正確。', hl: { active: ['ins'], focus: ['list'] },
  });
  if (list.length) check('ch11-expire');
  fnv = t.name === 'main' ? 'z_thread_timeout(main)' : `expiry_fn(${t.name})`;
  st('ann.call', `呼叫 ${t.name} 節點裡的函式：${t.name === 'main' ? '<code>z_thread_timeout</code>，把睡著的 main 放回 ready queue' : `<code>z_timer_expiration_handler</code>，再呼叫你的 <code>${fnv}</code>`}。`, {
    short: `呼叫 ${t.name} 的 fn`, simple: '執行它交代的事。', hl: { active: ['fn'], focus: ['cb'] },
  });
}
assert.deepStrictEqual(spans, [3, 2, 5, 6]); assert.equal(curr, 119);

// ── 取消 ──────────────────────────────────────────────
T.phase('③ 另一輪：停掉排在中間的 A');
curr = 121; fnv = ''; evt = 'z_try_abort_timeout(A)'; appv = 'k_timer_stop(&tm_a)';
list = [{ name: 'B', d: 3 }, { name: 'A', d: 2 }, { name: 'C', d: 5 }];
check('ch11-cancel');
list[2].d += list[1].d;
st('rem.add', '停掉 A 之前，先把它的 <code>2</code> 加到下一個節點 C：<code>5 + 2 = 7</code>。這一步之後、摘掉 A 之前，串列暫時多算了 2。', {
  short: 'A 的差值併給 C', simple: '離開之前，把自己代表的那段時間交給後面的人。', hl: { r: ['A'], w: ['C'], active: ['ins'], focus: ['list'] },
  ask: '直接把 A 拿掉，C 的到期時間會怎樣？', answer: '會提早 2 格：C 的 5 是「比 A 晚 5 格」。所以要先把 A 的 2 加給 C。',
});
list.splice(1, 1);
st('rem.rm', '摘掉 A。C 仍在 <code>3 + 7 = 10</code> 格後到期。', {
  short: '摘掉 A', simple: '其他人的到期時間沒有變。', hl: { active: ['ins'], focus: ['list'] },
});
check('ch11-cancel');
T.emit(__dirname + '/delta.html');
