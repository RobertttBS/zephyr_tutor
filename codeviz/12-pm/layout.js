// Ch12 共用地圖：上排 = 做決定的程式，中排 = 決定時讀寫的資料，下排 = 睡覺和叫醒牽涉的硬體與程式。
module.exports = {
  boxes: [
    { id: 'idle', kind: 'code', label: 'idle thread', at: [0, 0], span: [3.6, 1.6], value: true },
    { id: 'pm', kind: 'code', label: 'pm_system_suspend', at: [4.2, 0], span: [3.6, 1.6], value: true },
    { id: 'pol', kind: 'code', label: 'policy', at: [8.4, 0], span: [3.6, 1.6], value: true },

    { id: 'kern', kind: 'struct', label: '_kernel', at: [0, 2.6], span: [3.6, 1.2], fields: [['', 'idle', 'n']] },
    { id: 'cur', kind: 'struct', label: 'PM 的紀錄', at: [4.2, 2.6], span: [2.8, 1.6],
      fields: [['', 'cpu 狀態', 'st'], ['', 'post_ops', 'po']] },
    { id: 'tbl', kind: 'struct', label: '狀態清單（左欄是門檻）', at: [8.4, 2.6], span: [3.6, 2.2],
      fields: [['3', 'nap', 'nap'], ['11', 'doze', 'doze'], ['52', 'deep', 'deep']] },

    { id: 'cpu', kind: 'regs', label: 'CPU 暫存器', at: [0, 5.8], span: [3.6, 1.6],
      fields: [['', 'BASEPRI', 'bp'], ['', 'PRIMASK', 'pm']] },
    { id: 'soc', kind: 'code', label: 'pm_state_set（教材自製）', at: [4.2, 5.8], span: [3.6, 1.6], value: true },
    { id: 'tick', kind: 'hw', label: 'SysTick 計時器', at: [8.4, 5.8], span: [3.6, 1.6], value: true },
  ],
  links: [
    { id: 'i-n', from: 'idle', to: 'kern.n', kind: 'mem-w', label: '記下' },
    { id: 'i-pm', from: 'idle', to: 'pm', kind: 'call', label: '問' },
    { id: 'pm-pol', from: 'pm', to: 'pol', kind: 'call', label: '挑' },
    { id: 'pol-tbl', from: 'pol', to: 'tbl', kind: 'mem-r', label: '比較' },
    { id: 'pm-cur', from: 'pm', to: 'cur', kind: 'mem-w', label: '寫' },
    { id: 'pm-soc', from: 'pm', to: 'soc', kind: 'call', label: '睡', off: 0.93 },
    { id: 'soc-cpu', from: 'soc', to: 'cpu', kind: 'call', label: '換鎖' },
    { id: 'tick-soc', from: 'tick', to: 'soc', kind: 'irq', label: '叫醒' },
  ],
};
