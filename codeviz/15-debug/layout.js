// Ch15 共用地圖：左上往下 = 出事的程式、CPU（右邊是堆疊上的現場）；第三排 = 三層處理程式；第四排起 = coredump 的來源與去處。
module.exports = {
  boxes: [
    { id: 'app', kind: 'code', label: 'crasher 執行緒', at: [0, 0], span: [3.2, 1.6], value: true },
    { id: 'cpu', kind: 'regs', label: 'CPU 暫存器', at: [0, 2.6], span: [3.2, 2.2],
      fields: [['', 'IPSR', 'ipsr'], ['', 'CFSR', 'cfsr'], ['', 'BASEPRI', 'bp']] },
    { id: 'esf', kind: 'struct', label: 'crasher 堆疊上的現場', at: [4.4, 2.6], span: [3.2, 2.2],
      fields: [['+0', 'r0', 'r0'], ['+4', 'r1', 'r1'], ['+24', 'pc', 'pc']] },

    { id: 'fault', kind: 'code', label: 'ARM fault 層', at: [0, 6], span: [3.2, 1.6], value: true },
    { id: 'fatal', kind: 'code', label: 'z_fatal_error', at: [4.4, 6], span: [3.2, 1.6], value: true },
    { id: 'hdl', kind: 'code', label: '處理函式', at: [8.8, 6], span: [3.2, 1.6], value: true },

    { id: 'ram', kind: 'struct', label: 'RAM', at: [0, 8.8], span: [3.2, 2.2],
      fields: [['', 'k_thread ×4', 'th'], ['', '執行緒堆疊 ×4', 'st'], ['', '中斷堆疊', 'irq']] },
    { id: 'cd', kind: 'code', label: 'coredump()', at: [4.4, 8.8], span: [3.2, 1.6], value: true },
    { id: 'uart', kind: 'mem', label: '序列埠輸出', at: [8.8, 8.8], span: [3.2, 1.6], value: true },

    { id: 'pc', kind: 'hw', label: '電腦上的 GDB', at: [8.8, 11.8], span: [3.2, 1.6], value: true },
  ],
  links: [
    { id: 'div', from: 'app', to: 'cpu', kind: 'signal', label: '除以 0' },
    { id: 'push', from: 'cpu', to: 'esf', kind: 'mem-w', label: '硬體推入' },
    { id: 'exc', from: 'cpu', to: 'fault', kind: 'irq', label: '例外' },
    { id: 'rd', from: 'fault', to: 'cpu', kind: 'mmio-r', label: '讀 CFSR' },
    { id: 'c1', from: 'fault', to: 'fatal', kind: 'call', label: '原因 30' },
    { id: 'c2', from: 'fatal', to: 'cd', kind: 'call', label: '呼叫' },
    { id: 'mr', from: 'cd', to: 'ram', kind: 'mem-r', label: '讀' },
    { id: 'out', from: 'cd', to: 'uart', kind: 'mmio-w', label: '十六進位' },
    { id: 'c3', from: 'fatal', to: 'hdl', kind: 'call', label: '呼叫' },
    { id: 'take', from: 'uart', to: 'pc', kind: 'signal', label: '存成檔案' },
  ],
};
