# build: build-timeout
# qemu: -icount shift=6,align=off,sleep=on
# 第 5 回：週期計時器在回呼之前就排好下一次；status_sync 讓執行緒停下來等
source ch11-dl.inc
break lab_periodic
continue
break on_period
commands
  silent
  printf "ch11 on_period ipsr=%d status=0x%x linked=%d dticks=%d curr_tick-start=%d\n", $xpsr & 0x1ff, tm_period.status, tm_period.timeout.node.next != 0, (int)tm_period.timeout.dticks, (int)(curr_tick - start_tick)
  continue
end
break *z_impl_k_timer_status_get
commands
  silent
  printf "ch11 status_get: status=0x%x count=%u\n", tm_period.status, period_count
  continue
end
break lab_sync
continue
delete
break z_impl_k_timer_status_sync
continue
break *z_arm_pendsv
continue
printf "ch11 sync: main state=0x%x waiter is main=%d main timeout linked=%d status=0x%x\n", z_main_thread.base.thread_state, (struct k_thread *)tm_sync.wait_q.waitq.head == &z_main_thread, z_main_thread.base.timeout.node.next != 0, tm_sync.status
break z_timer_expiration_handler
continue
finish
printf "ch11 handler done: main state=0x%x status=0x%x\n", z_main_thread.base.thread_state, tm_sync.status
