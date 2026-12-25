# zephyr_tutor（穩定收尾）
確認日期：2026-12-26　主管已確認：是

## 目標
讓 `zephyr_tutor` 完成穩定收尾，讓主管本人與公開 GitHub Pages 讀者可以放心閱讀與使用：repo 搬家後的量測、`fix/voice-handoff` 語音修正分支、`README.md` 新手啟動步驟、Ch8–Ch15 圖解頁的淺色模式與互動全部經過驗證與修正，並且主管不用同步盯場。

## 市面上已經有的
| 名稱 | 怎麼做到的 | 優點 | 缺點 | 價格 | 網址（查的日期） |
|---|---|---|---|---|---|
| 現有 `zephyr_tutor` repo（`verify/`、`tutor/`、`codeviz/`、`codestory/`） | 已含 Ch1–Ch15 共 88 回教材、88 回題庫、`verify/run.sh` 量測腳本與 GitHub Pages | 已通過 163 項測試，只需補驗證與收尾 | 搬家後尚未重跑 `verify/run.sh`，且有 `fix/voice-handoff` 與部分視覺互動未驗證 | 免費（自有專案） | https://github.com/RobertttBS/zephyr_tutor （2026-12-26） |

## 用現成的還是自己做
| 功能 | 決定 | 理由 |
|---|---|---|
| 量測核對（`verify/run.sh`） | 直接用現成的 | 專案內已有 59 組可重跑腳本，只需在新路徑重跑核對 |
| 語音修正與測試（`tutor/`） | 在現成的上面改 | `fix/voice-handoff` 已寫好修正，只需審查、補測與整合 |
| 新手啟動與圖解頁檢查 | 在現成的上面改 | 沿用既有 `README.md` 與 `codeviz/`，不引入新工具鏈 |

## 範圍
第一版要有：
1. 在 `~/orca/projects/zephyr_tutor` 重跑 `verify/run.sh`，核對 59 組量測仍與教材一致。
2. 審查並整合 `fix/voice-handoff` 分支（修正 Antigravity 語音講完停住）。
3. 照 `README.md` 的啟動步驟實際走一遍（不含花錢實打 Gemini API），修掉卡住或不準之處。
4. 補齊 Ch8–Ch15 圖解頁的淺色模式、收合區塊與互動檢查，修掉阻擋使用的問題。

第一版不做：
1. 不新增功能。
2. 不補 `build-pm`（`B5`）缺的 `apps/pm/latency.overlay`。
3. 不花錢實打 Gemini API。

## 驗收條件
A（PM 能自己證明，附驗證方法）：
- A1：`verify/run.sh` 在 `~/orca/projects/zephyr_tutor` 重跑 59 組全部 ok（附指令與實際輸出）。
- A2：`tutor/` 全部自動化測試通過（先前為 163 項），且 `fix/voice-handoff` 經獨立審查者檢查無「擋住」與「要修」問題。
- A3：`README.md` 啟動步驟逐項照走完成（Node 版本、`?tutor=claude` 本機服務與頁面檢查），錯誤處已修正，無法實打的項目明確標示「未驗證」。
- A4：Ch8–Ch15 圖解頁在淺色模式、收合區塊與互動操作下完成自動化檢查，無破版或功能壞掉（附檢查腳本與實際輸出／截圖）。
- A5：A1–A4 全過，且無刪非 PM 檔案、無花錢、無新金鑰或帳號動作後，合併並 push 到 `main`，確認 GitHub Pages 建置成功。

H（主管親自確認，附怎麼試）：
- H1：在 Antigravity 真的語音通話試一輪 `fix/voice-handoff`（從「開始學習」進入並試換章），確認講完不會停住且換章正常。
- H2：在 iPad Safari 打開 https://robertttbs.github.io/zephyr_tutor/ 抽看 Ch8–Ch15 圖解頁（淺色與深色模式）。

## 限制和不能碰的
- Zephyr 原始碼固定在 `~/zephyrproject/zephyr`（commit `f6d6c71e94a`），不要改動外部原始碼版本。
- 專案規則（`AGENTS.md`、`CLAUDE.md`、既有 `.claude/skills/`）優先於 `pm.md`。
- 本 repo 為 public，禁止 commit 任何 `.env`、金鑰或個人筆記。
- 不刪除不是 PM 建立的檔案。

## 授權
主管同意的：
- 在這個專案裡開 branch 和 worktree、commit、push 到 `pm/` 開頭的 branch、從官方來源安裝常用套件、在本機啟動測試用的服務。
- 測試與 `verify/run.sh` 全過、不動正式資料、不刪非 PM 建立的檔案、不花錢、不使用新的金鑰或帳號時，可以合併並 push 到 `main`。

主管沒同意、要先問的：
- 花錢、註冊帳號、同意條款、申請或使用新金鑰（含實打 Gemini API）。
- 刪除或覆蓋非 PM 建立的檔案。
- 改變本 BRIEF 的目標或放棄任何一條驗收條件。

## 主管說過的重點（照原話）
- 「我後續希望讓agent主導開發，不要停下腳步。而我去專注在我自己的時間運用。」
- 「尤其我想引入 /pm-init skill，看看能不能做到最大程度的委派agent做事」
- 範圍選擇：收尾與穩定化 4 項全做，不做新功能、不補 `apps/pm/latency.overlay`。
- 授權選擇：照推薦（測試全過可自動合併並 push 到 `main`）。
- 報告時間：維持預設 `12:30` 與 `21:00`。

## 沒問到，先用的預設
| 事情 | 預設 | 改起來難不難 |
|---|---|---|
| Gemini API key 版 `README.md` 步驟 | 只核對文件與無花費流程，不實打 Gemini API | 簡單 |
| 圖解頁互動檢查範圍 | Ch8–Ch15 全部圖解頁的淺色模式、收合區塊、步驟切換 | 簡單 |

## 報告時間
每天 `12:30` 與 `21:00`（`Asia/Taipei`）。
