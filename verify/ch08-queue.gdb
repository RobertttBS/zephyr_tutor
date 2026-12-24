# build: build-ipc
# 第 7 回：FIFO 的串列就串在使用者的資料上
break ipc_queue_demo
continue
break z_impl_k_queue_get
continue
printf "ch8 fifo 3 items: head is A=%d A.next is B=%d B.next is C=%d tail is C=%d sizeof(k_fifo)=%d\n", (void *)ipc_fifo._queue.data_q.head == &item_a, item_a.reserved == &item_b, item_b.reserved == &item_c, (void *)ipc_fifo._queue.data_q.tail == &item_c, sizeof(struct k_fifo)
delete
break z_impl_k_queue_get if queue == &ipc_lifo._queue
continue
printf "ch8 lifo 3 items: head is C=%d C.next is B=%d\n", (void *)ipc_lifo._queue.data_q.head == &item_c, item_c.reserved == &item_b
delete
break k_queue_append if data == &item_d
continue
printf "ch8 handoff in: waiter is head=%d\n", (struct k_thread *)ipc_fifo._queue.wait_q.waitq.head == &t_mid
finish
printf "ch8 handoff out: list head=%d swap_data is D=%d\n", ipc_fifo._queue.data_q.head != 0, t_mid.base.swap_data == &item_d
