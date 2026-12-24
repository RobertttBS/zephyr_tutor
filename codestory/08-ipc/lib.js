// Ch8 各回共用的設定
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-ipc/zephyr/.config' });
const K = 'zephyr/kernel/';
module.exports = {
  chapter: n => {
    const c = P.chapter({ series: __dirname + '/series.json', n });
    const code = c.code.bind(c);
    // 只顯示函式一部分的區塊，標題一律標「節錄」
    c.code = o => code((o.from || o.to) ? { ...o, title: (o.title || o.fn.replace(/[({].*$/, '').trim()) + '（節錄）' } : o);
    return c;
  },
  r: (id, h) => `<span data-ref="${id}">${h}</span>`,
  tbl: (id, title, cols, rows, caption) => ({ type: 'table', id, title, cols, caption,
    rows: rows.map(([rid, cells, cls]) => (cls ? { id: rid, cells, cls } : { id: rid, cells })) }),
  APP: 'apps/ipc/src/main.c', H: 'zephyr/include/zephyr/kernel.h', KS: K + 'include/ksched.h',
  TH: 'zephyr/include/zephyr/kernel/thread.h', SEM: K + 'sem.c', MUT: K + 'mutex.c', CV: K + 'condvar.c',
  EV: K + 'events.c', Q: K + 'queue.c', MQ: K + 'msg_q.c', PIPE: K + 'pipe.c', MB: K + 'mailbox.c',
  SCH: K + 'sched.c',
};
