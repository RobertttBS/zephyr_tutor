# build: build-user-app
# qemu: -machine mps2-an385
# alice 第一次 k_sem_give(&granted_sem) 的完整來回
tbreak alice_entry
continue
tbreak k_sem_give
continue
printf "ch10 user wrapper: control=0x%x psp=0x%x r0(sem)=0x%x count=%u\n", $control, $psp, $r0, granted_sem.count
tbreak z_arm_svc
continue
printf "ch10 svc entry: ipsr=%d control=0x%x psp=0x%x r6=%u\n", $xpsr & 0x1ff, $control, $psp, $r6
printf "ch10 user frame: r0=0x%x lr=0x%x pc=0x%x svc_imm=%d\n", *(unsigned *)$psp, *(unsigned *)($psp + 20), *(unsigned *)($psp + 24), *(unsigned char *)(*(unsigned *)($psp + 24) - 2)
tbreak z_arm_do_syscall
continue
printf "ch10 do_syscall: ipsr=%d control=0x%x psp=0x%x priv_start=0x%x r6=%u r8=0x%x mode=0x%x\n", $xpsr & 0x1ff, $control, $psp, alice_thread.arch.priv_stack_start, $r6, $r8, alice_thread.arch.mode
printf "ch10 priv stack top: [psp]=0x%x [psp+4]=0x%x\n", *(unsigned *)$psp, *(unsigned *)($psp + 4)
tbreak z_mrsh_k_sem_give
continue
printf "ch10 mrsh: arg0=0x%x syscall_frame_before=%p psp=0x%x\n", $r0, alice_thread.syscall_frame, $psp
tbreak k_object_validate
continue
printf "ch10 find result: ko=%p name=%p type=%d flags=0x%x perms=0x%02x%02x otype=%d init=%d\n", (struct k_object *)$r0, ((struct k_object *)$r0)->name, ((struct k_object *)$r0)->type, ((struct k_object *)$r0)->flags, ((struct k_object *)$r0)->perms[1], ((struct k_object *)$r0)->perms[0], $r1, (int)(signed char)$r2
finish
printf "ch10 validate ret=%d\n", $r0
tbreak z_impl_k_sem_give
continue
printf "ch10 impl: sem=%p count=%u syscall_frame_set=%d\n", sem, granted_sem.count, alice_thread.syscall_frame != 0
tbreak *(((unsigned)&k_sem_give) + 0x12)
continue
printf "ch10 back in user: control=0x%x psp=0x%x count=%u syscall_frame=%p ipsr=%d\n", $control, $psp, granted_sem.count, alice_thread.syscall_frame, $xpsr & 0x1ff
