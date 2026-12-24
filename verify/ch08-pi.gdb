# build: build-ipc
# 第 3 回與 CW：mutex 優先級繼承的每一步
break ipc_pi_demo if use_mutex == 1
continue
break z_pend_curr if _kernel.cpus[0].current == &t_high
continue
printf "ch8 pi pend: low prio=%d orig=%d state=0x%x owner is low=%d high.pended_on is m=%d high state=0x%x\n", t_low.base.prio, t_low.orig_prio, t_low.base.thread_state, pi_mutex.owner == &t_low, t_high.mutex_pended_on == &pi_mutex, t_high.base.thread_state
printf "ch8 pi held: low holds m=%d\n", t_low.held_mutexes.head == &pi_mutex.held_node
delete
break z_impl_k_mutex_unlock if _kernel.cpus[0].current == &t_low
continue
printf "ch8 pi before unlock: low prio=%d orig=%d owner is low=%d head is high=%d mid state=0x%x\n", t_low.base.prio, t_low.orig_prio, pi_mutex.owner == &t_low, (struct k_thread *)pi_mutex.wait_q.waitq.head == &t_high, t_mid.base.thread_state
break z_reschedule
continue
printf "ch8 pi handoff: low prio=%d owner is high=%d lock_count=%u high state=0x%x held empty=%d\n", t_low.base.prio, pi_mutex.owner == &t_high, pi_mutex.lock_count, t_high.base.thread_state, t_low.held_mutexes.head == 0
