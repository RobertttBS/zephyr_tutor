# build: build-lab
# 第 4、5 回：low 先等，high 後等，看 wait queue 每一步的頭尾
break lab_wait_queue
continue
printf "ch7 empty: head is self=%d tail is self=%d sizeof(_wait_q_t)=%d\n", lab_sem.wait_q.waitq.head == &lab_sem.wait_q.waitq, lab_sem.wait_q.waitq.tail == &lab_sem.wait_q.waitq, sizeof(_wait_q_t)
break z_pend_curr if _kernel.cpus[0].current == &_k_thread_obj_wait_low
continue
break z_arm_pendsv
continue
printf "ch7 low pended: head is low=%d tail is low=%d low state=0x%x\n", (struct k_thread *)lab_sem.wait_q.waitq.head == &_k_thread_obj_wait_low, (struct k_thread *)lab_sem.wait_q.waitq.tail == &_k_thread_obj_wait_low, _k_thread_obj_wait_low.base.thread_state
delete
# high：在 z_pend_curr 開頭手動掛起一次 SysTick，看它什麼時候才進得來
break z_pend_curr if _kernel.cpus[0].current == &_k_thread_obj_wait_high
continue
printf "ch7 high enters z_pend_curr: basepri=0x%x state=0x%x sem count=%u\n", $basepri, _k_thread_obj_wait_high.base.thread_state, lab_sem.count
set *(unsigned int *)0xE000ED04 = 0x04000000
break sys_clock_isr
break z_arm_pendsv
break arch_swap
continue
printf "ch7 arch_swap: basepri=0x%x key=0x%x high state=0x%x SysTick pending=%d\n", $basepri, $r0, _k_thread_obj_wait_high.base.thread_state, (*(unsigned int *)0xE000ED04 >> 26) & 1
continue
printf "ch7 first exception after unlock: ipsr=%d high state=0x%x head is high=%d\n", $xpsr & 0x1ff, _k_thread_obj_wait_high.base.thread_state, (struct k_thread *)lab_sem.wait_q.waitq.head == &_k_thread_obj_wait_high
continue
printf "ch7 second exception: ipsr=%d\n", $xpsr & 0x1ff
delete
# 第 6 回：give 之後 main 沒有被換下（main prio 0 比 5 重要）
break z_reschedule if _kernel.cpus[0].current == &z_main_thread
continue
printf "ch7 after 1st wake: basepri=0x%x cache is main=%d high state=0x%x high timeout linked=%d\n", $basepri, _kernel.ready_q.cache == &z_main_thread, _k_thread_obj_wait_high.base.thread_state, _k_thread_obj_wait_high.base.timeout.node.next != 0
delete
# 第 6 回：逾時的等待。main 睡著時掛著一個 timeout
break lab_wait_timeout
continue
break z_pend_curr if _kernel.cpus[0].current == &z_main_thread
continue
break z_arm_pendsv
continue
printf "ch7 timed wait: main state=0x%x timeout linked=%d fn is z_thread_timeout=%d\n", z_main_thread.base.thread_state, z_main_thread.base.timeout.node.next != 0, ((unsigned int)z_main_thread.base.timeout.fn & ~1) == ((unsigned int)&z_thread_timeout & ~1)
