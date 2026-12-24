# build: build-ipc
# 第 1、2 回：semaphore 的計數，mutex 的主人
break ipc_sem_demo
continue
printf "ch8 sem: sizeof(k_sem)=%d sizeof(k_mutex)=%d count=%u limit=%u\n", sizeof(struct k_sem), sizeof(struct k_mutex), ipc_sem.count, ipc_sem.limit
break z_impl_k_sem_take
continue
printf "ch8 sem after 3 gives: count=%u limit=%u\n", ipc_sem.count, ipc_sem.limit
delete
break z_impl_k_sem_reset
continue
printf "ch8 sem reset in: count=%u waiter is head=%d state=0x%x\n", ipc_sem.count, (struct k_thread *)ipc_sem.wait_q.waitq.head == &t_mid, t_mid.base.thread_state
delete
break ipc_mutex_demo
continue
break k_thread_create
continue
printf "ch8 mutex locked twice: owner is main=%d lock_count=%u\n", own_mutex.owner == &z_main_thread, own_mutex.lock_count
delete
break z_impl_k_mutex_unlock if _kernel.cpus[0].current == &z_main_thread
continue
printf "ch8 mutex before unlock1: count=%u waiter is head=%d\n", own_mutex.lock_count, (struct k_thread *)own_mutex.wait_q.waitq.head == &t_mid
continue
printf "ch8 mutex before unlock2: owner is main=%d count=%u\n", own_mutex.owner == &z_main_thread, own_mutex.lock_count
finish
printf "ch8 mutex after unlock2: owner is waiter=%d count=%u head empty=%d\n", own_mutex.owner == &t_mid, own_mutex.lock_count, own_mutex.wait_q.waitq.head == &own_mutex.wait_q.waitq
