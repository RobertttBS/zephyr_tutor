# build: build-lab
# 兩個執行緒等同一個 semaphore：low（prio 6）先等，high（prio 5）後等
break lab_wait_queue
continue
# high 呼叫 k_sem_take，走到 z_pend_curr：呼叫端的鎖還沒放
break z_pend_curr if _kernel.cpus[0].current == &_k_thread_obj_wait_high
continue
printf "ch7 z_pend_curr: basepri=0x%x caller key=0x%x sizeof(k_spinlock)=%d high state=0x%x bitmask=0x%x\n", $basepri, $r1, sizeof(struct k_spinlock), _k_thread_obj_wait_high.base.thread_state, _kernel.ready_q.runq.bitmask[0]
break z_arm_pendsv
continue
printf "ch7 PendSV: basepri=0x%x high state=0x%x cache is high=%d bitmask=0x%x\n", $basepri, _k_thread_obj_wait_high.base.thread_state, _kernel.ready_q.cache == &_k_thread_obj_wait_high, _kernel.ready_q.runq.bitmask[0]
delete
break z_impl_k_sem_give if sem == &lab_sem
continue
set $h = (struct k_thread *)lab_sem.wait_q.waitq.head
set $t = (struct k_thread *)lab_sem.wait_q.waitq.tail
printf "ch7 before give: head is high=%d tail is low=%d count=%u high swap_ret=%d\n", $h == &_k_thread_obj_wait_high, $t == &_k_thread_obj_wait_low, lab_sem.count, _k_thread_obj_wait_high.arch.swap_return_value
printf "ch7 before give: high state=0x%x pended_on is wait_q=%d bitmask=0x%x\n", _k_thread_obj_wait_high.base.thread_state, _k_thread_obj_wait_high.base.pended_on == &lab_sem.wait_q, _kernel.ready_q.runq.bitmask[0]
continue
printf "ch4-6 after 1st give: high swap_ret=%d\n", _k_thread_obj_wait_high.arch.swap_return_value
printf "ch7 after 1st give: head is low=%d high state=0x%x count=%u bitmask=0x%x\n", (struct k_thread *)lab_sem.wait_q.waitq.head == &_k_thread_obj_wait_low, _k_thread_obj_wait_high.base.thread_state, lab_sem.count, _kernel.ready_q.runq.bitmask[0]
# 逾時：沒有人 give，由計時器中斷叫醒 main
delete
break lab_wait_timeout
continue
break z_thread_timeout
continue
printf "ch7 timeout: ipsr=%d main state=0x%x on lab_sem=%d swap_ret=%d\n", $xpsr & 0x1ff, z_main_thread.base.thread_state, z_main_thread.base.pended_on == &lab_sem.wait_q, z_main_thread.arch.swap_return_value
break z_reschedule
break z_arm_exc_exit
continue
printf "ch7 timeout done: main state=0x%x on lab_sem=%d waiters=%d\n", z_main_thread.base.thread_state, z_main_thread.base.pended_on == &lab_sem.wait_q, lab_sem.wait_q.waitq.head != &lab_sem.wait_q.waitq
