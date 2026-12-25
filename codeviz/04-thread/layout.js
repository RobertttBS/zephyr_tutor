// Ch4 換人（main → idle）共用地圖：左 = 核心全域變數與 CPU，中 = 程式，右 = 兩個執行緒的 k_thread 與堆疊。
// 方塊之間留了窄通道給轉彎的線走（SCB 比 CPU 暫存器窄、halt／swap 比 pendsv 往右），改位置前先檢查線有沒有穿過別的方塊。
module.exports = {
  boxes: [
    { id: 'kern', kind: 'struct', label: '核心全域變數', at: [0, 0], span: [3.25, 2.1],
      fields: [['', 'ready_q.cache', 'cache'], ['', 'cpus[0].current', 'cur'], ['', 'z_arm_tls_ptr', 'tls']] },
    { id: 'cpu', kind: 'hw', label: 'Cortex-M3 核心', at: [0, 3.0], span: [3.25, 5.6] },
    { id: 'scb', kind: 'regs', label: 'SCB（MMIO）', parent: 'cpu', at: [0, 0.1], span: [2.89, 1.2],
      fields: [['0xED04', 'ICSR', 'ICSR']] },
    { id: 'core', kind: 'regs', label: 'CPU 暫存器', parent: 'cpu', at: [0, 1.5], span: [3.25, 4.0],
      fields: [['', 'BASEPRI', 'BASEPRI'], ['', 'PSP', 'PSP'], ['', 'r4–r11', 'r411'], ['', 'r0–r3', 'r03'],
               ['', 'r12 / lr', 'lr'], ['', 'pc', 'pc']] },

    { id: 'halt', kind: 'code', label: 'z_thread_halt', at: [3.8, 0], span: [1.75, 1.2], value: true },
    { id: 'swap', kind: 'code', label: 'arch_swap', at: [3.8, 1.6], span: [1.75, 1.0], value: true },
    { id: 'pendsv', kind: 'code', label: 'z_arm_pendsv', at: [3.4, 3.6], span: [2.1, 3.0], value: true },
    { id: 'entry', kind: 'code', label: 'z_thread_entry', at: [3.4, 7.0], span: [2.1, 1.1], value: true },

    { id: 'mth', kind: 'struct', label: 'z_main_thread', at: [6.95, 0], span: [2.95, 2.85],
      fields: [['+16', 'state', 'st'], ['+48', 'r4–r11', 'cs'], ['+80', 'psp', 'psp'], ['+120', 'basepri', 'bp'], ['+124', 'swap_ret', 'ret']] },
    { id: 'mstk', kind: 'mem', label: 'main 堆疊', at: [10.05, 0], span: [1.95, 2.1],
      fields: [['ff8', 'frame', 'frame'], ['1018', '用過的', 'used'], ['1048', 'TLS', 'tls']] },
    { id: 'ith', kind: 'struct', label: 'idle 執行緒', at: [6.95, 4.0], span: [2.95, 3.0],
      fields: [['+16', 'state', 'st'], ['+48', 'r4–r11', 'cs'], ['+80', 'psp', 'psp'], ['+100', 'tls', 'tls'], ['+120', 'basepri', 'bp']] },
    { id: 'istk', kind: 'mem', label: 'idle 堆疊', at: [10.05, 8.9], span: [1.95, 1.6],
      fields: [['c28', 'frame', 'frame'], ['c48', 'TLS', 'tls']] },
  ],
  links: [
    { id: 'h-state', from: 'halt', to: 'mth.st', kind: 'mem-w', label: 'DEAD' },
    { id: 'h-cache', from: 'halt', to: 'kern.cache', kind: 'mem-w', label: 'cache = idle' },
    { id: 'h-swap', from: 'halt', to: 'swap', kind: 'call' },
    { id: 's-arch', from: 'swap', to: 'mth.bp', kind: 'mem-w', label: 'key · -EAGAIN' },
    { id: 's-icsr', from: 'swap', to: 'scb.ICSR', kind: 'mmio-w', label: 'PENDSVSET', off: 0.8, offTo: 0.85 },
    { id: 's-bp', from: 'swap', to: 'core.BASEPRI', kind: 'cfg-w', label: 'BASEPRI = 0', off: 0.8, offTo: 0.945 },
    { id: 'hw-push', from: 'cpu', to: 'mstk', kind: 'mem-w', label: '硬體推 8 格', route: 'hv', off: 0.03, offTo: 0.5 },
    { id: 'p-save', from: 'pendsv', to: 'mth.cs', kind: 'mem-w', label: 'stmia', route: 'hv', off: 0.07, offTo: 0.545 },
    { id: 'p-kern', from: 'pendsv', to: 'kern.cur', kind: 'mem-w', label: 'current = cache', route: 'vh', off: 0.1 },
    { id: 'p-icsr', from: 'pendsv', to: 'scb.ICSR', kind: 'mmio-w', label: 'PENDSVCLR', off: 0.1 },
    { id: 'p-load', from: 'pendsv', to: 'ith.cs', kind: 'mem-r', label: 'ldmia · tls · basepri' },
    { id: 'p-core', from: 'pendsv', to: 'core.PSP', kind: 'cfg-w', label: 'msr PSP' },
    { id: 'hw-pop', from: 'cpu', to: 'istk', kind: 'mem-r', label: '硬體彈 8 格', route: 'hv', off: 0.97, offTo: 0.5 },
    { id: 'p-entry', from: 'pendsv', to: 'entry', kind: 'call', label: 'bx lr' },
  ],
};
