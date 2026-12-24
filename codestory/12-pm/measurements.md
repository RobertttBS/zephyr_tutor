# Ch12 實測值與製作紀錄

build：`B15`（`build-pm-app`，本 repo 的 `apps/pm`，`qemu_cortex_m3`）。SoC hook（`src/soc_pm.c`）和 3 個電源狀態（`app.overlay`）是教材自製，不代表真實晶片。

重跑：`PORT=<port> verify/run.sh ch12-idle ch12-policy ch12-lock ch12-sleep ch12-device ch12-async`（腳本用 `-icount shift=6`）。

## 2026-12-25 實測

- 序列埠：A–F 依序是 `k_cpu_idle`、`runtime-idle`、`suspend-to-idle`、`standby`、`suspend-to-idle`（鎖 standby）、`runtime-idle`（latency 5000 µs）。
- idle 算出的 tick：睡 10／50／300／800 ms 得到 2／6／31／81；`K_FOREVER` 得到 `0x7fffffff`（`CONFIG_SYSTEM_CLOCK_SLOPPY_IDLE` 沒有打開）。
- SysTick 驅動收到扣掉 exit latency 的 tick（31 → 30），但 `LOAD` 沒有改。
- 被叫醒時 `PRIMASK=1`、`BASEPRI=0`、SysTick pending；`sys_clock_isr` 在 idle 解鎖後才執行。
- device runtime：usage 0→1→2→1→0，再 put 回 `-EALREADY`；`put_async` 狀態 2（suspending），`get` 取消工作且不呼叫 callback。
- UART console 也呼叫 `pm_device_runtime_get`／`put_async`，GDB 中斷點要加 `if $r0 == (unsigned)&__device_sensor`。
- 「動手改」：`deep` 的 `min-residency-us` 改 900000，只有 D 行變成 `suspend-to-idle`（暫存副本 build 並執行過）。

## B5 的嘗試

`zephyr/samples/subsys/pm/latency` 加 `qemu_cortex_m3`（`build-pm`）可以直接 build 和執行，但板子沒有 power state，不會進入任何狀態。把 `boards/native_sim.overlay` 的 `&cpu0` 改成 `&{/cpus/cpu@0}` 後有進入狀態，但多數是 `RUNTIME_IDLE`，跟 `tests.yaml` 的預期不符。原因未確認；確認方法：在 `pm_policy_next_state` 停下看 `ticks`。所以本章改用 `B15`。

## 沒有實測的部分

- 真實晶片的省電量、喚醒時間。
- `pm_policy_event_register`、`pm_state_force`、power domain、暫停失敗的路徑。
- get 遇到「暫停工作已在執行」時的等待路徑。

## code-walkthrough（codeviz/12-pm）

- 「idle 決定電源狀態」：intro 9 步、overview 12 步（全部 `narr`），情境是睡 300 ms。沒有做 detail 頁。
- 重建：`node tools/code-walkthrough/scripts/build.js codeviz/12-pm --notes`。
- 手機寬度下，關係圖要左右滑動（viewer 的既有行為）。
