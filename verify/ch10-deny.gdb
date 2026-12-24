# build: build-user-app
# qemu: -machine mps2-an385
# 沒有權限的 k_sem_give，以及直接寫核心變數
tbreak alice_entry
continue
break z_mrsh_k_sem_give
continue
continue
delete
printf "ch10 second give: arg0=%p other_sem=%p\n", $r0, &other_sem
tbreak k_object_validate
continue
printf "ch10 deny ko perms=0x%02x%02x flags=0x%x thread_id=alice:0\n", ((struct k_object *)$r0)->perms[1], ((struct k_object *)$r0)->perms[0], ((struct k_object *)$r0)->flags
finish
printf "ch10 deny validate ret=%d\n", $r0
tbreak k_sys_fatal_error_handler
commands
silent
end
continue
printf "ch10 oops handler: reason=%u current_is_alice=%d other_count=%u\n", $r0, _kernel.cpus[0].current == &alice_thread, other_sem.count
tbreak z_arm_fault
continue
printf "ch10 fault: CFSR=0x%x MMFAR=0x%x kernel_secret=%u current_is_bob=%d\n", *(unsigned *)0xE000ED28, *(unsigned *)0xE000ED34, kernel_secret, _kernel.cpus[0].current == &bob_thread
tbreak k_sys_fatal_error_handler
commands
silent
end
continue
printf "ch10 fault handler: reason=%u kernel_secret=%u\n", $r0, kernel_secret
