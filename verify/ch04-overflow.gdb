# build: build
# 第 3 回第 5 節：把 idle 初始 frame 的 pc 改成 0，看錯誤在哪一刻發生
break main
continue
set *(unsigned *)0x20000c40 = 0
break *0
continue
printf "ch4-3 idle starts: pc=0x%x T=%d cfsr=0x%x current is idle=%d\n", $pc, ($xpsr >> 24) & 1, *(unsigned *)0xe000ed28, _kernel.cpus[0].current == &z_idle_threads[0]
continue
printf "ch4-3 main again: pc is main=%d lr=0x%x current is idle=%d\n", $pc == ((unsigned)main & ~1), $lr, _kernel.cpus[0].current == &z_idle_threads[0]
continue
printf "ch4-3 main returned: pc=0x%x T=%d\n", $pc, ($xpsr >> 24) & 1
delete
break z_arm_fault
continue
printf "ch4-3 fault: cfsr=0x%x current is idle=%d\n", *(unsigned *)0xe000ed28, _kernel.cpus[0].current == &z_idle_threads[0]
