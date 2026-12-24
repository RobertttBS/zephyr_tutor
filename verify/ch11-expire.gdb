# build: build-timeout
# qemu: -icount shift=6,align=off,sleep=on
# 第 3、4、5 回：3 個 timeout 到期時的中斷與回呼
source ch11-dl.inc
break lab_start_three
continue
delete
break *z_arm_pendsv
continue
printf "ch11 asleep:\n"
dl
delete
break *sys_clock_isr
commands
  silent
  printf "ch11 -- sys_clock_isr ipsr=%d\n", $xpsr & 0x1ff
  dl
  continue
end
break *sys_clock_announce_locked
commands
  silent
  printf "ch11 announce ticks=%u\n", $r0
  continue
end
break *z_timer_expiration_handler
commands
  silent
  printf "ch11 expiration_handler, list after pop:\n"
  dl
  continue
end
break on_expiry
commands
  silent
  printf "ch11 on_expiry %c ipsr=%d\n", timer == &tm_a ? 'A' : timer == &tm_b ? 'B' : 'C', $xpsr & 0x1ff
  continue
end
break *sys_clock_set_timeout
commands
  silent
  printf "ch11 sys_clock_set_timeout(%d)\n", $r0
  continue
end
break lab_cancel
continue
printf "ch11 done: fired=%u\n", fired
