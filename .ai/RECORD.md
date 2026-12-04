# RECORD.md

## Current state

Status: Ch3 code-story 第 1～5 回全部完成（build 0 fail、check 0 warn、截圖已檢查）。正在做 Ch3 的 code-walkthrough。
Last meaningful update: 2026-12-04
Current milestone: Ch3（開機流程）試做章
Current blocking issue: 無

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
- Fact: GDB 啟動方式已驗證：背景執行 `west build -d build -t debugserver`，再用 `arm-zephyr-eabi-gdb -batch -x <script> build/zephyr/zephyr.elf`，script 內 `target remote :1234`。結束用 `pkill -f 'qemu-system-arm.*zephyrproject/build/'`。
  Scope: 所有用 QEMU 的章節
  Evidence: 2026-12-04 實際執行，停在 `z_arm_reset`、`z_prep_c`、`arch_switch_to_main_thread`、`main`。
- Fact: `B1` 開機堆疊位址：`z_interrupt_stacks`=0x20000358（2048 B）、`z_idle_stacks`=0x20000b58（256 B）、`z_main_stack`=0x20000c58（1024 B）。復位時 MSP=0x20001058；進 `z_prep_c` 時 PSP=0x20000b58、CONTROL=2、BASEPRI=0x20；`arch_kernel_init` 後 MSP=0x20000b58；VTOR=0。
  Scope: Ch3
  Evidence: 2026-12-04 GDB 讀值。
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

### 2026-12-04: Ch3 回目表修正（第 1 案）

Status: Accepted
Context: 對照 `B1` 原始碼審查回目表草稿，發現 4 回的答案與原始碼不符，且沒有任何一回涵蓋 `arch_kernel_init()`（`zephyr/kernel/init.c:534`）。
Decision: `arch_kernel_init` 併入第 2 回（slug 改為 `prep-c-and-arch-init`），維持 5 回。各回答案的修正：
- 第 1 回：向量表初始 MSP 是 `z_main_stack` 頂端（`vector_table.S:40`）；`B1` 用 `BASEPRI` 鎖中斷，不是 `cpsid i`；切 PSP 是為了之後把 MSP 改指 `z_interrupt_stacks`（`reset.S:210-212`）。
- 第 3 回：8 個項目中 3 個來自 `DEVICE_DT_DEFINE`（`uart_stellaris.c`），不全是 `SYS_INIT`；排序在連結期（`SORT_BY_NAME`），執行期走訪 `levels[]`。
- 第 4 回：跳進 `z_thread_entry` 而不是直接進 `bg_thread_main`（`thread.c:647-656`）；只有 main 進 ready queue，idle 不進；開機期間已有 `_thread_dummy`。
- 第 5 回：`APPLICATION` 唯一項目是 `boot_banner.c`；`B1` 的靜態執行緒清單為空。
Reason: 每項說法都要來自原始碼（`SPEC.md` §4）。第 2 回原本篇幅短，併入後可以馬上收第 1 回的 MSP 伏筆。
Impact: 寫第 2 回時必須涵蓋 `z_cstart` 開頭到 `arch_kernel_init` 為止（含空的 `EARLY`）。
Verification: 已用 `build.js` 建置 `codestory/03-boot`，0 fail、0 warn。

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

- Date: 2026-12-04
  Outcome: Ch3 第 1 回（5 節，約 12 分鐘）、第 2 回（6 節，約 16 分鐘）。build.js 估計的閱讀時間第 1 回低於 SPEC 的 15～20 分鐘；內容已涵蓋該回問題，未灌水。
  Verification: （第 3 回 5 節約 14 分鐘、第 4 回 6 節約 18 分鐘、第 5 回 5 節約 12 分鐘同樣通過；PendSV 第一次觸發在 main 結束後，已用 GDB 驗證）build.js 0 fail、check.js 0 warn；headless Chrome 截圖檢查；GDB 讀值（VTOR、NVIC IPR/ISER、SHPR1-3、SHCSR、CCR、.data/.bss）。

- Date: 2026-12-04
  Outcome: code-story flow 圖的 node kind `hook` 會畫出「eBPF」徽章，不適用 Zephyr。Ch3 全部改用 `code`/`stack`/`mem`。之後各章不要用 `hook`。
  Verification: 截圖確認徽章消失。

## Constraints and conventions

- Constraint: 教材只放在本機，push 到任何遠端之前必須先問使用者。
  Reason: code-story 和 code-walkthrough 的 skill 規定。
- Constraint: 原始碼樹只讀不寫，產出的檔案都放在這個 repo。
  Reason: skill 規定。
- Constraint: `rm` 是 `trash` 的 alias。這台機器沒有 `timeout`，QEMU 要在背景執行，然後用 `pkill` 結束。
  Reason: 本機環境。

## Known risks

- Risk: `B1` 的 PRE_KERNEL_1 中，3 個 UART 裝置 init（`SUB_000xx`）排在 SoC 打開 UART 時脈的 `uart_stellaris_init`（`SUB_0`）之前。QEMU 不受影響；實體板是否出錯未確認。
  Trigger: 讀者在實體 lm3s6965 上照做。
  Mitigation: Ch3 第 3 回已標「未確認」並寫出確認方法。

- Risk: 原始碼更新之後，頁面會過期。
  Trigger: 執行 `west update` 或切換 commit。
  Mitigation: 依 `SPEC.md` §1 的步驟，跑 `check.js` 並修正頁面。

## Open TODOs

- TODO: 製作 Ch3 的 code-walkthrough（CW 候選：`z_cstart` 整條路徑、各 init level 的執行順序），intro 頁與 overview 頁。
  Priority: 1
  Next action: 載入 code-walkthrough skill，建立 `codeviz/03-boot/`。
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
Current priority: 製作 Ch3 code-walkthrough。回目表已確認（`codestory/03-boot/series.json`，第 1 案）。
Do not repeat: 不要重新討論 source root 的選擇，也不要重新核對 OUTLINE 的路徑（2026-12-04 已完成）。
Next action: 製作 Ch3 code-walkthrough（`codeviz/03-boot/`）。修正內容見 Architecture and decisions「Ch3 回目表修正（第 1 案）」。
