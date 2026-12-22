# build: build-sync
break main
continue
printf "ch5-1 prio main=%d a_or_b=%d idle=%d\n", z_main_thread.base.prio, _k_thread_obj_thread_b.base.prio, z_idle_threads[0].base.prio
printf "ch5-4 main: bitmask=0x%x index=%d sizeof(_priq_mq)=%u\n", _kernel.ready_q.runq.bitmask[0], _kernel.ready_q.runq.cached_queue_index, sizeof(struct _priq_mq)
printf "ch5-6 slice_ticks=%d slice_max_prio=%d\n", slice_ticks, slice_max_prio
break thread_b_entry_point
continue
printf "ch5-5 thread_b: bitmask=0x%x index=%d cache is b=%d\n", _kernel.ready_q.runq.bitmask[0], _kernel.ready_q.runq.cached_queue_index, _kernel.ready_q.cache == &_k_thread_obj_thread_b
