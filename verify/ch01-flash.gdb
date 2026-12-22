# build: build-sync
# flash 裡 semaphore 初值（LMA 0x2e44，32 B）有誰讀：先確認 rwatch 會觸發，再看複製完之後
rwatch *(unsigned long long *)0x2e44
rwatch *(unsigned long long *)0x2e4c
rwatch *(unsigned long long *)0x2e54
rwatch *(unsigned long long *)0x2e5c
continue
printf "ch1-3 first read: during memcpy=%d\n", $pc >= ((unsigned)memcpy & ~1) && $pc < ((unsigned)memcpy & ~1) + 64
disable
break z_cstart
continue
enable
printf "ch1-3 z_cstart: ram==flash %d\n", *(unsigned *)0x20000048 == *(unsigned *)0x2e4c
break z_impl_k_sem_take
ignore $bpnum 19
continue
printf "ch1-3 stopped at k_sem_take=%d (20th call; 1 = no flash read since z_cstart)\n", $pc >= (unsigned)z_impl_k_sem_take - 1 && $pc < (unsigned)z_impl_k_sem_take + 16
