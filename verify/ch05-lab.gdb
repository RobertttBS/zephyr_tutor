# build: build-lab
# 上鎖期間：coop 已在 ready queue，cache 仍是 main
break lab_sched_lock
continue
break k_sched_unlock
continue
up
printf "ch5-2 locked: cache is main=%d coop state=0x%x index=%d main preempt=0x%x coop_ran=%u\n", _kernel.ready_q.cache == &z_main_thread, _k_thread_obj_coop.base.thread_state, _kernel.ready_q.runq.cached_queue_index, z_main_thread.base.preempt, coop_ran
break coop_entry
continue
printf "ch5-2 unlocked: cache is coop=%d current is coop=%d\n", _kernel.ready_q.cache == &_k_thread_obj_coop, _kernel.cpus[0].current == &_k_thread_obj_coop
