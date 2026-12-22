# build: build-lab
# 從 ISR 送出 work
break lab_timer_isr
continue
printf "ch6-6 isr ipsr=%u current is idle=%d\n", $xpsr & 0x1ff, _kernel.cpus[0].current == &z_idle_threads[0]
break z_arm_exc_exit
continue
printf "ch6-6 exc_exit cache is sysworkq=%d current is idle=%d work flags=0x%x pendsv=%d\n", _kernel.ready_q.cache == &k_sys_work_q.thread, _kernel.cpus[0].current == &z_idle_threads[0], lab_work.flags, (*(unsigned int *)0xE000ED04 >> 28) & 1
break z_arm_pendsv
continue
printf "ch6-6 pendsv vectactive=%u\n", *(unsigned int *)0xE000ED04 & 0x1ff
break lab_work_handler
continue
printf "ch6-6 handler ipsr=%u current is sysworkq=%d\n", $xpsr & 0x1ff, _kernel.cpus[0].current == &k_sys_work_q.thread
