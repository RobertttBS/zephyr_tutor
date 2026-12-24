# build: build-pm-app
# qemu: -icount shift=6
# 第 3 回：state lock 和 latency request 把較深的狀態排除
tbreak pm_policy_state_lock_get
continue
printf "ch12 before lock: lock_cnt=%d,%d,%d unlock_mask=%#x latency_mask=%#x\n", (int)lock_cnt[0], (int)lock_cnt[1], (int)lock_cnt[2], (int)unlock_mask, (int)latency_mask
# 上鎖後第一次進 pm_system_suspend，r0 就是 idle 算出的 tick
tbreak *pm_system_suspend
continue
set $ticks = (int)$r0
tbreak pm_state_set
continue
printf "ch12 E locked: lock_cnt=%d,%d,%d unlock_mask=%#x ticks=%d state=%d\n", (int)lock_cnt[0], (int)lock_cnt[1], (int)lock_cnt[2], (int)unlock_mask, $ticks, (int)state
tbreak pm_policy_latency_request_add
continue
printf "ch12 F add: value_us=%u\n", $r1
tbreak pm_state_set
continue
printf "ch12 F limited: latency_mask=%#x unlock_mask=%#x max_latency_us=%d state=%d\n", (int)latency_mask, (int)unlock_mask, max_latency_us, (int)state
