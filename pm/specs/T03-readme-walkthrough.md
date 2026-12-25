# T03：`README.md` 新手啟動步驟走查（A3）

## 目標
依 `README.md` 的「語音上課：Claude Code 或 Antigravity（實驗版）」及相關連結實際逐項走一遍，確認步驟正確、沒有卡住或不準之處；「API key 版」只核對文件與無花費檢查，明確標示「未驗證（不實打 Gemini API）」。

## 檢查清單
1. Node 版本符合 `Node 22 以上`（實測 `node -v`）。
2. `README.md` 提到的檔案與連結存在（`tutor/README.md`、`OUTLINE.md`、`SPEC.md` §2、`apps/`）。
3. `node tutor/claude.js progress` 可正常執行並輸出格式正確（注意勿洩漏個人筆記內容到公開檔案或 commit）。
4. 使用臨時測試 port（例如 `PORT=4199`）啟動 `node tutor/server.js`（或透過 `node tutor/claude.js start 1-1` 的等價安全流程，測試結束必須關掉自己啟動的行程），確認 `?tutor=claude` 頁面可載入，面板標題為「語音上課」，沒有「開始」按鈕（那是 API key 版）。
5. 確認首頁 `/` 的文字與連結確實標示 API key 版，符合 `README.md` 描述。
6. 無法實打的項目（Gemini API key 版實打、真的語音通話）明確標示「未驗證」。

## 驗收條件
- 逐項附上指令與實際輸出。
- 若發現 `README.md` 或啟動流程有錯誤，在 worktree 修正並交由獨立審查者確認。
- 測試結束後關閉自己啟動的本機 server 行程，且不污染使用者現有 `tutor/notes/`。
