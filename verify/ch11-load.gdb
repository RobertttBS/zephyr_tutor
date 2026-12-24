# build: build-timeout
# qemu: -icount shift=6,align=off,sleep=off
# 第 3 回：每次啟動計時器之後 SysTick->LOAD 的值（app 自己記下來，跑完才停）
break lab_cancel
continue
printf "ch11 LOAD after A=%u B=%u C=%u\n", load_after[0], load_after[1], load_after[2]
