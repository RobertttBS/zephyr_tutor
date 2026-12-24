# build: build-debug-trace
# 第 2 回：hook 從 sem.c 走到使用者的函式，呼叫時中斷是擋住的
printf "ch15 on: sizeof give=%d\n", (char *)&z_impl_k_sem_take - (char *)&z_impl_k_sem_give
break sys_trace_k_sem_give_enter_user
continue
printf "ch15 on: hook basepri=0x%x sem is dbg_sem=%d give count before=%u\n", $basepri, sem == &dbg_sem, dbg_trace_give
delete
break thread_analyzer_print
continue
printf "ch15 on: give=%u take=%u\n", dbg_trace_give, dbg_trace_take
