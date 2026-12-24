# build: build-pm-app
# qemu: -icount shift=6
# 第 1 回：idle 交給 pm_system_suspend 的 tick 數，以及沒進電源狀態時的路
break *pm_system_suspend
continue
printf "ch12 A: ticks=%d idle=%d basepri=0x%x cur_is_idle=%d\n", (int)$r0, _kernel.idle, $basepri, _kernel.cpus[0].current == &z_idle_threads[0]
break arch_cpu_idle
continue
printf "ch12 A: not suspended, arch_cpu_idle, _kernel.idle=%d\n", _kernel.idle
tbreak *_arch_isr_direct_pm
continue
printf "ch12 A: wake ISR enters _arch_isr_direct_pm, _kernel.idle=%d post_ops=%d\n", _kernel.idle, (int)z_post_ops_required[0]
delete
break *pm_system_suspend
continue
printf "ch12 B: ticks=%d\n", (int)$r0
# 最後的 k_sleep(K_FOREVER)：沒有任何 timeout 在排隊
delete
tbreak *pm_system_suspend if $r0 > 1000
continue
printf "ch12 forever: ticks=%d (0x%x)\n", (int)$r0, $r0
tbreak sys_clock_idle_enter
continue
printf "ch12 forever: sys_clock_idle_enter ticks=%u\n", (unsigned)$r0
