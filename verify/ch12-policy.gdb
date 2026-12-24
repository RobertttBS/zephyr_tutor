# build: build-pm-app
# qemu: -icount shift=6
# 第 2 回：同一份狀態表，依 tick 數選到不同的狀態
printf "ch12 states: min_us=%u,%u,%u exit_us=%u,%u,%u\n", pmstates_DT_N_S_cpus_S_cpu_0[0].min_residency_us, pmstates_DT_N_S_cpus_S_cpu_0[1].min_residency_us, pmstates_DT_N_S_cpus_S_cpu_0[2].min_residency_us, pmstates_DT_N_S_cpus_S_cpu_0[0].exit_latency_us, pmstates_DT_N_S_cpus_S_cpu_0[1].exit_latency_us, pmstates_DT_N_S_cpus_S_cpu_0[2].exit_latency_us
break *pm_system_suspend
commands
silent
printf "ch12 suspend ticks=%d\n", (int)$r0
continue
end
break arch_cpu_idle
commands
silent
printf "ch12   -> k_cpu_idle\n"
continue
end
break pm_state_set
commands
silent
printf "ch12   -> pm_state_set state=%d\n", (int)state
continue
end
# D 睡完、加上限制之前停下
tbreak pm_policy_state_lock_get
continue
