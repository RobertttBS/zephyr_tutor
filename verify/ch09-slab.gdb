# build: build-heap-app
# 第 2 回：free list 每一步
define dump
  printf "ch9 step %d: used=%u free_list=+%d chain:", $arg0, lab_slab.info.num_used, lab_slab.free_list ? lab_slab.free_list - lab_slab.buffer : -1
  set $p = lab_slab.free_list
  while $p != 0
    printf " +%d", $p - lab_slab.buffer
    set $p = *(char **)$p
  end
  printf "\n"
end
break lab_slab_demo
continue
printf "ch9 sizeof(k_mem_slab)=%u buffer=%p block=%u num=%u waitq_empty=%d\n", sizeof(struct k_mem_slab), lab_slab.buffer, lab_slab.info.block_size, lab_slab.info.num_blocks, lab_slab.wait_q.waitq.head == &lab_slab.wait_q.waitq
break lab_step
continue
dump 10
continue
dump 11
continue
dump 12
continue
dump 13
continue
dump 14
continue
dump 15
continue
dump 16
continue
dump 17
continue
dump 18
printf "ch9 waiter pending: state=0x%x in slab waitq=%d\n", _k_thread_obj_slab_wait.base.thread_state, (struct k_thread *)lab_slab.wait_q.waitq.head == &_k_thread_obj_slab_wait
break z_sched_wake_thread_locked
continue
dump 19
