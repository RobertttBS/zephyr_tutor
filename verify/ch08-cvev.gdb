# build: build-ipc
# 第 5、6 回：condvar 和 event
break ipc_condvar_demo
continue
break z_impl_k_condvar_broadcast
continue
printf "ch8 cv broadcast in: mutex owner is main=%d head is mid=%d next is low=%d\n", cv_mutex.owner == &z_main_thread, (struct k_thread *)cv.wait_q.waitq.head == &t_mid, (struct k_thread *)cv.wait_q.waitq.tail == &t_low
delete
break ipc_event_demo
continue
break z_impl_k_event_post
continue
printf "ch8 event post1: events=0x%x mid wants=0x%x opt=0x%x low wants=0x%x opt=0x%x\n", ipc_event.events, t_mid.events, t_mid.event_options, t_low.events, t_low.event_options
continue
printf "ch8 event post2: events=0x%x low state=0x%x mid got=0x%x\n", ipc_event.events, t_low.base.thread_state, any_got
