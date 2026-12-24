// Ch14 各回共用：project 設定、檔案路徑、小工具。
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-smp-app/zephyr/.config' });
const Z = 'zephyr/';
module.exports = {
  P,
  r: (id, h) => `<span data-ref="${id}">${h}</span>`,
  APP: 'apps/smp/src/main.c',
  KS: Z + 'include/zephyr/kernel_structs.h',
  SPIN: Z + 'include/zephyr/spinlock.h',
  IRQH: Z + 'include/zephyr/irq.h',
  SMP: Z + 'kernel/smp/smp.c',
  IPI: Z + 'kernel/smp/ipi.c',
  SSMP: Z + 'kernel/smp/sched_smp.c',
  SCHED: Z + 'kernel/sched.c',
  KSCHED: Z + 'kernel/include/ksched.h',
  KSWAP: Z + 'kernel/include/kswap.h',
  KSMP: Z + 'kernel/include/ksmp.h',
  RUNQ: Z + 'kernel/include/run_q.h',
  KTH: Z + 'kernel/include/kthread.h',
  INIT: Z + 'kernel/init.c',
  SEM: Z + 'kernel/sem.c',
  INL: Z + 'include/zephyr/arch/arm64/arch_inlines.h',
  PREP: Z + 'arch/arm64/core/prep_c.c',
  ASMP: Z + 'arch/arm64/core/smp.c',
  ISR: Z + 'arch/arm64/core/isr_wrapper.S',
  SW: Z + 'arch/arm64/core/switch.S',
  GIC: Z + 'drivers/interrupt_controller/intc_gicv3.c',
};
