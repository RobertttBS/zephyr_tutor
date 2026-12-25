# T02：審查並整合 `fix/voice-handoff` 與 `tutor/` 全測（A2）

## 目標
獨立審查 `main..fix/voice-handoff`（commit `41f5bc1`）的 8 個修改檔案，確認修正 Antigravity 語音講完停住的邏輯正確、沒有副作用、沒有破壞既有契約，通過後合併進 `pm/zephyr_tutor` 並跑完 `tutor/` 全部自動化測試與 `tutor/check.js`。

## 審查範圍
- `.ai/RECORD.md`
- `.claude/skills/tutor-voice/SKILL.md`
- `tutor/claude.js`
- `tutor/lib/engine.js`
- `tutor/server.js`
- `tutor/test/multi.test.js`
- `tutor/test/remote.test.js`
- `tutor/web/voice.mjs`

## 驗證指令
```sh
git diff main..fix/voice-handoff
node --test tutor/test/*.test.js
node tutor/check.js
```

## 驗收條件
- 獨立審查者回報「通過／不通過」，逐檔檢查並列出「擋住」「要修」「建議」等級問題。
- 無「擋住」與「要修」問題後才合併進 `pm/zephyr_tutor`。
- 合併後在 `pm/zephyr_tutor` 執行 `node --test tutor/test/*.test.js` 與 `node tutor/check.js` 全部通過（0 fail）。
- 不實打 Gemini API，不讀取或 commit `tutor/.env`。
