# build: build-timeout-tick
# qemu: -icount shift=6,align=off,sleep=on
# 對照組 CONFIG_TICKLESS_KERNEL=n
break lab_idle_second
continue
printf "ch11 cyc per tick=%u CTRL=0x%x\n", 12000000/100, *(unsigned *)0xE000E010 & 7
break *z_arm_pendsv
continue
printf "ch11 main asleep: curr_tick=%d SysTick LOAD>=1 tick: %d\n", (int)curr_tick, *(unsigned *)0xE000E014 > 120000
delete
set $n = 0
break *sys_clock_isr
commands
  silent
  set $n = $n + 1
  continue
end
break lab_three
continue
printf "ch11 idle 1 s: sys_clock_isr entered %d times\n", $n
