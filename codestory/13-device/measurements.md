# Ch13 實測值與製作紀錄

- 2026-12-25：回目表 5 回完成。build：B1（build）、B16（build-device-app）。
- 動手改：暫存副本把 broken_uart_init 改成 return 0，build-device-lab 執行得 ready broken=1、init_res=0 binding=1、len=1。
- 量測：verify/run.sh ch13-struct ch13-init ch13-poll ch13-poly（PORT=25300）。
- 實體板上時脈未開就寫 UART 暫存器的結果未確認。
- 第 1–5 回 build.js、check.js 通過。
- 第 1–5 回、intro、overview 完成。桌機 1100、手機 500 截圖看過；手機上寬圖改用表格或單欄流程圖。
- overview 不做 detail 頁：沒有跨多步才看得出的資料變化。
- 發現：SoC 的 UART 時脈開啟（SYS_INIT，50_SUB_0_）排在三個 UART 裝置初始化（50_SUB_00018_…）之後；QEMU 量到進入時 RCGC1=0x0。
- 2026-12-25 審查：修 DEVICE_DT_GET 寫錯節點的敘述（DT_NODELABEL(nope) 實測是編譯錯誤 undeclared，不是連結錯誤；啟用但沒 driver 的 DT_NODELABEL(sysclk) 才是連結錯誤 undefined reference）；動手改在暫存副本重跑通過。
