# PM 決策紀錄

- 2026-12-26：瀏覽器自動化檢查使用系統已安裝的 `/Applications/Google Chrome.app`（headless + CDP），搭配 Node 26 內建 `WebSocket`；理由：不需額外安裝 playwright/puppeteer 套件，避免下載大型瀏覽器二進位檔。改回方式：若需改用 Playwright，可從 npm 安裝。
- 2026-12-26：`.worktrees/` 加入 `.gitignore`，所有修改程式的 subagent 工作目錄放在 `.worktrees/<任務>`，避免污染主工作區與 git status。改回方式：從 `.gitignore` 移除 `.worktrees/`。
- 2026-12-26：T01–T04 平行執行（彼此檔案不重疊）；T02 先由獨立審查者只讀檢查 `fix/voice-handoff`，無「擋住」與「要修」問題後才合併進 `pm/zephyr_tutor` 並重跑全測。改回方式：依審查意見調整。
- 2026-12-26：依 `pm/BRIEF.md` 不讀取 `tutor/.env`、不實打 Gemini API，也不補 `build-pm`（`B5`）缺的 `apps/pm/latency.overlay`。改回方式：主管修改 `pm/BRIEF.md`。
