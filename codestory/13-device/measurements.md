# Ch13 實測值與製作紀錄

- 2026-12-25：回目表 5 回完成。build：B1（build）、B16（build-device-app）。
- 動手改：暫存副本把 broken_uart_init 改成 return 0，build-device-lab 執行得 ready broken=1、init_res=0 binding=1、len=1。
- 量測：verify/run.sh ch13-struct ch13-init ch13-poll ch13-poly（PORT=25300）。
- 實體板上時脈未開就寫 UART 暫存器的結果未確認。
- 第 1–5 回 build.js、check.js 通過。
