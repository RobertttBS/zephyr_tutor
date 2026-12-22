# build: build-work
break demo_work_handler
continue
printf "ch6-6 handler ipsr=%u current is sysworkq=%d work flags=0x%x queue flags=0x%x prio=%d\n", $xpsr & 0x1ff, _kernel.cpus[0].current == &k_sys_work_q.thread, demo_work.flags, k_sys_work_q.flags, k_sys_work_q.thread.base.prio
