# build: build-user-app
# qemu: -machine mps2-an385
# 核心物件表、權限位元、memory domain、MPU region
break alice_entry
continue
set $i = 0
while $i < sizeof(wordlist) / sizeof(wordlist[0])
  if wordlist[$i].name != 0
    printf "ch10 obj[%d] addr=%p type=%d flags=0x%x perms=0x%02x%02x\n", $i, wordlist[$i].name, wordlist[$i].type, wordlist[$i].flags, wordlist[$i].perms[1], wordlist[$i].perms[0]
    if wordlist[$i].name == (char *)&alice_thread || wordlist[$i].name == (char *)&bob_thread || wordlist[$i].name == (char *)&z_main_thread
      printf "ch10   thread_id=%d\n", wordlist[$i].data.thread_id
    end
  end
  set $i = $i + 1
end
printf "ch10 sym granted_sem=%p other_sem=%p alice=%p bob=%p main=%p alice_stack=%p priv_stacks=%p\n", &granted_sem, &other_sem, &alice_thread, &bob_thread, &z_main_thread, &alice_stack, &priv_stacks
printf "ch10 sym K_OBJ_SEM=%d K_OBJ_THREAD=%d K_OBJ_THREAD_STACK_ELEMENT=%d\n", K_OBJ_SEM, K_OBJ_THREAD, K_OBJ_THREAD_STACK_ELEMENT
printf "ch10 domain partitions=%d current_is_alice=%d alice_domain_is_app=%d main_domain_is_default=%d\n", app_domain.num_partitions, _kernel.cpus[0].current == &alice_thread, alice_thread.mem_domain_info.mem_domain == &app_domain, z_main_thread.mem_domain_info.mem_domain == &k_mem_domain_default
set $i = 0
while $i < app_domain.num_partitions
  printf "ch10 part[%d] start=0x%08x size=0x%x\n", $i, app_domain.partitions[$i].start, app_domain.partitions[$i].size
  set $i = $i + 1
end
printf "ch10 alice stack_obj=%p start=0x%x size=%u priv_stack_start=0x%x\n", alice_thread.stack_obj, alice_thread.stack_info.start, alice_thread.stack_info.size, alice_thread.arch.priv_stack_start
printf "ch10 user: control=0x%x psp=0x%x mode=0x%x\n", $control, $psp, alice_thread.arch.mode
# 特權模式才讀得到 MPU 暫存器：停在 alice 的 syscall 裡
tbreak z_mrsh_k_sem_give
continue
printf "ch10 mpu TYPE=0x%x CTRL=0x%x\n", *(unsigned *)0xE000ED90, *(unsigned *)0xE000ED94
set $i = 0
while $i < 8
  set *(unsigned *)0xE000ED98 = $i
  printf "ch10 mpu alice [%d] RBAR=0x%08x RASR=0x%08x\n", $i, *(unsigned *)0xE000ED9C, *(unsigned *)0xE000EDA0
  set $i = $i + 1
end
tbreak z_impl_k_sem_count_get if _kernel.cpus[0].current == &z_main_thread
continue
printf "ch10 main: priv_stack_start=0x%x\n", z_main_thread.arch.priv_stack_start
set $i = 0
while $i < 8
  set *(unsigned *)0xE000ED98 = $i
  printf "ch10 mpu main [%d] RBAR=0x%08x RASR=0x%08x\n", $i, *(unsigned *)0xE000ED9C, *(unsigned *)0xE000EDA0
  set $i = $i + 1
end
