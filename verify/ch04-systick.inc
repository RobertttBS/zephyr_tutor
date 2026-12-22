# 停在 msr BASEPRI（0xfca）會不會讓 SysTick 搶先：由 ch04-icount、ch04-icount-on、ch04-noicount 各用一種 QEMU 時鐘 source
break z_arm_pendsv
break sys_clock_isr
continue
printf "ch4-4 no stop before: pendsv first=%d\n", $pc == ((unsigned)z_arm_pendsv & ~1)
monitor system_reset
delete
break *0xfca
continue
set $c = *(unsigned *)0xE000E018
printf "ch4-4 stop at msr BASEPRI: icsr=0x%x cvr<=1=%d\n", *(unsigned *)0xE000ED04, $c <= 1
shell sleep 2
printf "ch4-4 2 s later: cvr same=%d\n", *(unsigned *)0xE000E018 == $c
delete
break z_arm_pendsv
break sys_clock_isr
continue
printf "ch4-4 after stop: pendsv first=%d\n", $pc == ((unsigned)z_arm_pendsv & ~1)
