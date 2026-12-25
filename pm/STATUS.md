# PM 狀態：zephyr_tutor 穩定收尾

成果一句話：完成 `zephyr_tutor` 搬家後量測、`fix/voice-handoff` 語音修正審查整合、`README.md` 新手啟動走查、Ch8–Ch15 圖解頁淺色模式與互動檢查，全過後合併並 push 到 `main`。

依據：`pm/BRIEF.md`（確認日期：2026-12-26）
工作分支：`pm/zephyr_tutor`
最後更新：2026-12-26 03:28 (Asia/Taipei)

## 驗收條件表

| ID | 類型 | 條件 | 狀態 | 證據 |
|---|---|---|---|---|
| A1 | A | `verify/run.sh` 在 `~/orca/projects/zephyr_tutor` 重跑全部 ok（實為 63 組） | 通過 | `verify/run.sh` exit code 0，63 ok / 0 FAIL（含修正後的 `ch14-selfprio`；原 `pm/BRIEF.md` 寫 59 為舊數字） |
| A2 | A | `tutor/` 全部自動化測試通過，且 `fix/voice-handoff` 經獨立審查無「擋住」與「要修」問題 | 通過 | `Voice Handoff Reviewer` 審查通過（0 擋住 / 0 要修）；已合併至 `pm/zephyr_tutor`；`node --test tutor/test/*.test.js` 170 pass / 0 fail；`node tutor/check.js` 全部通過 |
| A3 | A | `README.md` 啟動步驟逐項照走完成，錯誤處已修正，無法實打的項目明確標示「未驗證」 | 通過 | `node -v`=`v26.0.0`；連結與 `SPEC.md` §2 存在；`node tutor/claude.js progress` exit 0；臨時 `TUTOR_PORT=4199` 實測 `/`（88 條 `?tutor` 連結、標示 API key 版）與 `?tutor=claude`（面板標題「語音上課」、`startHidden:true`、無可見「開始」按鈕）皆 200；Gemini API key 版與真的語音通話標「未驗證」 |
| A4 | A | Ch8–Ch15 圖解頁（23 頁）在淺色模式、收合區塊與互動操作下完成自動化檢查，無破版或功能壞掉 | 通過 | Google Chrome headless CDP 檢查 23/23 頁：0 console/page/network 錯誤、淺色模式背景輝度 0.93 / 文字 0.017、1100px 與 500px 皆 0 溢版、36 個可見 `<details>` + 49 個 `details.qa` + 23 個 `details.more` 皆可開關、303 步全數走完（腳本與截圖存於 artifact scratch 目錄） |
| A5 | A | A1–A4 全過、無刪非 PM 檔案、無花錢、無新金鑰或帳號動作後，合併並 push 到 `main`，確認 GitHub Pages 建置成功 | 通過 | `Final Acceptance Auditor` 審查通過（0 擋住 / 0 要修 / 0 建議）；已合併並 push `main`（`134e336`）；`main` 重跑 `node --test tutor/test/*.test.js` 170 pass / 0 fail、`node tutor/check.js` 全部通過；GitHub Pages `status: built`、`LIVE_HTTP: 200` |
| H1 | H | 在 Antigravity 真的語音通話試一輪 `fix/voice-handoff`（從「開始學習」進入並試換章），確認講完不會停住且換章正常 | 留給主管 | 驗收後由主管親自試 |
| H2 | H | 在 iPad Safari 打開 https://robertttbs.github.io/zephyr_tutor/ 抽看 Ch8–Ch15 圖解頁（淺色與深色模式） | 留給主管 | 驗收後由主管親自試 |

## 小目標

1. M1：A1 量測核對（`verify/run.sh` 63 組）— 完成
2. M2：A2 審查並整合 `fix/voice-handoff` 與 `tutor/` 全測 — 完成
3. M3：A3 `README.md` 新手啟動走查 — 完成
4. M4：A4 Ch8–Ch15 圖解頁淺色模式、收合區塊與互動檢查 — 完成
5. M5：A5 最終獨立複審、合併 push `main`、確認 GitHub Pages 建置成功 — 完成

## 任務表

| 任務 | 對應條件 | 狀態 | 負責／審查者 | Worktree／分支 | 備註 |
|---|---|---|---|---|---|
| T01 | A1 | 通過 | 主代理修正；`T01 Verify Fix Reviewer` 獨立審查 | 已合併至 `pm/zephyr_tutor`（worktree 已刪） | 63/63 ok，0 FAIL |
| T02 | A2 | 通過 | `Voice Handoff Reviewer` | 已合併至 `pm/zephyr_tutor` | 170/170 tests + `check.js` 全過 |
| T03 | A3 | 通過 | `README Walkthrough Tester` | 主工作區（只讀，已清測試程序） | 無文件錯誤；API key 實打／語音標未驗證 |
| T04 | A4 | 通過 | `Codeviz Browser QA` | 主工作區（只讀） | 23/23 頁、303 步全過 |
| T05 | A5 | 通過 | `Final Acceptance Auditor` | 已合併至 `main`（`134e336`） | Pages `built`，HTTP 200 |

## 環境檢查（2026-12-26 03:23）

- Node：`v26.0.0`（符合 Node 22+ 需求）
- `gh`：`2.97.0`；GitHub Pages 目前狀態 `built`（`https://robertttbs.github.io/zephyr_tutor/`，`main` `/`）
- QEMU：`/opt/homebrew/bin/qemu-system-arm`
- GDB：`~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin/arm-zephyr-eabi-gdb`
- Zephyr source root：`~/zephyrproject/zephyr` 在 commit `f6d6c71e94a`
- 瀏覽器：`/Applications/Google Chrome.app` 可用（無獨立 playwright/chromium，改用 headless Chrome + CDP / Node 內建 WebSocket）
- 遠端分支：`fix/voice-handoff`（commit `41f5bc1`，8 檔 +99/-35）
- 注意：`tutor/.env` 存在於本機（已被 `.gitignore` 忽略），禁止讀取、輸出或 commit。

## 下一步

已完成（符合結束條件 A）：A1–A5 全部通過，留待主管親自確認 H1（Antigravity 真實語音通話）與 H2（iPad Safari 抽看 GitHub Pages）。
