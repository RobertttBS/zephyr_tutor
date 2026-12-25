# PM 狀態：zephyr_tutor 穩定收尾

成果一句話：完成 `zephyr_tutor` 搬家後量測、`fix/voice-handoff` 語音修正審查整合、`README.md` 新手啟動走查、Ch8–Ch15 圖解頁淺色模式與互動檢查，全過後合併並 push 到 `main`。

依據：`pm/BRIEF.md`（確認日期：2026-12-26）
工作分支：`pm/zephyr_tutor`
最後更新：2026-12-26 03:24 (Asia/Taipei)

## 驗收條件表

| ID | 類型 | 條件 | 狀態 | 證據 |
|---|---|---|---|---|
| A1 | A | `verify/run.sh` 在 `~/orca/projects/zephyr_tutor` 重跑 59 組全部 ok | 進行中 | T01 執行中 |
| A2 | A | `tutor/` 全部自動化測試通過，且 `fix/voice-handoff` 經獨立審查無「擋住」與「要修」問題 | 進行中 | T02 審查中 |
| A3 | A | `README.md` 啟動步驟逐項照走完成，錯誤處已修正，無法實打的項目明確標示「未驗證」 | 待做 | 待派工 T03 |
| A4 | A | Ch8–Ch15 圖解頁（23 頁）在淺色模式、收合區塊與互動操作下完成自動化檢查，無破版或功能壞掉 | 待做 | 待派工 T04 |
| A5 | A | A1–A4 全過、無刪非 PM 檔案、無花錢、無新金鑰或帳號動作後，合併並 push 到 `main`，確認 GitHub Pages 建置成功 | 待做 | 等 A1–A4 通過 |
| H1 | H | 在 Antigravity 真的語音通話試一輪 `fix/voice-handoff`（從「開始學習」進入並試換章），確認講完不會停住且換章正常 | 留給主管 | 驗收後由主管親自試 |
| H2 | H | 在 iPad Safari 打開 https://robertttbs.github.io/zephyr_tutor/ 抽看 Ch8–Ch15 圖解頁（淺色與深色模式） | 留給主管 | 驗收後由主管親自試 |

## 小目標

1. M1：A1 量測核對（`verify/run.sh` 59 組）— 進行中
2. M2：A2 審查並整合 `fix/voice-handoff` 與 `tutor/` 全測 — 進行中
3. M3：A3 `README.md` 新手啟動走查 — 待做
4. M4：A4 Ch8–Ch15 圖解頁淺色模式、收合區塊與互動檢查 — 待做
5. M5：A5 最終獨立複審、合併 push `main`、確認 GitHub Pages 建置成功 — 待做

## 任務表

| 任務 | 對應條件 | 狀態 | 負責／審查者 | Worktree／分支 | 備註 |
|---|---|---|---|---|---|
| T01 | A1 | 進行中 | 待派 subagent（執行 `verify/run.sh`） | 主工作區（只讀） | 預期 59 組 ok |
| T02 | A2 | 進行中 | 待派 subagent（獨立審查 `fix/voice-handoff`） | 主工作區（只讀審查） | 通過後才合併進 `pm/zephyr_tutor` |
| T03 | A3 | 待做 | 待派 subagent | `.worktrees/T03`（若需改檔） | Node 版本、`?tutor=claude` 本機服務 |
| T04 | A4 | 待做 | 待派 subagent | `.worktrees/T04`（若需改檔） | 23 個 HTML，Google Chrome CDP |
| T05 | A5 | 待做 | 全新獨立審查者 | `pm/zephyr_tutor` -> `main` | A1–A4 全過後執行 |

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

同時執行 T01（`verify/run.sh`）、T02（獨立審查 `fix/voice-handoff`）、T03（`README.md` 新手啟動走查）、T04（Ch8–Ch15 圖解頁自動化檢查）。
