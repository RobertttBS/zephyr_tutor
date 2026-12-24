# build: build-heap-app
# 第 6 回：k_heap 的靜態初始化、等待與叫醒
break statics_init
continue
printf "ch9 before init: heap=%p init_bytes=%u\n", lab_kheap.heap.heap, lab_kheap.heap.init_bytes
finish
printf "ch9 after init: heap set=%d buf offset=%u end=%u\n", lab_kheap.heap.heap != 0, (char *)lab_kheap.heap.heap - (char *)&kheap_lab_kheap, lab_kheap.heap.heap->end_chunk
break lab_step if $r0 == 20
continue
printf "ch9 both waiting: a=0x%x b=0x%x head is a=%d free=%u\n", _k_thread_obj_heap_a.base.thread_state, _k_thread_obj_heap_b.base.thread_state, (struct k_thread *)lab_kheap.wait_q.waitq.head == &_k_thread_obj_heap_a, lab_kheap.heap.heap->free_bytes
break z_unpend_all
continue
printf "ch9 unpend_all from k_heap_free: free=%u\n", lab_kheap.heap.heap->free_bytes
break z_pend_curr
continue
printf "ch9 pend again: current is b=%d got_a set=%d b=%p free=%u\n", _kernel.cpus[0].current == &_k_thread_obj_heap_b, got_a != 0, got_b, lab_kheap.heap.heap->free_bytes
delete
break lab_step if $r0 == 21
continue
printf "ch9 step 21: a set=%d b=%p b state=0x%x head is b=%d\n", got_a != 0, got_b, _k_thread_obj_heap_b.base.thread_state, (struct k_thread *)lab_kheap.wait_q.waitq.head == &_k_thread_obj_heap_b
delete
break lab_step if $r0 == 22
continue
printf "ch9 step 22: b set=%d b==a=%d\n", got_b != 0, got_b == got_a
