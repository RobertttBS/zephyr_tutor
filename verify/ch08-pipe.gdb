# build: build-ipc
# 第 9 回：pipe
break ipc_pipe_demo
continue
printf "ch8 pipe: size=%u\n", ipc_pipe.buf.size
break z_impl_k_pipe_read
continue
printf "ch8 pipe full: used=%u waiting=%u writer state=0x%x\n", (unsigned)(ipc_pipe.buf.write_idx - ipc_pipe.buf.read_idx) & 0xffff, ipc_pipe.waiting, t_mid.base.thread_state
delete
break z_impl_k_pipe_write if len == 3
continue
printf "ch8 pipe reader waits: used=%u waiting=%u\n", (unsigned)(ipc_pipe.buf.write_idx - ipc_pipe.buf.read_idx) & 0xffff, ipc_pipe.waiting
continue
printf "ch8 pipe after xyz: used=%u waiting=%u rbuf=%s\n", (unsigned)(ipc_pipe.buf.write_idx - ipc_pipe.buf.read_idx) & 0xffff, ipc_pipe.waiting, pipe_rbuf
