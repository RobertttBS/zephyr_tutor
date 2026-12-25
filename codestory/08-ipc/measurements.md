# Ch8 實測值與製作紀錄

build：`B11`（`build-ipc`，本 repo 的 `apps/ipc`）。重跑：`PORT=24800 verify/run.sh ch08-sem ch08-pi ch08-restore ch08-cvev ch08-queue ch08-msgq ch08-pipe ch08-mbox` 和 `verify/serial.sh ~/zephyrproject/build-ipc/zephyr/zephyr.elf`。

## 2026-12-25 實測

- 序列埠全部 18 行見 `apps/ipc/src/main.c` 各段的 `printk`；重點：`pi_sem: low_prio=8 order=MH high_waited=160ms`、`pi_mutex: low_prio=4 order=HM high_waited=30～40ms`、`pi_two: both=4 after_a=6 after_b=8`、`pi_timeout: ret=-11 low_prio=4 then 8`。毫秒值受 10 ms tick 和 QEMU 影響，只看大小。
- 2026-12-25 重跑（雲端 QEMU）：不帶 `-icount` 時 `pi_sem` 多為 130～140 ms、`pi_mutex` 30～40 ms；帶 `-icount shift=6,align=off,sleep=off` 時 3 次都是 130 和 30 ms。電腦很忙時會變大（量到過 260 和 80 ms），上一行的 160 ms 應該也是這樣來的（未確認）。頁面改用 130～140 ms，等於 mid 的 100 ms 加上 low 剩下的 30～40 ms。
- GDB：`verify/ch08-*.expected`。
- 「動手改」：`ipc_condvar_demo` 的 `k_condvar_broadcast` 改成 `k_condvar_signal`，輸出 `woken=0 done=1`。用暫存副本 build 並執行過。
- 第 9 回 close：暫存副本加 `k_pipe_close` 後 `close: write=-32 read=3 read=-32`。
- `k_busy_wait` 量的是經過時間，被插隊的時間也算在內；範例改用 1 ms 一段的 `work_ms`。
- `K_MUTEX` 兩把鎖的情節要讓 mid 先排進 b 的隊伍，否則 low 被提高到 4 之後 mid 沒有機會執行。

## 進度

- 第 1–10 回完成，build.js、check.js 0 fail 0 warn。

## 只依原始碼、沒有實測

- 多層等待鏈、死結偵測、`CONFIG_PRIORITY_CEILING` 非預設值。
- `k_queue_alloc_append`、`k_pipe_reset`、`k_mbox_async_put`、`k_msgq_put_front`。
- 逾時降級不沿鏈傳遞（第 4 回）。

## code-walkthrough

- codeviz/08-ipc：pi-intro、pi-overview、pi-detail、msgq-intro、msgq-overview（layout-pi.js、layout-msgq.js 各一張地圖）。

## 驗收（最後一次）

- build.js、check.js：10 頁 0 fail 0 warn；walkthrough 5 頁 ok；verify 8 支 ch08-* 全部 ok。
- layout-check.js（1440、1024、390，深淺色）：無遮擋、無橫向溢出、無 JS 例外；只有模板按鈕低於 32px。
- 程式碼面板亂碼已修：gen-lib.js 預設改用 utf8，頁面記下 `meta.encoding`，check.js 依它重讀（舊頁面沒有這一欄時用 latin1）。

## 章節審查後的修正（2026-12-25）

- ready queue 同優先級的順序：GDB 停在 `z_pend_curr`，`runq.queues[20]` 排頭 t_high、排尾 t_low；`runq.queues[22]` 排頭 t_mid、排尾 t_low。圖解頁原本把 low 畫在前面，已改成後放的排後面。
- `verify/serial.sh` 不帶參數跑的是 B10。本章要帶 `~/zephyrproject/build-ipc/zephyr/zephyr.elf`。
