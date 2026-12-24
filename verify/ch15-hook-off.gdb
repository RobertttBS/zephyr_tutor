# build: build-debug
# 第 1 回：tracing 關掉時，sem 的函式裡沒有任何 hook 呼叫
printf "ch15 off: sizeof give=%d\n", (char *)&z_impl_k_sem_take - (char *)&z_impl_k_sem_give
break z_impl_k_sem_give
continue
printf "ch15 off: in give, sem is dbg_sem=%d\n", sem == &dbg_sem
