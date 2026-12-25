# build: build-pm-app
# qemu: -icount shift=6
# 第 4 回：睡前把 BASEPRI 留在 0x20，QEMU 的 WFI 照樣被 SysTick 叫醒（真實硬體不會）
tbreak pm_state_set
continue
tbreak *((unsigned)&arch_pm_state_set_prepare + 8 & ~1)
continue
set $r3 = 0x20
tbreak *(((unsigned)&pm_state_set & ~1) + 0x14)
continue
printf "ch12 before wfi: insn=0x%x basepri=0x%x primask=%d systick_pending=%d\n", *(unsigned short *)$pc, $basepri, $primask, (*(unsigned *)0xe000ed04 >> 26) & 1
tbreak *arch_pm_state_set_finish
continue
printf "ch12 after wfi: basepri=0x%x primask=%d systick_pending=%d\n", $basepri, $primask, (*(unsigned *)0xe000ed04 >> 26) & 1
