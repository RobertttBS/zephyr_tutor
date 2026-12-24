// Ch13 共用地圖：上排 = 呼叫路徑；中間 = 裝置的三張表；下排 = CPU 暫存器和 UART 硬體。
module.exports = {
  boxes: [
    { id: 'app', kind: 'code', label: 'main：printf', at: [0, 0], span: [3.2, 1.6], value: true },
    { id: 'con', kind: 'code', label: 'console_out', at: [4.4, 0], span: [3.2, 1.6], value: true },
    { id: 'drv', kind: 'code', label: 'driver 的 poll_out', at: [8.8, 0], span: [3.2, 1.6], value: true },

    { id: 'dev', kind: 'struct', label: 'struct device（UART0）', at: [0, 2.8], span: [3.6, 2.6],
      fields: [['+0', 'name', 'name'], ['+4', 'config', 'config'], ['+8', 'api', 'api'], ['+16', 'data', 'data']] },
    { id: 'api', kind: 'struct', label: 'uart_driver_api', at: [4.9, 2.8], span: [2.9, 1.8],
      fields: [['+0', 'poll_in', 'in'], ['+4', 'poll_out', 'out']] },
    { id: 'cfg', kind: 'struct', label: 'uart_stellaris_config', at: [8.2, 2.8], span: [3.4, 1.8],
      fields: [['+0', 'uart', 'uart'], ['+4', 'sys_clk_freq', 'clk']] },

    { id: 'cpu', kind: 'regs', label: 'CPU 暫存器', at: [0, 6.4], span: [3.6, 2.6],
      fields: [['', 'r0', 'r0'], ['', 'r1', 'r1'], ['', 'r2', 'r2'], ['', 'r3', 'r3']] },
    { id: 'uart', kind: 'regs', label: 'UART0 暫存器', at: [8.4, 6.4], span: [3.6, 1.8],
      fields: [['0x00', 'DR', 'dr'], ['0x18', 'FR', 'fr']] },
    { id: 'line', kind: 'hw', label: '序列線（終端機）', at: [4.4, 6.4], span: [3.2, 1.8], value: true },
  ],
  links: [
    { id: 'a-c', from: 'app', to: 'con', kind: 'call', label: '一個字元' },
    { id: 'c-d', from: 'con', to: 'drv', kind: 'call', label: 'uart_poll_out' },
    { id: 'c-api', from: 'con', to: 'api', kind: 'mem-r', label: '查表' },
    { id: 'c-dev', from: 'con', to: 'dev', kind: 'mem-r', label: '讀 api', off: 0.06, offTo: 0.2, route: 'vh' },
    { id: 'd-cfg', from: 'drv', to: 'cfg', kind: 'mem-r', label: '讀 uart' },
    { id: 'd-fr', from: 'drv', to: 'uart.fr', kind: 'mmio-r', label: '讀 FR', off: 0.95 },
    { id: 'd-dr', from: 'drv', to: 'uart.dr', kind: 'mmio-w', label: '寫 DR', off: 0.95 },
    { id: 'u-l', from: 'uart', to: 'line', kind: 'signal', label: '送出' },
  ],
};
