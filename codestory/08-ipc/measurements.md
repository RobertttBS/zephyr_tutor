# Ch8 實測值與製作紀錄

build：`B11`（`build-ipc`，本 repo 的 `apps/ipc`）。重跑：`PORT=24800 verify/run.sh ch08-sem ch08-pi ch08-restore ch08-cvev ch08-queue ch08-msgq ch08-pipe ch08-mbox` 和 `verify/serial.sh ~/zephyrproject/build-ipc/zephyr/zephyr.elf`。

## 進度

- 2026-12-25：app、GDB 腳本、回目表（10 回）完成。
- 2026-12-25：第 1–6 回完成，build.js、check.js 0 fail 0 warn。
