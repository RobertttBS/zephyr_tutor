// Ch5 選人共用地圖：左 = 執行緒與事件，中 = 程式（加入、拿掉、找最低位、選人），右 = ready queue 與 _kernel 的兩格。
module.exports = {
  boxes: [
    { id: 'thr', kind: 'struct', label: '四個執行緒（左欄是 prio）', at: [0, 0], span: [3.2, 2.7],
      fields: [['0', 'main', 'main'], ['7', 'thread_b', 'tb'], ['7', 'thread_a', 'ta'], ['15', 'idle', 'idle']] },
    { id: 'evt', kind: 'code', label: '事件', at: [0, 3.6], span: [3.2, 1.3], value: true },

    { id: 'add', kind: 'code', label: 'z_priq_mq_add', at: [4.0, 0], span: [2.8, 1.1], value: true },
    { id: 'rem', kind: 'code', label: 'z_priq_mq_remove', at: [4.0, 1.7], span: [2.8, 1.1], value: true },
    { id: 'ctz', kind: 'hw', label: 'rbit + clz', at: [4.0, 3.4], span: [2.8, 1.1], value: true },
    { id: 'next', kind: 'code', label: 'next_up', at: [4.0, 5.0], span: [2.8, 1.2], value: true },

    { id: 'runq', kind: 'struct', label: 'ready_q.runq（偏移從 _kernel 起算）', at: [7.6, 0], span: [4.4, 2.8],
      fields: [['+152', 'queues[16]', 'q16'], ['+208', 'queues[23]', 'q23'], ['+272', 'queues[31]', 'q31'],
               ['+280', 'bitmask[0]', 'bm'], ['+284', 'cached_queue_index', 'ci']] },
    { id: 'kern', kind: 'struct', label: '_kernel', at: [7.6, 4.8], span: [4.4, 1.4],
      fields: [['+8', 'cpus[0].current', 'cur'], ['+20', 'ready_q.cache', 'cache']] },
  ],
  links: [
    { id: 'e-add', from: 'evt', to: 'add', kind: 'call', route: 'hv', off: 0.3 },
    { id: 'e-rem', from: 'evt', to: 'rem', kind: 'call', route: 'hv', off: 0.6 },
    { id: 'a-q', from: 'add', to: 'runq.q23', kind: 'mem-w', label: '接到尾端' },
    { id: 'a-q16', from: 'add', to: 'runq.q16', kind: 'mem-w', label: '接到尾端', off: 0.4 },
    { id: 'a-bm', from: 'add', to: 'runq.bm', kind: 'mem-w', label: '位元設 1', off: 0.8 },
    { id: 'r-q', from: 'rem', to: 'runq.q16', kind: 'mem-w', label: '拆下節點', off: 0.2 },
    { id: 'r-q23', from: 'rem', to: 'runq.q23', kind: 'mem-w', label: '拆下節點', off: 0.4 },
    { id: 'r-bm', from: 'rem', to: 'runq.bm', kind: 'mem-w', label: '空了才清位元', off: 0.7 },
    { id: 'r-ctz', from: 'rem', to: 'ctz', kind: 'call', label: '重算格號' },
    { id: 'c-ci', from: 'ctz', to: 'runq.ci', kind: 'mem-w', label: '寫格號' },
    { id: 'n-cache', from: 'next', to: 'kern.cache', kind: 'mem-w', label: '寫 cache' },
  ],
};
