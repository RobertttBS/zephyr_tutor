// Ch7 共用地圖：上排中間 = 三份資料，兩側 = 等待的一方和叫醒的一方；下排 = 執行緒、事件、CPU、_kernel。
module.exports = {
  boxes: [
    { id: 'thr', kind: 'struct', label: '執行緒（左欄 prio）', at: [0, 7.4], span: [3.6, 2.4],
      fields: [['0', 'main', 'main'], ['5', 'wait_high', 'hi'], ['6', 'wait_low', 'lo'], ['15', 'idle', 'idle']] },
    { id: 'evt', kind: 'code', label: '事件', at: [4.2, 7.4], span: [3.6, 1.0], value: true },
    { id: 'cpu', kind: 'regs', label: 'CPU 暫存器', at: [4.2, 8.7], span: [3.6, 1.4],
      fields: [['', 'BASEPRI', 'bp'], ['', 'IPSR', 'ipsr']] },

    { id: 'pend', kind: 'code', label: '等待的一方', at: [0, 0], span: [2.1, 6.8], value: true },

    { id: 'sem', kind: 'struct', label: 'lab_sem', at: [4.2, 0], span: [3.6, 1.4],
      fields: [['+0', 'wait_q', 'wq'], ['+8', 'count', 'cnt']] },
    { id: 'wtr', kind: 'struct', label: '等待者的 struct k_thread', at: [4.2, 2.0], span: [3.6, 1.9],
      fields: ['swap_return_value', 'pended_on', 'timeout'].map((n, i) => ['', n, ['ret', 'on', 'to'][i]]) },
    { id: 'runq', kind: 'struct', label: 'ready_q.runq', at: [4.2, 4.5], span: [3.6, 2.3],
      fields: [['', 'queues[16]', 'q16'], ['', 'queues[21]', 'q21'], ['', 'queues[22]', 'q22'], ['', 'bitmask', 'bm']] },
    { id: 'kern', kind: 'struct', label: '_kernel', at: [8.4, 7.4], span: [3.6, 1.4],
      fields: [['+8', 'cpus[0].current', 'cur'], ['+20', 'ready_q.cache', 'cache']] },

    { id: 'wake', kind: 'code', label: '叫醒的一方', at: [9.9, 0], span: [2.1, 6.8], value: true },
  ],
  links: [
    { id: 'p-wq', from: 'pend', to: 'sem.wq', kind: 'mem-w', label: '插入' },
    { id: 'p-cnt', from: 'pend', to: 'sem.cnt', kind: 'mem-r', label: '檢查' },
    { id: 'p-ret', from: 'pend', to: 'wtr.ret', kind: 'mem-w', label: '寫 -11' },
    { id: 'p-on', from: 'pend', to: 'wtr.on', kind: 'mem-w', label: '記下' },
    { id: 'p-to', from: 'pend', to: 'wtr.to', kind: 'mem-w', label: '登記' },
    { id: 'p-bm', from: 'pend', to: 'runq.bm', kind: 'mem-w', label: '移出' },
    { id: 'w-wq', from: 'wake', to: 'sem.wq', kind: 'mem-w', label: '取排頭' },
    { id: 'w-ret', from: 'wake', to: 'wtr.ret', kind: 'mem-w', label: '寫 0' },
    { id: 'w-on', from: 'wake', to: 'wtr.on', kind: 'mem-w', label: '清掉' },
    { id: 'w-bm', from: 'wake', to: 'runq.bm', kind: 'mem-w', label: '放回' },
  ],
};
