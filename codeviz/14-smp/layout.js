// Ch14 共用地圖：左 = CPU0 上的程式，右 = CPU1 上的程式，中間 = 兩邊共用的記憶體，下面 = 中斷控制器。
module.exports = {
  boxes: [
    { id: 'c0', kind: 'group', label: 'CPU0', at: [0, 0], span: [3, 9] },
    { id: 'low', kind: 'code', label: 'low', parent: 'c0', at: [0, 0.2], span: [3, 1.6], value: true },
    { id: 'isr', kind: 'code', label: '中斷入口', parent: 'c0', at: [0, 2.6], span: [3, 1.6], value: true },
    { id: 's0', kind: 'code', label: '排程器', parent: 'c0', at: [0, 5], span: [3, 1.6], value: true },
    { id: 'high', kind: 'code', label: 'high', parent: 'c0', at: [0, 7.2], span: [3, 1.4], value: true },

    { id: 'mem', kind: 'group', label: '共用記憶體', at: [4, 0], span: [4, 9] },
    { id: 'kern', kind: 'struct', label: '_kernel', parent: 'mem', at: [0, 0.1], span: [4, 2.6],
      fields: [['', 'pending_ipi', 'ipi'], ['', 'cpus[0].current', 'cur0'], ['', 'cpus[1].current', 'cur1']] },
    { id: 'rq', kind: 'struct', label: 'ready_q', parent: 'mem', at: [0, 3], span: [4, 1.4], fields: [['', '排頭', 'head']] },
    { id: 'thr', kind: 'struct', label: '執行緒', parent: 'mem', at: [0, 4.7], span: [4, 2.6],
      fields: [['', 'high 狀態', 'hst'], ['', 'low 狀態', 'lst'], ['', 'low.switch_handle', 'sh']] },
    { id: 'sem', kind: 'struct', label: 'wake_sem', parent: 'mem', at: [0, 7.6], span: [4, 1.2], fields: [['', 'wait_q', 'wq']] },

    { id: 'c1', kind: 'group', label: 'CPU1', at: [9, 0], span: [3, 9] },
    { id: 'waker', kind: 'code', label: 'waker', parent: 'c1', at: [0, 0.2], span: [3, 1.6], value: true },
    { id: 's1', kind: 'code', label: '排程器', parent: 'c1', at: [0, 3], span: [3, 1.6], value: true },

    { id: 'gic', kind: 'hw', label: 'GIC（中斷控制器）', at: [3.5, 9.8], span: [8.5, 1.4], value: true },
  ],
  links: [
    { id: 'w-sem', from: 'waker', to: 'sem.wq', kind: 'mem-w', label: '取出 high' },
    { id: 'w-rq', from: 'waker', to: 'rq.head', kind: 'mem-w', label: '放回' },
    { id: 'w-ipi', from: 'waker', to: 'kern.ipi', kind: 'mem-w', label: '記下' },
    { id: 's1-ipi', from: 's1', to: 'kern.ipi', kind: 'mem-w', label: '取走' },
    { id: 's1-gic', from: 's1', to: 'gic', kind: 'signal', label: 'SGI 0' },
    { id: 'gic-isr', from: 'gic', to: 'isr', kind: 'irq', label: 'SGI 0' },
    { id: 's0-rq', from: 's0', to: 'rq.head', kind: 'mem-w', label: '取走 / 放回' },
    { id: 's0-cur', from: 's0', to: 'kern.cur0', kind: 'mem-w', label: '改 current' },
    { id: 's0-ipi', from: 's0', to: 'kern.ipi', kind: 'mem-w', label: '取走' },
    { id: 's0-gic', from: 's0', to: 'gic', kind: 'signal', label: 'SGI 0' },
    { id: 'low-sh', from: 'low', to: 'thr.sh', kind: 'mem-w', label: '存好了' },
  ],
};
