# Ch11 實測值與製作紀錄

build：`B12`（`build-timeout`，本 repo 的 `apps/timeout`）。對照組 `build-timeout-tick`（同一個 app 加 `-DCONFIG_TICKLESS_KERNEL=n`，只有 `ch11-tick` 用）。
重跑：`PORT=25100 verify/run.sh ch11-idle ch11-tick ch11-list ch11-expire ch11-cancel ch11-period ch11-load`。

## 進度

- code-story 5 回完成（回目表 → 第 1–5 回），build.js 和 check.js 0 fail 0 warn。
- code-walkthrough 完成：`codeviz/11-timer/` 的 intro（7 步）、overview（16 步）、delta（35 步，插入、到期、取消）。delta 的 port 和 `verify/ch11-list`、`ch11-expire`、`ch11-cancel` 比對。
- 版面：1100 與 500 寬截圖看過抽樣的節與步驟；`layout-check.js` 在 9 頁沒有遮擋和橫向溢出，只回報模板既有的小按鈕。

## 實測

- 序列埠（`verify/serial.sh build-timeout/zephyr/zephyr.elf`）：`idle_second: slept=101 ticks`、`three: order=BAC at=3,5,10 ipsr=15`、`cancel: order=BC at=3,10 count=2`、`periodic: status=3 at=4,7,10`、`sync: count=1 at=3`。
- `load:` 那一行在不帶 `-icount` 時是 `4,2,2`（主機時間讓倒數多走了一點），`west build -t run`（帶 `-icount sleep=off`）是 `5,3,3`。
- `ch11-idle`：tickless 睡 1 秒進 2 次 ISR；`ch11-tick`：101 次。
- `ch11-list`：`B=3 A=2 C=5`，`main=6`。`ch11-cancel`：`B=3 C=7`。
- `ch11-expire`：通報 3、2、5、6；`curr_tick` 103→106→108→113→119。
- `ch11-load`：LOAD = 599284、359027、359027。
- 「動手改」：`tm_a` 改成 `K_MSEC(20)`，輸出 `three: order=ABC at=3,3,10`。用暫存副本 build 並執行過（`serial.sh` 和 `west -t run`）。

## QEMU 時鐘的影響

- GDB 停下再繼續時，`-icount …,sleep=off` 會讓虛擬時間跳到下一個計時器期限，`curr_tick` 每停一次多 100。所以 ch11 的量測（`ch11-load` 除外）用 `sleep=on`。
- 不帶 `-icount` 時，主機忙碌（多個 QEMU 平行跑）會讓 tick 數抖動，也不採用。
- `ch11-load` 跑完才停一次，用 `sleep=off`（和 `west` 相同）。

## 只依原始碼、沒有實測的部分

- 實體硬體上 SysTick 一次最多約 1.39 秒（24 位元 LOAD，12 MHz），實際中斷次數未確認。確認方法：在實體板用 `ch11-idle.gdb` 同樣的中斷點計數。
- 多核、時間片、`SLOPPY_IDLE`、其他 timeout backend。
