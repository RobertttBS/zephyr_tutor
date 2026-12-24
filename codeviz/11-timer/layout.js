// Ch11 共用地圖：上排 = 啟動的一方、記帳、串列；下排 = 硬體、到期的一方。
module.exports = {
  // curr_tick 放在右欄：core 和 drv 之間有三條直線，方框放中間會被線穿過。
  boxes: [
    { id: 'app', kind: 'code', label: 'main（啟動計時器）', at: [0, 0], span: [3.6, 2.2], value: true },
    { id: 'core', kind: 'code', label: 'timeout.c（記帳）', at: [4.2, 0], span: [3.6, 2.2], value: true },
    { id: 'list', kind: 'mem', label: 'timeout_list', at: [8.4, 0], span: [3.6, 2.2], value: true },
    { id: 'tick', kind: 'struct', label: '核心時間', at: [8.4, 3.0], span: [3.6, 1.4], fields: [['', 'curr_tick', 'cur']] },
    { id: 'cb', kind: 'code', label: '到期的 fn', at: [0, 5.8], span: [3.6, 2.2], value: true },
    { id: 'drv', kind: 'code', label: 'SysTick 驅動', at: [4.2, 5.8], span: [3.6, 2.2], value: true },
    { id: 'hw', kind: 'regs', label: 'SysTick 硬體', at: [8.4, 5.8], span: [3.6, 1.8], fields: [['', 'LOAD', 'load']] },
  ],
  links: [
    { id: 'start', from: 'app', to: 'core', kind: 'call', label: '排一個' },
    { id: 'ins', from: 'core', to: 'list', kind: 'mem-w', label: '改串列' },
    { id: 'tk', from: 'core', to: 'tick', kind: 'mem-w', label: '記帳', route: 'vh', off: 0.93 },
    { id: 'set', from: 'core', to: 'drv', kind: 'call', label: '改定時間' },
    { id: 'ld', from: 'drv', to: 'hw', kind: 'mmio-w', label: '寫 LOAD' },
    { id: 'irq', from: 'hw', to: 'drv', kind: 'irq', label: '數完', off: 0.8, offTo: 0.8 },
    { id: 'ann', from: 'drv', to: 'core', kind: 'call', label: '通報', off: 0.8, offTo: 0.8 },
    { id: 'fn', from: 'core', to: 'cb', kind: 'call', label: '到期', route: 'vh', off: 0.1 },
  ],
};
