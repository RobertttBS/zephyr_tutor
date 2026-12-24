# build: build-ipc
# 第 8 回與 CW：msgq 的環形緩衝區。W/R 用「第幾格」表示
define ring
  printf "ch8 ring %s: R=%d W=%d used=%u slots=%x,%x,%x\n", $arg0, (ipc_msgq.read_ptr - ipc_msgq.buffer_start)/4, (ipc_msgq.write_ptr - ipc_msgq.buffer_start)/4, ipc_msgq.used_msgs, ((unsigned *)ipc_msgq.buffer_start)[0], ((unsigned *)ipc_msgq.buffer_start)[1], ((unsigned *)ipc_msgq.buffer_start)[2]
end
break ipc_msgq_demo
continue
printf "ch8 msgq: sizeof=%d msg_size=%u max=%u buf=%d\n", sizeof(struct k_msgq), ipc_msgq.msg_size, ipc_msgq.max_msgs, ipc_msgq.buffer_end - ipc_msgq.buffer_start
ring "start"
break z_impl_k_msgq_put
continue
finish
ring "put1"
continue
finish
ring "put2"
continue
finish
ring "put3"
delete
break z_impl_k_msgq_get
continue
ring "full"
finish
ring "get1"
break z_impl_k_msgq_put
continue
finish
ring "wrap"
delete
break msg_q.c:248
continue
printf "ch8 sender blocks: used=%u\n", ipc_msgq.used_msgs
delete
break z_impl_k_msgq_get
continue
ring "sender-waiting"
printf "ch8 head is sender=%d\n", (struct k_thread *)ipc_msgq.wait_q.waitq.head == &t_mid
finish
ring "after-refill"
break msgq_receiver
continue
delete
break z_impl_k_msgq_put
continue
printf "ch8 direct in: head is receiver=%d dest on its stack=%d used=%u\n", (struct k_thread *)ipc_msgq.wait_q.waitq.head == &t_mid, (char *)t_mid.base.swap_data >= (char *)mid_stack && (char *)t_mid.base.swap_data < (char *)mid_stack + sizeof(mid_stack), ipc_msgq.used_msgs
finish
ring "direct"
printf "ch8 direct out: receiver copy=0x%x state=0x%x\n", *(unsigned *)t_mid.base.swap_data, t_mid.base.thread_state
