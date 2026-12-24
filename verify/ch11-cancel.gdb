# build: build-timeout
# qemu: -icount shift=6,align=off,sleep=on
# 第 2 回：取消排在中間的 A，它的 dticks 併給後面的 C
source ch11-dl.inc
break lab_cancel
continue
break *z_impl_k_timer_stop
continue
printf "ch11 before stop A:\n"
dl
finish
printf "ch11 after stop A:\n"
dl
printf "ch11 A linked=%d status=0x%x\n", tm_a.timeout.node.next != 0, tm_a.status
