# build: build-timeout
# qemu: -icount shift=6,align=off,sleep=on
# 第 2、3 回：依序插入 A(40 ms)、B(20 ms)、C(90 ms)
source ch11-dl.inc
break lab_start_three
continue
printf "ch11 before:\n"
dl
printf "ch11 sizeof(struct _timeout)=%d sizeof(struct k_timer)=%d sizeof(dticks)=%d\n", sizeof(struct _timeout), sizeof(struct k_timer), sizeof(tm_a.timeout.dticks)
tbreak *($lr & ~1)
break *sys_clock_set_timeout
commands
  silent
  printf "ch11   sys_clock_set_timeout(%d)\n", $r0
  continue
end
break *z_impl_k_timer_start
commands
  silent
  printf "ch11 next call: k_timer_start, duration=%d ticks; list so far:\n", (int)$r2
  dl
  continue
end
continue
printf "ch11 after A, B, C:\n"
dl
delete
break *z_arm_pendsv
continue
printf "ch11 main asleep:\n"
dl
