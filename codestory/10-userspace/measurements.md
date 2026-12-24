# Ch10 實測值與製作紀錄

build：`B14`（`build-user-app`，本 repo 的 `apps/userspace`，`mps2/an385`）與 `B3`（`build-user`）。
全部可以重跑：`PORT=25000 verify/run.sh ch10-kobj ch10-svc ch10-deny ch10-b3`。
`run.sh` 的 QEMU 命令寫死 `lm3s6965evb`；腳本第二行的 `# qemu: -machine mps2-an385` 後出現者生效，實測可用，不需要自有的 run 腳本。

## 2026-12-25 實測

- B3 序列埠：`Hello World from UserSpace! (mps2/an385)`。
- B14 序列埠：alice 寫分享變數、give granted_sem、access_check 回 -1、give other_sem 得到 `ZEPHYR FATAL ERROR 3: Kernel oops`；bob 寫 `kernel_secret` 得到 `MPU FAULT`、`MMFAR 0x20000868`、reason 19。
- 物件表：B14 22 筆，B3 18 筆。`CONFIG_DYNAMIC_OBJECTS` 未開，`nm` 顯示 `k_object_find` 與 `z_object_gperf_find` 同在 `0x000000c0`。
- GDB 在 user mode 停下時讀不到 MPU 暫存器（`0xE000ED90`），要停在特權模式的函式裡讀。
- 「動手改」：多給 alice `other_sem` 權限後，`access_check=0`、`alice: still alive`、`main: other count=1`，bob 仍被中止。用暫存副本 build 到 `build-user-app-lab` 並執行過。

## 只依原始碼、沒有實測的部分

- 亂填位址時 `k_object_find` 回 `NULL`；`-EBADF`、`-EINVAL` 路徑。
- `CONFIG_DYNAMIC_OBJECTS=y` 的 dlist 查找。
- `CONFIG_LOG=y` 時印出的權限錯誤訊息。
- 多核。

## code-walkthrough（codeviz/10-userspace）

- 頁面：intro（8 步 concept）、overview（14 步 narr）、stack（15 步 run）。
- stack.html 的 port 會把算出的 PSP、LR 和 `verify/ch10-svc.expected` 比對，不一致就建置失敗。
- 2026-12-25 章節審查：用 headless Chrome 看過三頁全部 37 步的 1100 與 500 寬。手機上地圖需左右滑動（viewer 既有行為）。
