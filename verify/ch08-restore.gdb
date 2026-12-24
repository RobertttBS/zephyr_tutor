# build: build-ipc
# 第 4 回與 CW detail：兩把鎖、逾時
break two_low_entry
continue
break z_impl_k_mutex_unlock if mutex == &mutex_a && _kernel.cpus[0].current == &t_low
continue
printf "ch8 two before a: prio=%d orig=%d held a,b=%d,%d head a is high=%d head b is mid=%d\n", t_low.base.prio, t_low.orig_prio, t_low.held_mutexes.head == &mutex_a.held_node, t_low.held_mutexes.tail == &mutex_b.held_node, (struct k_thread *)mutex_a.wait_q.waitq.head == &t_high, (struct k_thread *)mutex_b.wait_q.waitq.head == &t_mid
delete
break z_impl_k_mutex_unlock if mutex == &mutex_b && _kernel.cpus[0].current == &t_low
continue
printf "ch8 two before b: prio=%d held b only=%d owner a is high or free=%d\n", t_low.base.prio, t_low.held_mutexes.head == &mutex_b.held_node, mutex_a.owner != &t_low
delete
break to_high_entry
continue
break z_pend_curr if _kernel.cpus[0].current == &t_high
continue
printf "ch8 timeout pend: low prio=%d orig=%d\n", t_low.base.prio, t_low.orig_prio
delete
break mutex.c:359
continue
printf "ch8 timeout woke: low prio=%d head is empty=%d\n", t_low.base.prio, mutex_a.wait_q.waitq.head == &mutex_a.wait_q.waitq
finish
printf "ch8 timeout returned: low prio=%d\n", t_low.base.prio
