# Zephyr 核心導讀

Zephyr RTOS 核心導讀教材，原始碼固定在 commit `f6d6c71e94a`。

線上閱讀：https://robertttbs.github.io/zephyr_tutor/

## 從哪裡開始

- **先懂執行（推薦初學者）**：Ch1 → Ch3 → Ch4 → Ch5 → Ch6 → Ch7 → Ch8 → Ch9 → Ch10 → Ch11 → Ch12 → Ch13 → Ch14 → Ch15，最後再讀 Ch2。Ch2 講 Kconfig 和 devicetree 怎麼產生設定，不影響理解執行緒與排程。
- **照建置順序**：Ch1 → Ch2 → Ch3 → Ch4 → Ch5 → Ch6 → Ch7 → Ch8 → Ch9 → Ch10 → Ch11 → Ch12 → Ch13 → Ch14 → Ch15。適合已經在改板子設定的人。

每一回開頭有一題「先猜一題」，每一章最後有一個「動手改」實驗。實驗用的程式在 [apps/](https://github.com/RobertttBS/zephyr_tutor/tree/main/apps)：Ch1–Ch7 用 `apps/lab`，Ch8–Ch15 各章有自己的 app。

| 章 | 連載（code-story） | 逐步圖解（code-walkthrough） |
|---|---|---|
| Ch1 系統總覽與核心哲學 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/01-overview/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/01-overview/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/01-overview/overview.html) |
| Ch2 建置系統與組態引擎 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/02-build/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/02-build/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/02-build/overview.html) |
| Ch3 系統啟動與初始化流水線 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/03-boot/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/03-boot/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/03-boot/overview.html) |
| Ch4 執行緒模型與上下文切換 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/04-thread/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/04-thread/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/04-thread/overview.html) · [PendSV 細看](https://robertttbs.github.io/zephyr_tutor/codeviz/04-thread/pendsv.html) |
| Ch5 確定性排程器 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/05-sched/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/05-sched/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/05-sched/overview.html) · [bitmask + ctz 細看](https://robertttbs.github.io/zephyr_tutor/codeviz/05-sched/ctz.html) |
| Ch6 中斷處理與延遲執行 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/06-irq/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/06-irq/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/06-irq/overview.html) |
| Ch7 核心同步與鎖機制 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/07-sync/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/07-sync/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/07-sync/overview.html) · [等待與叫醒細看](https://robertttbs.github.io/zephyr_tutor/codeviz/07-sync/pend-wake.html) |
| Ch8 執行緒間通訊與資料傳遞 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/08-ipc/index.html) | [繼承 intro](https://robertttbs.github.io/zephyr_tutor/codeviz/08-ipc/pi-intro.html) · [繼承 overview](https://robertttbs.github.io/zephyr_tutor/codeviz/08-ipc/pi-overview.html) · [繼承細看](https://robertttbs.github.io/zephyr_tutor/codeviz/08-ipc/pi-detail.html) · [msgq intro](https://robertttbs.github.io/zephyr_tutor/codeviz/08-ipc/msgq-intro.html) · [msgq overview](https://robertttbs.github.io/zephyr_tutor/codeviz/08-ipc/msgq-overview.html) |
| Ch9 記憶體配置器與物件池 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/09-heap/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/09-heap/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/09-heap/overview.html) · [切開與合併細看](https://robertttbs.github.io/zephyr_tutor/codeviz/09-heap/split-merge.html) |
| Ch10 使用者模式與硬體記憶體保護 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/10-userspace/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/10-userspace/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/10-userspace/overview.html) · [堆疊切換細看](https://robertttbs.github.io/zephyr_tutor/codeviz/10-userspace/stack.html) |
| Ch11 時間管理與計時器子系統 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/11-timer/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/11-timer/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/11-timer/overview.html) · [差分串列細看](https://robertttbs.github.io/zephyr_tutor/codeviz/11-timer/delta.html) |
| Ch12 電源管理架構 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/12-pm/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/12-pm/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/12-pm/overview.html) |
| Ch13 統一裝置驅動模型 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/13-device/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/13-device/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/13-device/overview.html) |
| Ch14 對稱多處理 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/14-smp/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/14-smp/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/14-smp/overview.html) · [換手細看](https://robertttbs.github.io/zephyr_tutor/codeviz/14-smp/handoff.html) |
| Ch15 核心追蹤與除錯基礎設施 | [目錄](https://robertttbs.github.io/zephyr_tutor/codestory/15-debug/index.html) | [intro](https://robertttbs.github.io/zephyr_tutor/codeviz/15-debug/intro.html) · [overview](https://robertttbs.github.io/zephyr_tutor/codeviz/15-debug/overview.html) |

## 用 Claude 語音上課（實驗版）

Claude 會用說的講解，同時在頁面標出正在講的地方，並出選擇題。Ch1–Ch15 的 88 回都可以上。每一頁的選擇題也可以直接在線上作答，不需要 Claude。

需要 Claude 桌面版（有「Talk to Claude」語音功能）和 Node 22 以上，不需要其他金鑰。

1. 把這個 repo clone 到自己的電腦。
2. 在 Claude 桌面版開一個 Claude Code session，選這個資料夾。
3. 按「Talk to Claude」，說「上第 5 章第 5 回」。只說「開始上課」時，Claude 會先問你要上哪一回。

作答、跳節和筆記的說明見 [tutor/README.md](https://github.com/RobertttBS/zephyr_tutor/blob/main/tutor/README.md)。

## 用 Gemini 語音上課

不用 Claude，直接在網頁上和 Gemini 對話。需要 Node 22 以上和自己的 Gemini 金鑰。

1. 把這個 repo clone 到自己的電腦。
2. 到 https://aistudio.google.com/apikey 申請金鑰。
3. 執行 `cp tutor/.env.example tutor/.env`，把金鑰填在 `tutor/.env` 的 `GEMINI_API_KEY=` 後面。
4. 執行 `node tutor/server.js`。
5. 用 Chrome 打開 http://localhost:4173/ ，選一回，按「開始」，允許使用麥克風。

免費層的對話內容，Google 可能拿去改進產品。示範模式、打斷方式和筆記位置見 [tutor/README.md](https://github.com/RobertttBS/zephyr_tutor/blob/main/tutor/README.md)。

## 章節規劃與重跑量測

全部章節的規劃見 [OUTLINE.md](OUTLINE.md)。教材裡的 GDB 數值可以用 `verify/run.sh` 重跑核對，各 build 的建置方式見 [SPEC.md](SPEC.md) §2。
