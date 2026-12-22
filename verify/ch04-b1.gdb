# build: build
break main
continue
printf "ch4-1 sizeof(k_thread)=%u callee_saved offset=%u\n", sizeof(struct k_thread), (unsigned int)&((struct k_thread *)0)->callee_saved
printf "ch4-2 main state=0x%x\n", z_main_thread.base.thread_state
break z_arm_pendsv
continue
printf "ch4-4 cache is idle=%d current is main=%d state=0x%x ret=%d\n", _kernel.ready_q.cache == &z_idle_threads[0], _kernel.cpus[0].current == &z_main_thread, z_main_thread.base.thread_state, z_main_thread.arch.swap_return_value
printf "ch4-5 psp=0x%x lr=0x%x icsr=0x%x\n", $psp, $lr, *(unsigned int *)0xE000ED04
break z_thread_entry
continue
printf "ch4-6 current is idle=%d saved main psp=0x%x\n", _kernel.cpus[0].current == &z_idle_threads[0], z_main_thread.callee_saved.psp
