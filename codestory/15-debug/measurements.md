# Ch15 實測紀錄（2026-12-25）

Build：B6 `build-debug`（apps/debug）、B18 `build-debug-trace`（+trace.conf）、對照組 `build-debug-sentinel`（+sentinel.conf），board `qemu_cortex_m3`。

## 進度
- code-story 6 回完成，build.js / check.js 0 fail 0 warn。
- GDB：`PORT=25500 verify/run.sh ch15-hook-off ch15-hook-on ch15-sentinel ch15-analyzer ch15-fatal`

## 量測
- `z_impl_k_sem_give`：B6 100 byte、B18 112 byte；B6 的 ELF 沒有 `sys_trace_` 符號。
- B18：`trace: give=3 take=3`；hook 內 `basepri=0x20`。
- sentinel：`greedy` 在 `k_msleep` 的換人路徑被抓到，`thread_state` 0x4 → abort 後 0xc。
- analyzer（`west build -t run`）：worker 160 / 352 / 512。把 `scratch[200]` 改成 100：256 / 256 / 512（`worker_entry` 的 `sub sp` 由 #200 變 #104）。
- fatal：ipsr=6、CFSR=0x02000000、reason=30。
- coredump：9 段記憶體，`core.bin` 5957 byte；GDB `bt` 得 `average (total=51966, count=0)`，`p samples`=0，`p dbg_sem.count` 讀不到。

## 重跑 coredump
序列埠輸出存成 serial.log 之後，照第 6 回第 4 節的指令。需要 `~/zephyrproject/.venv` 的 python（系統 python 沒有 pyelftools）。

## 做法紀錄
- 寫到 0x60000000 在 QEMU lm3s6965 不會 fault，改用除以 0。

## code-walkthrough
- `codeviz/15-debug`：`intro.html`（9 步）、`overview.html`（12 步）。沒有 detail 頁。
- 在 1024 寬度，圖解區要左右捲 39px。原因是共用 viewer 的圖最小寬度是 600px。
