# zephyr_tutor — Spec

## 1. Source root（決策日期：2026-12-04）

- 所有教材都從 source root `~/zephyrproject`（west workspace）讀取原始碼。
- 這個 root 底下包含 3 種內容：`zephyr/`、`modules/`、`build*/`（build 產生的 header）。
- 固定在 commit `f6d6c71e94a`（Zephyr 4.5.99）。
- `~/Desktop/ZephyrStudy/zephyr` 也是同一個 commit，但教材不引用它，它只是一份閱讀用的副本。
- 選這個 root 的理由：
  - 一個 root 就能涵蓋原始碼、module 和 build 產生的檔案。
  - 路徑跟 `compile_commands.json`、clangd、GDB 一致。
- 打算執行 `west update` 或切換 commit 時，必須依序做 3 件事：
  1. 在 `.ai/RECORD.md` 記錄新的 commit。
  2. 對所有 topic 執行 `check.js`。
  3. 修正標成過期的頁面。

## 2. Build 設定

- 每個 build 都放在 `~/zephyrproject` 底下自己的目錄。
- 執行指令前不需要 `source activate`，因為 `west` 已經在 PATH 上。

| ID | 目錄 | board | sample | 額外設定 | 用於 | 狀態 |
|---|---|---|---|---|---|---|
| `B1` | `build` | `qemu_cortex_m3` | `zephyr/samples/hello_world` | 無 | Ch2–4, 6–8, 11, 13（Ch1 只當對照） | 已驗證 |
| `B2` | `build-heap` | `qemu_cortex_m3` | `zephyr/samples/basic/sys_heap` | 無 | Ch9 | 未開始 |
| `B3` | `build-user` | `mps2/an385` | `zephyr/samples/userspace/hello_world_user` | 無 | Ch10 | 未開始 |
| `B4` | `build-smp` | `qemu_cortex_a53/qemu_cortex_a53/smp` | `zephyr/samples/synchronization` | 無 | Ch14 | 未開始 |
| `B5` | `build-pm` | 未確認 | 未確認（候選：`zephyr/samples/subsys/pm/latency`） | 未確認 | Ch12 | 未確認 |
| `B7` | `build-sync` | `qemu_cortex_m3` | `zephyr/samples/synchronization` | 無 | Ch1, Ch5 | 已驗證 |
| `B6` | `build-debug` | `qemu_cortex_m3` | 未確認（候選：`zephyr/samples/subsys/tracing`） | coredump 和 thread analyzer 的設定 | Ch15 | 未確認 |

Build 指令範本（在 `~/zephyrproject` 執行）：

```bash
west build -p always -b <board> <sample> -d <目錄> -- -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
```

```bash
west build -d <目錄> -t run
```

一個 build 必須同時符合以下兩個條件，才能標成「已驗證」：
- build 成功。
- 在 QEMU 上執行時，印出 sample 預期的輸出。

## 3. 產出與目錄

```text
zephyr_tutor/
  OUTLINE.md  SPEC.md  CLAUDE.md  AGENTS.md  .ai/{RECORD,DEBUG}.md
  codestory/<NN>-<slug>/   # code-story：series.json、chNN-*.js、*.html
  codeviz/<NN>-<slug>/     # code-walkthrough：layout.js、build.json、*.js、*.html
```

- `<NN>` 是 OUTLINE 的章號，固定兩位數，例如 `03-boot`。
- outline 的 1 章對應 1 個 code-story 系列。1 回回答 1 個小問題，每章 4～6 回，每回閱讀時間 15～20 分鐘。
- code-walkthrough 的製作規則（決策日期：2026-12-04）：
  1. 一章的 code-story 完成之後，接著為該章每一個「CW 候選」做 intro 頁和 overview 頁，不需要等使用者要求。
  2. 標了「（detail 頁）」的 CW 候選，overview 完成之後，接著做它的 detail 頁，不需要等使用者要求。
  3. 製作 overview 時，如果某一步同時符合以下兩個條件，可以再自動做 1 個 detail 頁：
     - 這一步會改變某個資料結構、暫存器或 stack 的內容，而且要跨好幾步才看得出變化。
     - 只靠文字和靜態圖，讀者無法預測這一步之後的狀態。
  4. 每章自動做的 detail 頁，包括第 2 項和第 3 項，加起來最多 2 個。超過的列進 `.ai/RECORD.md` 的 `Open TODOs`，等使用者要求才做。
  5. 依第 3 項追加 detail 頁時，必須在 `.ai/RECORD.md` 記錄原因，說明這一步符合哪一個條件。
- generator 的 project 設定：

```js
project({ root: '/Users/robert/zephyrproject',
          config: '/Users/robert/zephyrproject/<build 目錄>/zephyr/.config' })
```

- 每章只能使用 OUTLINE 指定給它的那個 build 的 `.config`。`variant` 欄位必須寫出 build ID 和 commit。

## 4. 內容規則

- 語言使用繁體中文，依照全域 STE-ZHT 規則。code、路徑和符號維持原文。
- 每一個關於程式行為的說法，都必須來自本 session 讀過的原始碼。
- 如果某個說法依據的程式碼沒有出現在 code block 裡，必須加上 `cite`。
- 如果某個說法可以在 QEMU 上用 GDB 檢查，正文或 `aside` 必須附上實際跑過的指令和輸出摘要。GDB 的位置和啟動方式：
  - GDB：`~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin/arm-zephyr-eabi-gdb`
  - 啟動：`west build -d <目錄> -t debugserver`，再用 `target remote :1234` 連線（2026-12-04 已驗證）。
- 一般說法跟原始碼不同時，以原始碼為準，並在文中說明差異。OUTLINE 裡標 ⚠ 的項目就是這種情況。
- 不寫設計意圖的推測。原始碼註解或 commit message 有說明的才寫，並加上 `cite`。

## 5. 一章的完成條件

以下 6 項全部達成，該章才是「已完成」：

1. 已經寫好 `series.json` 的 outline 表，並且經過使用者確認。
2. `node ~/.claude/skills/code-story/scripts/build.js codestory/<NN>-<slug>` 沒有任何錯誤。
3. `check.js` 沒有標出任何過期的頁面。
4. 每一回都用 Google Chrome headless 截圖，並且看過以下 3 點：
   - 標籤沒有被截斷。
   - 指標指向正文說的位置。
   - 元素之間沒有重疊。
5. 正文提到的 GDB 檢查都已經實際跑過。
6. `.ai/RECORD.md` 已經更新。

## 6. Git

- generator、`series.json` 和產生的 HTML 都要 commit。
- skill 規定頁面只能放在本機，所以只用本機 repo。
- push 到任何遠端之前，必須先問使用者。
