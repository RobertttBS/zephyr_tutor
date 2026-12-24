// Ch10 共用地圖：左 = user mode 看得到的，中 = 進出核心的程式，右 = 只有特權能碰的資料；下 = CPU 與兩塊堆疊。
module.exports = {
  boxes: [
    { id: 'user', kind: 'code', label: 'alice（user mode）', at: [0, 0], span: [3.2, 2.2], value: true },
    { id: 'svc', kind: 'code', label: '系統呼叫入口', at: [4.4, 0], span: [3.2, 2.2], value: true },
    { id: 'chk', kind: 'code', label: '檢查與實作', at: [5.0, 3.2], span: [2.2, 2.2], value: true },

    { id: 'obj', kind: 'struct', label: 'k_object（物件表）', at: [8.8, 0], span: [3.2, 2.6],
      fields: [['', 'name', 'name'], ['', 'type', 'type'], ['', 'perms', 'perms']] },
    { id: 'sem', kind: 'struct', label: 'semaphore', at: [8.8, 3.6], span: [3.2, 1.4],
      fields: [['', 'count', 'cnt']] },

    { id: 'cpu', kind: 'regs', label: 'CPU 暫存器', at: [0, 6.2], span: [3.2, 2.2],
      fields: [['', 'CONTROL', 'ctl'], ['', 'PSP', 'psp'], ['', 'IPSR', 'ipsr']] },
    { id: 'ustk', kind: 'mem', label: 'alice_stack（user 可寫）', at: [4.4, 6.6], span: [3.2, 1.6], value: true },
    { id: 'pstk', kind: 'mem', label: '特權堆疊（只有特權）', at: [8.8, 6.6], span: [3.2, 1.6], value: true },
  ],
  links: [
    { id: 'u-svc', from: 'user', to: 'svc', kind: 'call', label: 'svc 3' },
    { id: 'svc-chk', from: 'svc', to: 'chk', kind: 'call', label: '查表呼叫' },
    { id: 'chk-obj', from: 'chk', to: 'obj', kind: 'mem-r', label: '查與驗', off: 0.1 },
    { id: 'chk-sem', from: 'chk', to: 'sem', kind: 'mem-w', label: '改' },
    { id: 'chk-user', from: 'chk', to: 'user', kind: 'call', label: '返回' },
    { id: 'svc-pstk', from: 'svc', to: 'pstk', kind: 'mem-w', label: '仿造返回資料', off: 0.96, route: 'vh' },
    { id: 'svc-ustk', from: 'svc', to: 'ustk', kind: 'mem-r', label: '讀', off: 0.07 },
  ],
};
