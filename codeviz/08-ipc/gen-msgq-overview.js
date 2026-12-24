// overview：apps/ipc 的 ipc_msgq_demo。數值由本頁的小型 port 算出，和 verify/ch08-msgq.expected 比對。
'use strict';
const assert = require('assert');
const { trace } = require('./project');
const { VARIANT, checker } = require('./common');
const check = checker('ch08-msgq.expected');

const T = trace({
  kind: 'overview',
  title: 'Ch8 k_msgq 總覽：3 格緩衝區繞著圈放',
  gist: '訊息抄進固定大小的圈圈裡；滿了送的人等，空了收的人等，有人在等就直接交到他手上。',
  lanes: ['送的人', '收的人'],
  variant: VARIANT,
  scale: '不是縮小版：就是 apps/ipc 的 ipc_msgq，3 格、每格 4 B。值以十六進位顯示。',
  notes: ['狀態由本頁的 port 算出，產生頁面時和 verify/ch08-msgq.expected 比對。', '不涵蓋：k_msgq_put_front、逾時、多個等待者。', '文字詳解見 codestory/08-ipc/ 第 8 回。'],
});
const F = 'zephyr/kernel/msg_q.c';
T.fn('put', { file: F, name: 'put_msg_in_queue()', start: 154 })
 .fn('get', { file: F, name: 'z_impl_k_msgq_get()', start: 326 });
T.anchors({
  room: ['put', 172, 'if (msgq->used_msgs < msgq->max_msgs) {'],
  wslot: ['put', 212, 'slot = msgq->write_ptr;'],
  copy: ['put', 233, '(void)memcpy(slot, data, msg_size);'],
  full: ['put', 239, 'result = -ENOMSG;'],
  spend: ['put', 250, 'result = z_pend_curr(&msgq->lock, key, &msgq->wait_q, timeout);'],
  direct: ['put', 183, '(void)memcpy(pending_thread->base.swap_data, data,'],
  radv: ['get', 348, 'msgq->read_ptr = next;'],
  rcopy: ['get', 351, '(void)memcpy(data, slot, msg_size);'],
  take: ['get', 365, 'pending_thread = z_unpend_first_thread_locked(&msgq->wait_q);'],
  refill: ['get', 378, '(void)memcpy(slot, pending_thread->base.swap_data, msg_size);'],
  rpend: ['get', 395, 'result = z_pend_curr(&msgq->lock, key, &msgq->wait_q, timeout);'],
});
T.panel({ id: 'map', type: 'diagram', title: '誰在搬資料', layout: require('./layout-msgq'), legend: 'R = 下一筆要讀的格，W = 下一筆要寫的格。' })
 .panel({ id: 'ds', type: 'ds', title: '緩衝區攤平', legend: '同一塊記憶體畫成直線。灰色 = 已讀走，內容還在但不算資料。' });

const N = 3;
const q = { slots: [0, 0, 0], r: 0, w: 0, used: 0, wq: '空' };
let send = '—', recv = '—';
const live = (i) => (i - q.r + N) % N < q.used;
const put = (x) => { if (q.used === N) return false; q.slots[q.w] = x; q.w = (q.w + 1) % N; q.used++; return true; };
const get = () => { const x = q.slots[q.r]; q.r = (q.r + 1) % N; q.used--; return x; };
const h = (x) => '0x' + x.toString(16);
function snap(hl = {}) {
  const cells = q.slots.map((x, i) => (x ? [h(x), (live(i) ? 'need' : 'ff') + (hl.cell === i ? ' hw' : '')] : null));
  const values = { send, recv, 'mq.r': '第 ' + q.r + ' 格', 'mq.w': '第 ' + q.w + ' 格', 'mq.used': String(q.used), 'mq.wq': q.wq };
  for (const k of hl.w || []) values[k] = [values[k], 'hw'];
  return { map: { active: hl.active || [], focus: hl.focus || [], values, rings: { ring: { cells, ptrs: { R: q.r, W: q.w } } } },
    ds: { items: [{ id: 'buf', shape: 'array', label: 'buffer_start …', cells, ptrs: { R: q.r, W: q.w } }] } };
}
function st(anchor, text, o) {
  T.step(anchor, text, { lane: o.lane || 0, exec: 'run', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, deep: o.deep, P: snap(o.hl) });
}
const ring = (name) => check('ring ' + name, { R: q.r, W: q.w, used: q.used, slots: q.slots.map((x) => x.toString(16)).join(',') });

T.phase('① 放滿');
ring('start');
send = 'put 0x11';
st('room', '<code>used_msgs</code> 是 0，小於 <code>max_msgs</code> 3，有空格。', { short: '有空格', simple: '先看還有沒有空位。', hl: { focus: ['mq.used'] } });
const w0 = q.w; put(0x11); ring('put1');
st('wslot', `寫到 <code>write_ptr</code> 指的第 ${w0} 格，寫指標前進到第 ${q.w} 格。`, { short: '寫第 1 筆', simple: '寫進目前的格子，指標往後一格。', hl: { cell: w0, w: ['mq.w', 'mq.used'], active: ['in'], focus: ['ring'] } });
send = 'put 0x22'; put(0x22); ring('put2');
send = 'put 0x33'; const w2 = q.w; put(0x33); ring('put3');
st('copy', `再放 <code>0x22</code>、<code>0x33</code>。第 3 筆寫完，寫指標跳回第 ${q.w} 格，<code>used_msgs</code> 是 ${q.used}。`, { short: '放滿、繞回', simple: '走到最後一格就跳回開頭。', hl: { cell: w2, w: ['mq.w', 'mq.used'], active: ['in'], focus: ['ring'] },
  ask: '現在讀寫指標都在第 0 格。緩衝區是空的還是滿的？', answer: '滿的。兩個指標相等分不出空滿，靠 used_msgs = 3 判斷。' });
send = 'put 0x44 (K_NO_WAIT)'; assert.equal(put(0x44), false);
st('full', '沒有空格又不願意等：回傳 <code>-ENOMSG</code>，什麼都不改。', { short: '滿了拒收', simple: '滿了又不肯等，就直接告訴他放不下。', hl: { focus: ['mq.used'] } });

T.phase('② 取一筆、再放一筆');
recv = 'get'; ring('full'); const r0 = q.r; const first = get(); ring('get1');
st('radv', `讀指標從第 ${r0} 格前進到第 ${q.r} 格，筆數變 ${q.used}。`, { short: '讀指標前進', lane: 1, simple: '取走最舊的一筆，讀指標往後。', hl: { w: ['mq.r', 'mq.used'], focus: ['mq.r'] } });
recv = '拿到 ' + h(first);
st('rcopy', `抄出 <code>${h(first)}</code>。舊值還留在格子裡。`, { short: '抄出 0x11', lane: 1, simple: '把那一格抄給收的人，舊內容不用清掉。', hl: { active: ['out'], focus: ['recv'] } });
send = 'put 0x44'; const w3 = q.w; put(0x44); ring('wrap');
st('copy', `寫到第 ${w3} 格，蓋掉讀過的舊值。`, { short: '覆寫第 0 格', simple: '讀過的格子可以拿來重新使用。', hl: { cell: w3, w: ['mq.w', 'mq.used'], active: ['in'], focus: ['ring'] } });

T.phase('③ 滿了，送的人等');
send = 'put 0x55 (FOREVER)'; q.wq = '送的人';
st('spend', '緩衝區是滿的。送的人把訊息位址放在 <code>swap_data</code>，排進 <code>wait_q</code> 睡著。', { short: '送的人睡著', simple: '滿了而且願意等，就排隊睡覺。', hl: { w: ['mq.wq'], active: ['sq'], focus: ['mq.wq'] } });
ring('sender-waiting');
recv = 'get'; const second = get(); recv = '拿到 ' + h(second);
st('take', `收的人取走 <code>${h(second)}</code>，接著從 <code>wait_q</code> 取出送的人。`, { short: '發現有人等著送', lane: 1, simple: '取走一筆後，看看有沒有人在等著放。', hl: { w: ['mq.r', 'mq.used'], active: ['out'], focus: ['mq.wq'] } });
const w4 = q.w; put(0x55); q.wq = '空'; send = '回傳 0'; ring('after-refill');
st('refill', `收的人替他把 <code>0x55</code> 抄進第 ${w4} 格，再叫醒他。`, { short: '代放', lane: 1, simple: '收的人順手幫他放進去，他醒來時已經完成。', hl: { cell: w4, w: ['mq.w', 'mq.used', 'mq.wq'], active: ['in'], focus: ['ring'] },
  ask: '送的人醒來後，需要自己再寫一次緩衝區嗎？', answer: '不需要。收的人已經代他抄好，他直接拿到回傳值 0。' });

T.phase('④ 空了，收的人等');
get(); get(); get(); assert.equal(q.used, 0); send = '—';
recv = 'get (FOREVER)'; q.wq = '收的人';
st('rpend', '把剩下 3 筆取完。再取一次時是空的，收的人把接收位置放在 <code>swap_data</code>，排隊睡著。', { short: '收的人睡著', lane: 1, simple: '空了就排隊等，並留下要放到哪裡。', hl: { w: ['mq.r', 'mq.used', 'mq.wq'], active: ['rq'], focus: ['mq.wq'] } });
send = 'put 0x66'; recv = '拿到 0x66'; q.wq = '空';
st('direct', '送的人找到等著收的人，直接把 <code>0x66</code> 抄到對方位置。緩衝區與指標都不動。', { short: '直接抄', simple: '有人在等，訊息直接交到他手上。', hl: { w: ['mq.wq'], active: ['direct'], focus: ['recv'] } });
ring('direct');
T.emit(__dirname + '/msgq-overview.html');
