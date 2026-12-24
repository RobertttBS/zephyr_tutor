# build: build-ipc
# 第 10 回：mailbox
break ipc_mbox_demo
continue
printf "ch8 mbox: sizeof(k_mbox)=%d sizeof(k_mbox_msg)=%d\n", sizeof(struct k_mbox), sizeof(struct k_mbox_msg)
break mailbox.c:315
continue
printf "ch8 mbox matched: sender waits, receiver state=0x%x rx queue empty=%d tx queue empty=%d out=%d\n", t_mid.base.thread_state, ipc_mbox.rx_msg_queue.waitq.head == &ipc_mbox.rx_msg_queue.waitq, ipc_mbox.tx_msg_queue.waitq.head == &ipc_mbox.tx_msg_queue.waitq, mbox_out[0]
delete
break k_mbox_data_get
continue
printf "ch8 mbox data_get: sender state=0x%x size=%u tx_data[0]=%c\n", z_main_thread.base.thread_state, rx_msg->size, *(char *)rx_msg->tx_data
finish
printf "ch8 mbox after copy: out=%s\n", mbox_out
