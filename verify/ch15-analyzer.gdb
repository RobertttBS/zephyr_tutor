# build: build-debug
# 第 4 回：剩下的 0xaa 就是沒用過的堆疊
break thread_analyzer_print
continue
set $p = (unsigned char *)_k_thread_obj_worker.stack_info.start
set $n = 0
while $p[$n] == 0xaa
set $n = $n + 1
end
printf "ch15 analyzer: worker size=%u unused=%d used=%d\n", _k_thread_obj_worker.stack_info.size, $n, _k_thread_obj_worker.stack_info.size - $n
printf "ch15 analyzer: first used byte offset=%d value=0x%x\n", $n, $p[$n]
