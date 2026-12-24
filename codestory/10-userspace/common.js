// 各回共用的路徑與設定。B14 = build-user-app（mps2/an385，apps/userspace）。
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-user-app/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const F = {
  APP: 'apps/userspace/src/main.c',
  TC: 'zephyr/arch/arm/core/cortex_m/thread.c',
  US: 'zephyr/arch/arm/core/userspace.S',
  SVC: 'zephyr/arch/arm/core/cortex_m/svc.S',
  FAT: 'zephyr/kernel/fatal.c',
  MD: 'zephyr/kernel/userspace/mem_domain.c',
  MPU: 'zephyr/arch/arm/core/mpu/arm_core_mpu.c',
  MPU7: 'zephyr/arch/arm/core/mpu/arm_mpu_v7_internal.h',
  SW: 'zephyr/arch/arm/core/cortex_m/swap_helper.S',
  AMD: 'zephyr/include/zephyr/app_memory/app_memdomain.h',
  SC: 'zephyr/include/zephyr/arch/arm/syscall.h',
  GEN: 'build-user-app/zephyr/include/generated/zephyr/syscalls/kernel.h',
  MRSH: 'build-user-app/zephyr/include/generated/zephyr/syscalls/k_sem_give_mrsh.c',
  SEM: 'zephyr/kernel/sem.c',
  KH: 'zephyr/include/zephyr/kernel.h',
  SH: 'zephyr/include/zephyr/internal/syscall_handler.h',
  UC: 'zephyr/kernel/userspace/userspace.c',
  UH: 'zephyr/kernel/userspace/userspace_handler.c',
  TU: 'zephyr/kernel/userspace/thread_user.c',
  GK: 'zephyr/scripts/build/gen_kobject_list.py',
  HASH: 'build-user-app/zephyr/kobject_hash.c',
};
module.exports = { S, P, r, F, SER: __dirname + '/series.json' };
