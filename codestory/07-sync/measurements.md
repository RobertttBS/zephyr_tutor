# Ch7 實測值與製作紀錄

build：`B10`（`build-lab`，本 repo 的 `apps/lab`）。全部可以重跑：`verify/run.sh ch07-lock ch07-wait ch07-lab` 和 `verify/serial.sh`。

## 2026-12-22 實測

- 序列埠：`sched_lock: locked=0 unlocked=1`、`wait_queue: order=HL ret=0,0`、`wait_timeout: ret=-11`、`irq_lock: in_sched_lock=1 in_irq_lock=0 after=1`、`irq_nested: outer=0x0 inner=0x20 after_inner=0x20 after_outer=0x0`、`lost_wakeup: flag=1 left=0`。
- 第 1、3 回：`verify/ch07-lock.expected`。
- 第 4、5 回：`verify/ch07-wait.expected`。腳本在 high 進入 `z_pend_curr` 時寫 ICSR 的 PENDSTSET，手動掛起一次 SysTick。
- 第 4–6 回：`verify/ch07-lab.expected`。
- 第 2 回：`sizeof(struct k_spinlock)` 是 0；`nm` 顯示 `_sched_spinlock`、`sem_lock`、`work_lock` 在同一個位址 `0x2000089d`。改 `apps/lab` 後位址可能改變，要重查。
- 「動手改」：`wait_low` 的優先級從 6 改成 5，輸出變成 `wait_queue: order=LH ret=0,0`。用暫存副本 build 並執行過。

## 只依原始碼、沒有實測的部分

- 多核、`CONFIG_SPIN_VALIDATE`、`CONFIG_WAITQ_SCALABLE` 的行為。
- 第 3 回：`k_sched_unlock` 加 1 之後、重新選人之前的中間狀態。
- 第 6 回：由優先級 7 的執行緒或 ISR 呼叫 give 時會不會換人。
- 在 ISR 裡呼叫 `z_pend_curr` 會 `k_panic()`。
- 第 3 回的計時器到期時間（第 10～20 ms 之間、晚 20～30 ms）和第 5 回的睡眠時間（10～20 ms、大約 70～80 ms）：由 `kernel/timeout.c` 多算 1 個 tick 推算，沒有量。
