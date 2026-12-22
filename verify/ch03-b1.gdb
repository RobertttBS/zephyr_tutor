# build: build
printf "ch3-1 reset msp=0x%x basepri=0x%x\n", $msp, $basepri
break z_prep_c
continue
printf "ch3-1 z_prep_c msp=0x%x psp=0x%x control=%u basepri=0x%x\n", $msp, $psp, $control, $basepri
printf "ch3-2 before: .data[0]=0x%x irq_prio=0x%x\n", *(unsigned int *)&__data_region_start, *(unsigned int *)0xE000E400
break z_cstart
continue
printf "ch3-2 z_cstart: .data[0]=0x%x irq_prio=0x%x msp=0x%x\n", *(unsigned int *)&__data_region_start, *(unsigned int *)0xE000E400, $msp
break z_dummy_thread_init
continue
printf "ch3-2 after arch_kernel_init msp=0x%x\n", $msp
break prepare_multithreading
continue
printf "ch3-4 current is dummy=%d state=0x%x\n", _kernel.cpus[0].current == &_thread_dummy, _thread_dummy.base.thread_state
break arch_switch_to_main_thread
continue
printf "ch3-4 main state=0x%x idle state=0x%x bitmask=0x%x\n", z_main_thread.base.thread_state, z_idle_threads[0].base.thread_state, _kernel.ready_q.runq.bitmask[0]
printf "ch3-4 frame r0=0x%x pc=0x%x xpsr=0x%x\n", *(unsigned int *)0x20001028, *(unsigned int *)0x20001040, *(unsigned int *)0x20001044
break z_thread_entry
continue
printf "ch3-4 z_thread_entry psp=0x%x msp=0x%x basepri=0x%x\n", $psp, $msp, $basepri
