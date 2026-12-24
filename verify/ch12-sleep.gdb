# build: build-pm-app
# qemu: -icount shift=6
# 第 4 回：B（睡 50 ms）進 runtime-idle 再醒來的完整順序
break sys_clock_idle_enter
continue
set $load = *(unsigned*)0xe000e014
printf "ch12 idle_enter: ticks=%u state_ptr_set=%d\n", (unsigned)$r0, z_cpus_pm_state[0] != 0
break pm_state_set
continue
printf "ch12 pm_state_set: state=%d basepri=0x%x primask=%d idle=%d sched_locked=0x%x post_ops=%d\n", (int)state, $basepri, $primask, _kernel.idle, (unsigned char)z_idle_threads[0].base.sched_locked, (int)z_post_ops_required[0]
printf "ch12 systick: LOAD unchanged since idle_enter=%d\n", *(unsigned*)0xe000e014 == $load
break *arch_pm_state_set_finish
continue
printf "ch12 woke: primask=%d basepri=0x%x systick_pending=%d key=0x%x\n", $primask, $basepri, (*(unsigned*)0xe000ed04 >> 26) & 1, $r0
break *pm_system_resume
continue
printf "ch12 pm_system_resume: primask=%d basepri=0x%x post_ops=%d\n", $primask, $basepri, (int)z_post_ops_required[0]
break pm_state_exit_post_ops
break sys_clock_idle_exit
continue
printf "ch12 step: pm_state_exit_post_ops basepri=0x%x\n", $basepri
continue
printf "ch12 step: sys_clock_idle_exit basepri=0x%x\n", $basepri
break *sys_clock_isr
continue
printf "ch12 step: sys_clock_isr basepri=0x%x state_ptr=%d idle=%d\n", $basepri, z_cpus_pm_state[0] != 0, _kernel.idle
# C 行（睡 300 ms，suspend-to-idle）：扣掉延遲的 tick 交給驅動，LOAD 一樣沒改
delete
break *pm_system_suspend if $r0 == 31
continue
printf "ch12 C: suspend ticks=%d\n", (int)$r0
tbreak sys_clock_idle_enter
continue
set $load = *(unsigned*)0xe000e014
printf "ch12 C: idle_enter ticks=%u\n", (unsigned)$r0
tbreak pm_state_set
continue
printf "ch12 C: state=%d LOAD unchanged=%d\n", (int)state, *(unsigned*)0xe000e014 == $load
