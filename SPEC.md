# zephyr_tutor — Spec

## 1. Source root（決策日期：2026-12-04）

- 所有教材都從 source root `~/zephyrproject`（west workspace）讀取原始碼。
- 這個 root 底下包含 3 種內容：`zephyr/`、`modules/`、`build*/`（build 產生的 header）。
- 固定在 commit `f6d6c71e94a`（Zephyr 4.5.99）。
- `~/Desktop/ZephyrStudy/zephyr` 也是同一個 commit，但教材不引用它，它只是一份閱讀用的副本。
- 例外：本 repo 的 `apps/` 是教材自製的範例，引用時路徑寫 `apps/lab/src/main.c`。只有現成 sample 看不到某個行為時，才在這裡加程式碼。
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
| `B1` | `build` | `qemu_cortex_m3` | `zephyr/samples/hello_world` | 無 | Ch2–4, 13（Ch1 只當對照） | 已驗證 |
| `B2` | `build-heap` | `qemu_cortex_m3` | `zephyr/samples/basic/sys_heap` | 無 | Ch9 | 已驗證 |
| `B3` | `build-user` | `mps2/an385` | `zephyr/samples/userspace/hello_world_user` | 無 | Ch10 | 已驗證 |
| `B4` | `build-smp` | `qemu_cortex_a53/qemu_cortex_a53/smp` | `zephyr/samples/synchronization` | 無 | Ch14 | 已驗證 |
| `B5` | `build-pm` | `qemu_cortex_m3` | `zephyr/samples/subsys/pm/latency` | 無 | Ch12（改用 `B15`） | 未確認（沒有 overlay 時不進任何 power state） |
| `B7` | `build-sync` | `qemu_cortex_m3` | `zephyr/samples/synchronization` | 無 | Ch1, Ch5 | 已驗證 |
| `B6` | `build-debug` | `qemu_cortex_m3` | 本 repo 的 `apps/debug` | 無 | Ch15 | 已驗證 |
| `B8` | `build-isr` | `qemu_cortex_m3` | `zephyr/tests/arch/common/gen_isr_table` | `-DCONFIG_NULL_POINTER_EXCEPTION_DETECTION_NONE=y`（tests.yaml 的 arm_mainline） | Ch6 第 1–5 回 | 已驗證 |
| `B9` | `build-work` | `qemu_cortex_m3` | `zephyr/samples/subsys/tracing/basic` | `-DCONFIG_TRACING=n -DCONFIG_SEMIHOST=n` | Ch6 第 6 回 | 已驗證 |
| `B10` | `build-lab` | `qemu_cortex_m3` | 本 repo 的 `apps/lab` | 無 | Ch7；Ch5 第 2、6 回和 Ch6 第 6 回的部分小節；「動手改」（Ch8 起改用各章自己的 app）；Ch8、Ch11 改用 `B11`、`B12` | 已驗證 |
| `B11` | `build-ipc` | `qemu_cortex_m3` | 本 repo 的 `apps/ipc` | 無 | Ch8 | 已驗證 |
| `B12` | `build-timeout` | `qemu_cortex_m3` | 本 repo 的 `apps/timeout` | 無 | Ch11 | 已驗證 |
| `B13` | `build-heap-app` | `qemu_cortex_m3` | 本 repo 的 `apps/heap` | 無 | Ch9 | 已驗證 |
| `B14` | `build-user-app` | `mps2/an385` | 本 repo 的 `apps/userspace` | 無 | Ch10 | 已驗證 |
| `B15` | `build-pm-app` | `qemu_cortex_m3` | 本 repo 的 `apps/pm` | 無 | Ch12 | 已驗證 |
| `B16` | `build-device-app` | `qemu_cortex_m3` | 本 repo 的 `apps/device` | 無 | Ch13 第 5 回和「動手改」 | 已驗證 |
| `B17` | `build-smp-app` | `qemu_cortex_a53/qemu_cortex_a53/smp` | 本 repo 的 `apps/smp` | 無 | Ch14 | 已驗證 |
| `B18` | `build-debug-trace` | `qemu_cortex_m3` | 本 repo 的 `apps/debug` | `-DEXTRA_CONF_FILE=trace.conf` | Ch15 第 1、2 回 | 已驗證 |

`ch11-tick` 另用對照組 `build-timeout-tick`：`apps/timeout` 加 `-DCONFIG_TICKLESS_KERNEL=n`。

Ch15 第 3 回另用對照組 `build-debug-sentinel`：`apps/debug` 加 `-DEXTRA_CONF_FILE=sentinel.conf`。

A53（`B4`、`B17`）的量測用 `verify/ch14-run.sh`，腳本是 `verify/ch14-*.gdb64`。不帶名稱的 `verify/run.sh` 最後會一起跑它。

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
  apps/lab/                # 自製範例 app（B10）
  verify/                  # 可重跑的 GDB 量測：*.gdb 和預期輸出 *.expected
  tools/                   # code-story、code-walkthrough 的產生器副本；頁面只用這一份建置
```

- `<NN>` 是 OUTLINE 的章號，固定兩位數，例如 `03-boot`。
- outline 的 1 章對應 1 個 code-story 系列。1 回回答 1 個小問題，每章 4～6 回，每回閱讀時間約 5～20 分鐘，以回答完 1 個小問題為準，不為湊時間加內容（2026-12-25 使用者決定）。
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
project({ root: os.homedir() + '/zephyrproject',
          config: os.homedir() + '/zephyrproject/<build 目錄>/zephyr/.config' })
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
- 新量到的值要寫進 `verify/<章>-<build>.gdb`，並用 `verify/run.sh` 重跑通過。較長的量測紀錄寫在該章的 `measurements.md`。
- 每一回在 `series.json` 要有 `predict: {q, a}`：1 題讀者能憑前文猜的問題，附白話答案。`check.js` 會檢查。
- 每一章在 `series.json` 要有 `lab: {title, html, answer}`：改 `apps/lab`（Ch8 起可改該章自己的 `apps/<名稱>`）一處就看得到結果的小實驗。寫進去之前必須實際 build 並執行。
- 十六進位值：主線只留會變化、而且正文要用到的值。其他位址放進驗收、`proof` 或進階 aside。
- 正文不寫製作過程，例如 OUTLINE 原本怎麼規劃。
- 不寫設計意圖的推測。原始碼註解或 commit message 有說明的才寫，並加上 `cite`。
- 新手可讀性（假設讀者只會基礎 C，無 RTOS 或 MCU 背景）：
  - 首次出現專有名詞、工具、記憶區或縮寫時，先用一句白話建立直覺，再給正式名稱。
  - 跨章引用必須保持章序時態一致，前面章節不得用「前幾章講過」指涉後面章節。
  - 遇到該回最大的理解門檻（例如硬體隱性機制、巨集展開、非直覺方向或競態時序），必須補一個心智模型、對照表或時間軸。
- 圖文與程式碼精確性：
  - 程式碼區塊必須精確設定起止範圍（如 `end`），不夾帶無關段落；正文提到的條件編譯反灰或欄位，必須確認在實際產出頁面中有渲染。
  - 圖表、指標、暫存器／記憶體狀態與正文逐項一致；縮寫符號不得與同章的真實符號撞名。
  - 附上的執行期指令（如 GDB 斷點）必須實跑確認不會因 `inline` 或 `noreturn` 失效。

## 5. 一章的完成條件

以下 6 項全部達成，該章才是「已完成」：

1. 已經寫好 `series.json` 的 outline 表，並且經過使用者確認。
2. `tools/build-all.sh` 沒有任何錯誤。
3. `check.js` 沒有標出任何過期的頁面。
4. 每一回都用 Google Chrome headless 截圖，並且看過以下 3 點：
   - 標籤沒有被截斷。
   - 指標指向正文說的位置。
   - 元素之間沒有重疊。
5. 正文提到的 GDB 檢查都已經實際跑過，`verify/run.sh` 全部是 ok。
6. `.ai/RECORD.md` 已經更新。

## 6. 章節審查（按需執行）

查核步驟、分級、評分標準和回報格式在 `.claude/skills/chapter-review/SKILL.md`。

- 平時製作章節不需要跑評分；製作過程只需遵守 §4 的內容規則。
- 當使用者要求審查章節，或集中驗收多個章節時，必須依以下 5 個維度輸出評估：
  1. **技術正確性**：對照原始碼、建置產物（`.config`、`.map`、ELF）與執行期輸出驗證。
  2. **新手可讀性**：以「只會基礎 C、無背景」視角檢查術語前置解釋、章序時態與認知負荷。
  3. **確認錯誤 / 不一致（P1）**：程式碼截斷錯誤、圖文不符、反灰狀態不符、失效連結、跑不通的指令。
  4. **精確度 / 易誤解（P2）**：縮寫撞名、行號微偏、省略導致讀者誤解機制之處。
  5. **最大新手卡關點**：指出該章最需要補心智模型、對照表或時間軸的 1–2 個核心難點。

## 7. Git

- generator、`series.json` 和產生的 HTML 都要 commit。
- repo 是公開的，push `main` 就會更新 GitHub Pages（`https://robertttbs.github.io/zephyr_tutor/`）。
- push `main` 之前，必須先問使用者，因為它會直接更新公開網站。
- 發現缺陷就直接修，不用先問（2026-12-25 使用者決定）。相關測試和 `check.js` 全部通過後，開 `fix/<主題>` branch，commit 並 push 這個 branch，最後只回報一次。合併到 `main` 前先問使用者。不得 force push。
- `tutor/notes/` 和 `tutor/.env` 不得進 git。
