# zephyr_tutor

這個 repo 用 code-story 和 code-walkthrough 兩個 skill，製作 Zephyr RTOS 核心導讀教材。
- 章節內容寫在 `OUTLINE.md`。
- 規則寫在 `SPEC.md`。
- 目前進度與決策寫在 `.ai/RECORD.md`。
- 正在追查的問題寫在 `.ai/DEBUG.md`。

@AGENTS.md

## 每次開始與結束
- 開始工作前：讀 `.ai/RECORD.md` 的 `Current state` 和 `Handoff summary`。
- 結束一個回合前：更新 `.ai/RECORD.md` 的 `Current state`、`Open TODOs`、`Handoff summary`，以及這次新增的決策。

## 使用者說「開始製作」或「繼續」時
1. 讀 `.ai/RECORD.md` 的 `Handoff summary` 和 `Open TODOs`，找出優先順序最高的待辦。
2. 該待辦屬於 code-story 時：用 Skill 工具載入 `code-story`，依照 `SPEC.md` §3 和 `OUTLINE.md` 的對應章節執行。屬於 code-walkthrough 時：載入 `code-walkthrough`。
3. 一章還沒有 `series.json` 時：先寫回目表，給使用者確認，然後停下來等回覆。
4. 回目表已經確認後：一次寫一回。每寫完一回，依序做 3 件事：
   - 執行 `build.js` 和 `check.js`，兩者都必須沒有錯誤。
   - 更新 `.ai/RECORD.md`。
   - 在本機 `git commit`。
5. 一章的 code-story 符合 `SPEC.md` §5 的完成條件時：載入 `code-walkthrough`，依照 `SPEC.md` §3 的規則，做該章「CW 候選」的 intro 頁、overview 頁和 detail 頁。每做完一頁，執行 `build.js`，更新 `.ai/RECORD.md`，然後在本機 commit。
6. 一章的 code-walkthrough 也都做完時：在 `.ai/RECORD.md` 把這一章標成已完成，並把下一章加進 `Open TODOs`。

## 原始碼
- source root 是 `~/zephyrproject`，commit 固定為 `f6d6c71e94a`（`SPEC.md` §1）。
- 教材只引用 source root 裡的檔案，路徑寫成相對路徑，例如 `zephyr/kernel/sched.c`。
- `~/Desktop/ZephyrStudy/zephyr` 是閱讀用的副本，教材不引用它。
- 原始碼樹只讀不寫。generator 和 HTML 都放在這個 repo 裡。
- 每一章只能用 `OUTLINE.md` 指定的 build ID，對應的 `.config` 在 `SPEC.md` §2。
- 需要新的 build 時，先把它加進 `SPEC.md` §2 的表格，再執行 build。

## 指令
- 建置一章：`node ~/.claude/skills/code-story/scripts/build.js codestory/<NN>-<slug>`
- 建置 walkthrough：`node ~/.claude/skills/code-walkthrough/scripts/build.js codeviz/<NN>-<slug>`
- 執行 QEMU：在 `~/zephyrproject` 執行 `west build -d <目錄> -t run`。`west` 已經在 PATH 上，不需要先 activate venv。
- 這台機器沒有 `timeout`。QEMU 要在背景執行，然後用 `pkill -f 'qemu-system-arm.*<目錄>'` 結束。
- `rm` 是 `trash` 的 alias，不能使用 `rm -rf`。

## 不確定時
- 一般資料說的跟原始碼不同時：以原始碼為準，在文中寫出差異，並在 `OUTLINE.md` 標上 ⚠。
- 某個說法無法用原始碼或 GDB 證實時：改用「未確認」，並寫出確認方法。
- 寫正文之前：先把一章的回目表（`series.json`）給使用者確認。
