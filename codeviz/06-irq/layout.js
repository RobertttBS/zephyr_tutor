// Ch6 k_work 共用地圖：左 = 送出的一方（thread_a、送出程式、排程、_kernel），中 = demo_work，右 = 工作佇列與它的執行緒。
// 偏移量由 arm-zephyr-eabi-gdb 對 build-work/zephyr/zephyr.elf 讀出。
module.exports = {
  boxes: [
    { id: 'ta', kind: 'code', label: 'thread_a（prio 7）', at: [0, 0], span: [3.6, 1.0], value: true },
    { id: 'sub', kind: 'code', label: 'k_work_submit 與 submit_to_queue_locked', at: [0, 1.4], span: [3.6, 1.1], value: true },
    { id: 'sch', kind: 'code', label: 'z_sched_wake / z_reschedule', at: [0, 3.3], span: [3.6, 1.1], value: true },
    { id: 'kern', kind: 'struct', label: '_kernel', at: [0, 5.7], span: [3.6, 1.6],
      fields: [['+8', 'cpus[0].current', 'cur'], ['+20', 'ready_q.cache', 'cache']] },

    { id: 'work', kind: 'struct', label: 'demo_work @ 0x20000008', at: [4.4, 0], span: [3.6, 2.6],
      fields: [['+0', 'node.next', 'n'], ['+4', 'handler', 'h'], ['+8', 'queue', 'q'], ['+12', 'flags', 'f']] },

    { id: 'wq', kind: 'struct', label: 'k_sys_work_q @ 0x20000498', at: [8.6, 0], span: [3.4, 2.6],
      fields: [['+184', 'thread_id', 'tid'], ['+188', 'pending', 'pend'], ['+196', 'notifyq', 'nq'], ['+212', 'flags', 'f']] },
    { id: 'wt', kind: 'code', label: 'sysworkq：work_queue_main（prio -1）', at: [8.6, 3.3], span: [3.4, 1.3], value: true },
    { id: 'hd', kind: 'code', label: 'demo_work_handler', at: [8.6, 5.7], span: [3.4, 1.1], value: true },
  ],
  links: [
    { id: 'a-s', from: 'ta', to: 'sub', kind: 'call' },
    { id: 's-f', from: 'sub', to: 'work.f', kind: 'mem-w', label: '設 QUEUED' },
    { id: 's-w', from: 'sub', to: 'sch', kind: 'call' },
    { id: 'w-c', from: 'sch', to: 'kern', kind: 'mem-w', label: '寫 cache' },
    { id: 'w-wk', from: 'sch', to: 'wt', kind: 'signal', label: '叫醒 sysworkq' },
    { id: 'w-sw', from: 'sch', to: 'wt', kind: 'signal', label: 'PendSV 換人' },
    { id: 't-p', from: 'wt', to: 'wq.pend', kind: 'mem-r', label: '取出' },
    { id: 't-h', from: 'wt', to: 'hd', kind: 'call' },
  ],
};
