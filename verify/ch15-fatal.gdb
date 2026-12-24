# build: build-debug
# 第 5、6 回與 codeviz：除以 0 一路走到 coredump 和停機
break crasher_entry
continue
break z_arm_fault
continue
printf "ch15 fault: ipsr=%d exc_return=0x%x psp==r1:%d cfsr=0x%x\n", $xpsr & 0x1ff, $r2, $psp == $r1, *(unsigned int *)0xE000ED28
printf "ch15 fault: stacked r0=0x%x r1=0x%x pc is average=%d\n", ((unsigned int *)$psp)[0], ((unsigned int *)$psp)[1], ((unsigned int *)$psp)[6] == ((unsigned int)&average & ~1)
break z_fatal_error
commands
silent
end
continue
printf "ch15 fatal: reason=%u current is crasher=%d r0=0x%x r1=0x%x\n", reason, _kernel.cpus[0].current == &crasher_data, esf->basic.r0, esf->basic.r1
break coredump
continue
printf "ch15 coredump: fault_sp-esf_frame=%d thread stack 0x%x+%u\n", z_arm_coredump_fault_sp - $psp, crasher_data.stack_info.start, crasher_data.stack_info.size
set $mem = 0
set $bytes = 0
break *coredump_memory_dump
commands
silent
printf "ch15 dump: 0x%x..0x%x (%u bytes)\n", $r0, $r1, $r1 - $r0
continue
end
break arch_system_halt
continue
printf "ch15 halt: reason=%u\n", reason
