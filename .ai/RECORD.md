# RECORD.md

## Current state

Status: 已寫出 Ch3 回目表（`codestory/03-boot/series.json`），等待使用者確認。
Last meaningful update: 2026-12-04
Current milestone: Ch3（開機流程）試做章
Current blocking issue: 等待使用者確認 Ch3 回目表

## Active goals

1. Goal: 用 code-story 系列製作 `OUTLINE.md` 的 15 章 Zephyr 核心導讀，每章一個系列。選定的流程另外用 code-walkthrough 做成逐步頁面。
   Acceptance condition: 每一章都符合 `SPEC.md` §5 的完成條件。
   Evidence status: Reported

## Durable project facts

- Fact: source root `~/zephyrproject` 和 `~/Desktop/ZephyrStudy/zephyr` 都在同一個 commit `f6d6c71e94a`（Zephyr 4.5.99）。
  Scope: 所有章節
  Evidence: 2026-12-04 對兩邊各跑一次 `git rev-parse --short=11 HEAD`，結果相同。
- Fact: `B1`（`~/zephyrproject/build`，`qemu_cortex_m3`，hello_world）可以 build，也可以在 QEMU 上執行，並印出 `Hello World! qemu_cortex_m3/ti_lm3s6965`。
  Scope: Ch1–8, 11, 13
  Evidence: 2026-12-04 執行 `west build` 和 `-t run` 的結果。
- Fact: `B1` 的設定值：`CONFIG_SCHED_MULTIQ=y`（來自 board defconfig）、`TIMESLICING=y`、`TICKLESS_KERNEL=y`、`NUM_METAIRQ_PRIORITIES=0`、`HEAP_MEM_POOL_SIZE=0`。`USE_SWITCH` 沒有開啟。
  Scope: Ch4、Ch5、Ch9
  Evidence: `build/zephyr/.config`，以及 `zephyr/boards/qemu/cortex_m3/qemu_cortex_m3_defconfig:7`。
- Fact: 原稿有 4 處跟原始碼不符（Ch3 的 section 名稱、Ch4 的 thread 狀態與 `USE_SWITCH`、Ch5 的預設排程器、Ch9 的 heap 不是 buddy），還有 1 處說法太絕對（Ch1 的零動態配置）。
  Scope: OUTLINE
  Evidence: `OUTLINE.md` 中標 ⚠ 的項目，每一項都附了原始碼行號。
- Fact: 在 Zephyr 裡，lm3s6965 沒有宣告 MPU，mps2 有宣告（`zephyr/soc/arm/mps2/Kconfig:11`）。所以 userspace 的 build 用 `mps2/an385`。
  Scope: Ch10
  Evidence: 用 grep 查 `CPU_HAS_ARM_MPU`。

## Architecture and decisions

### 2026-12-04: Source root 使用 `~/zephyrproject`

Status: Accepted
Context: 有兩份同一個 commit 的原始碼。
Decision: 教材只引用 `~/zephyrproject`。`ZephyrStudy/zephyr` 是閱讀用的副本。
Reason: 一個 root 就能涵蓋 `zephyr/`、`modules/`、`build*/`，路徑也跟 compile_commands、clangd、GDB 一致。
Impact: 執行 `west update` 之後，必須對所有 topic 跑 `check.js`（`SPEC.md` §1）。
Verification: 使用者決定。

### 2026-12-04: 章節與 skill 的對應

Status: Accepted
Context: 原稿有 15 章，要用兩個 skill 製作。
Decision: 1 章對應 1 個 code-story 系列。code-walkthrough 只做 OUTLINE 中列為「CW 候選」的流程。
Reason: code-story 適合講解，code-walkthrough 適合呈現狀態怎麼變化。
Impact: 目錄結構寫在 `SPEC.md` §3。
Verification: 使用者確認了做法。

### 2026-12-04: 自動製作 code-walkthrough

Status: Accepted
Context: 使用者希望重要、需要學習的部分自動做 code-walkthrough，不必每次開口要求。
Decision:
- 一章的 code-story 完成之後，自動為每個「CW 候選」做 intro 頁和 overview 頁。
- 標「（detail 頁）」的 CW 候選自動做 detail 頁，目前標的有 Ch4、Ch5、Ch7、Ch8、Ch9、Ch11。
- 製作 overview 時，符合 `SPEC.md` §3 第 3 項條件的步驟，可以再自動做 1 個 detail 頁。
- 每章自動做的 detail 頁最多 2 個。
Reason: 自動做出重要的部分，同時限制成本。
Impact: 「開始製作」可以一路做下去。超過上限的 detail 頁列進 `Open TODOs`。
Verification: 使用者決定。

### 2026-12-04: Ch3 試做

Status: Accepted
Context: 全部約 75 回，成本高。
Decision: 先做完 Ch3，用它定下風格和 SPEC，再寫其他章。
Reason: Ch3 的路徑短，可以用 `B1` 在 QEMU 上跑，也可以用 GDB 檢查。
Impact: 其他章等 Ch3 完成之後才開始。
Verification: 未驗證

## Recent completed work

- Date: 2026-12-04
  Outcome: 執行 `git init`。寫好 `OUTLINE.md`、`SPEC.md`、`CLAUDE.md`。安裝 continuity ledger。
  Verification: OUTLINE 和 SPEC 引用的 74 個路徑，在 `~/zephyrproject` 底下全部存在（已用腳本逐一檢查）。

## Constraints and conventions

- Constraint: 教材只放在本機，push 到任何遠端之前必須先問使用者。
  Reason: code-story 和 code-walkthrough 的 skill 規定。
- Constraint: 原始碼樹只讀不寫，產出的檔案都放在這個 repo。
  Reason: skill 規定。
- Constraint: `rm` 是 `trash` 的 alias。這台機器沒有 `timeout`，QEMU 要在背景執行，然後用 `pkill` 結束。
  Reason: 本機環境。

## Known risks

- Risk: 原始碼更新之後，頁面會過期。
  Trigger: 執行 `west update` 或切換 commit。
  Mitigation: 依 `SPEC.md` §1 的步驟，跑 `check.js` 並修正頁面。

## Open TODOs

- TODO: 等待使用者確認 Ch3 回目表後，依序製作 Ch3 第 1～5 回。
  Priority: 1
  Next action: 使用者確認 `codestory/03-boot/series.json` 後，開始寫 `ch01-reset-to-psp.js` 並驗證 GDB 啟動方式。
- TODO: 驗證 GDB 的啟動方式（`-t debugserver` 加上 `target remote :1234`）。
  Priority: 2
  Next action: 用 `B1` 實際跑一次。
- TODO: 確認 `B5`（PM）和 `B6`（tracing、coredump）的 board 和 sample 組合。
  Priority: 3
  Next action: 寫到 Ch12 和 Ch15 時再查。
- TODO: 確認 Ch10 的 `k_object` 查找方式（gperf 或 rbtree）。
  Priority: 3
  Next action: 讀 `zephyr/kernel/userspace/userspace.c`。
- TODO: 確認 code-story 能不能引用 `build/` 底下產生的檔案（Ch2 需要）。
  Priority: 3
  Next action: 讀 `~/.claude/skills/code-story/references/api.md`。

## Resolved debug summaries

（無）

## Handoff summary

Read first: `AGENTS.md`、`SPEC.md`，然後是本檔的 Open TODOs。
Current priority: 等待使用者確認 Ch3 回目表（`codestory/03-boot/series.json`）。
Do not repeat: 不要重新討論 source root 的選擇，也不要重新核對 OUTLINE 的路徑（2026-12-04 已完成）。
Next action: 使用者確認 Ch3 回目表後，驗證 GDB 啟動方式並開始寫 Ch3 第 1 回 `ch01-reset-to-psp.js`。
