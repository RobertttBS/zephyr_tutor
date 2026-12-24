# build: build-debug-sentinel
# 第 3 回：哨兵值被改掉，下一次換人時被發現
break greedy_entry
continue
set $low = (unsigned int *)_kernel.cpus[0].current->stack_info.start
printf "ch15 sentinel: start=0x%x size=%u low word=0x%x\n", $low, _kernel.cpus[0].current->stack_info.size, *$low
break z_check_stack_sentinel if *$low != 0xf0f0f0f0
commands
silent
end
continue
frame 1
printf "ch15 sentinel: found in k_sleep=%d state=0x%x\n", (unsigned)$pc > (unsigned)&z_impl_k_sleep_ticks && (unsigned)$pc < (unsigned)&z_impl_k_sleep_ticks + 0x100, greedy_data.base.thread_state
break z_fatal_error
commands
silent
end
continue
printf "ch15 sentinel: reason=%u current is greedy=%d low word=0x%x\n", reason, _kernel.cpus[0].current == &greedy_data, *$low
break k_sys_fatal_error_handler
commands
silent
end
continue
printf "ch15 sentinel: handler reason=%u\n", reason
break crasher_entry
commands
silent
end
continue
printf "ch15 sentinel: after abort greedy state=0x%x\n", greedy_data.base.thread_state
