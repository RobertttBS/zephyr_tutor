// 左 = 送的人；中 = 帳本和環形緩衝區；右 = 收的人。
// 送、收兩框比帳本高：「直接抄」的線從帳本下方通過，不壓到欄位文字。
module.exports = {
  boxes: [
    { id: 'send', kind: 'code', label: '送的人', at: [0, 0], span: [2.4, 3.6], value: true },
    { id: 'mq', kind: 'struct', label: 'ipc_msgq', at: [3.6, 0], span: [4.8, 3],
      fields: [['', 'read_ptr', 'r'], ['', 'write_ptr', 'w'], ['', 'used_msgs', 'used'], ['', 'wait_q', 'wq']] },
    { id: 'recv', kind: 'code', label: '收的人', at: [9.6, 0], span: [2.4, 3.6], value: true },
  ],
  rings: [{ id: 'ring', label: '緩衝區（3 格 × 4 B）', at: [3.9, 3.6], span: [4.2, 5.4], size: 3 }],
  links: [
    { id: 'in', from: 'send', to: 'ring', kind: 'mem-w', label: '抄入', route: 'vh' },
    { id: 'out', from: 'ring', to: 'recv', kind: 'mem-r', label: '抄出' },
    { id: 'direct', from: 'send', to: 'recv', kind: 'mem-w', label: '直接抄', off: 0.92 },
    { id: 'sq', from: 'send', to: 'mq.wq', kind: 'mem-w', label: '排隊' },
    { id: 'rq', from: 'recv', to: 'mq.wq', kind: 'mem-w', label: '排隊' },
  ],
};
