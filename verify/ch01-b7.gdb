# build: build-sync
break main
continue
printf "ch1-2 thread_a_sem count=%u limit=%u addr=%p\n", thread_a_sem.count, thread_a_sem.limit, &thread_a_sem
printf "ch1-3 thread_b_sem addr=%p\n", &thread_b_sem
printf "ch1-4 thread_b state=0x%x\n", _k_thread_obj_thread_b.base.thread_state
printf "ch1-5 _end=%p sizeof(k_thread)=%u\n", &_end, sizeof(struct k_thread)
