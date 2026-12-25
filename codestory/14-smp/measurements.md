# Ch14 實測值與製作紀錄

build：`B17`（`build-smp-app`，本 repo 的 `apps/smp`），對照 `B4`（`build-smp`，`samples/synchronization`）。
重跑：`PORT=25400 verify/ch14-run.sh`（aarch64 GDB、`qemu-system-aarch64 -smp cpus=2`，腳本副檔名 `.gdb64`）。

## 2026-12-25 實測

- `B4`：build 成功，QEMU 印出 `thread_a ... cpu 0`、`thread_b ... cpu 1` 輪流（單次觀察，配對不保證固定）。
- `B17` 序列埠：`verify/ch14-app.expected`。
- GDB：`verify/ch14-{percpu,spin,global,wake}.expected`。
- 動手改：`LOW_PRIO` 改成 `K_PRIO_COOP(3)`，暫存副本 build 執行 3 次，都是 `low_finished_first=1`、`latency_under_5ms=0`。

## 第 3 回：拿著 irq_lock 睡覺會卡死（範例的前一版）

`sleeper` 和 `other` 用優先級 5（會被時間切片）時，4 個 QEMU 平行執行，約幾十到一百多次出現一次永遠不結束。卡住時 GDB：
- thread 1（CPU0）在 `arch_cpu_idle`；thread 2（CPU1）在 `z_smp_global_lock` → `other_entry`。
- `timeout_list` 排頭是 `slice_timeout`（`dticks=3`），後面是 `sleeper_thread` 的 timeout。
- CPU1 `CNTV_CTL_EL0=0x5`（啟用且已到期）、`CNTV_CVAL_EL0=0x5f5e10`；CPU0 `CNTV_CVAL_EL0=0x4c4b4001c9c38`。
改成 `K_PRIO_COOP(2)` 後，同樣方式跑 240 次沒有再出現。

## 審查（2026-12-25）：放鎖路徑不看持有者

- `z_smp_release_global_lock` 只看換上來的執行緒。CPU0 的執行緒拿著 `irq_lock` 忙著執行時，CPU1 的執行緒呼叫 `k_thread_priority_set` 換人，`global_lock` 被清掉，第三個執行緒進了臨界區。`apps/smp/src/release.c`，序列埠 `global_release: other_got_lock_inside=1`。
- 暫存 app（沒有進 repo）量到：持有者用 `k_msleep`、`k_sem_take`、`k_yield` 換人時，別的 CPU 都拿不到鎖；持有者睡覺時，同一 CPU 的另一條呼叫 `k_thread_priority_set` 換人後，別的 CPU 拿到鎖。
- 持有者自己呼叫 `k_thread_priority_set`、沒有換人：GDB 停在 `holder` 拿著 `irq_lock` 忙等時，借它的身分呼叫一次。`global_lock` 1 → 0，層數 1 → 0，CPU0 上仍是 `holder`，中斷仍關著。重跑：`verify/ch14-run.sh ch14-selfprio`。

## 只依原始碼、沒有實測

- `arch_spin_relax` 的 FPU flush、ticket spinlock、IPI_OPTIMIZE、IPI work queue、halt 遠端執行緒。
- 實體硬體上的時序和快取行為。QEMU 不模擬快取。
- `z_sched_switch_spin` 真的轉圈的情況（需要兩個 CPU 剛好撞在一起）。

## code-walkthrough（codeviz/14-smp）

- `intro.html`（7 步）、`overview.html`（12 步）、`handoff.html`（13 步，`run`）。`handoff` 產生時比對 `verify/ch14-wake.expected`。
- 版面：1440、1024、390 三個寬度、深淺兩色跑 `layout-check.js`，沒有遮擋和橫向溢出。
- `layout-check.js` 回報按鈕高度不到 32px，來自共用版型（`tools/`），本章沒有改。
