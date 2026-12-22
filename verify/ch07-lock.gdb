# build: build-lab
# 第 3 回：k_sched_lock 期間計時器 ISR 照常執行
break lock_timer_isr
continue
printf "ch7 ISR in sched_lock: ipsr=%d current is main=%d main sched_locked=0x%x basepri=0x%x\n", $xpsr & 0x1ff, _kernel.cpus[0].current == &z_main_thread, (unsigned char)z_main_thread.base.sched_locked, $basepri
delete
# 第 1 回：irq_lock 期間 SysTick 到期，只留下掛號。第 2 次 busy_wait 就在 irq_lock 裡面
break z_impl_k_busy_wait
continue
printf "ch7 irq_lock start: basepri=0x%x busy_wait=%d us lock_isr_ran=%u\n", $basepri, $r0, lock_isr_ran
finish
printf "ch7 irq_lock end: basepri=0x%x SysTick pending=%d lock_isr_ran=%u\n", $basepri, (*(unsigned int *)0xE000ED04 >> 26) & 1, lock_isr_ran
delete
break lock_timer_isr
continue
printf "ch7 after irq_unlock: ipsr=%d basepri=0x%x\n", $xpsr & 0x1ff, $basepri
delete
# 第 5 回：寫錯的等待，ISR 在空窗裡執行時 main 還沒睡
break flag_timer_isr
continue
printf "ch7 lost wakeup: ISR runs, main state=0x%x flag=%u\n", z_main_thread.base.thread_state, flag_set
