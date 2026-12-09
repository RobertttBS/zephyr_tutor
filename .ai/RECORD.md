# RECORD.md

## Current state

Status: Ch1–Ch6 已完成，並完成全教材圖例幾何、讀圖提示、對照表與說明流暢度優化（2026-12-09）；下一章 Ch7（核心同步與鎖機制）尚未寫回目表。
Last meaningful update: 2026-12-09（完成 Ch1–Ch6 全部 34 篇 `codestory`、6 頁目錄與 14 頁 `codeviz` 圖例與說明優化：23 張 `flow` 圖改為 0-based `col`/`row` 消除空白列欄與節點截斷；補齊全部圖例 `caption` 讀圖提示與 `data-ref` 互動連動；調整 Ch1–Ch6 `codeviz` `layout.js` 與步驟標記，消除欄位重疊、連線膠囊重疊與 120 行過寬程式碼視窗；新增 7 組新手對照表／心智模型並補齊首見術語白話、清除開放列舉詞；6 章 `codestory` `check.js` 0 fail 0 warn，6 章 `codeviz` `build: ok`，全部關鍵步驟經 headless Chrome 截圖目視驗證）
Current milestone: Ch7（核心同步與鎖機制）
Last meaningful update (審查修正): 2026-12-08（依 ch01-06 審查報告修 P1 程式碼區塊截斷／孤立 #if、Ch2 UART 字串、Ch4 MPU_GUARD 誤匹配、Ch5 codeviz 連線與 cite、Ch6 work.c 括號；6 章 codestory check.js 0 fail 0 warn，codeviz 14 頁 ok）
Last meaningful update (Ch6): 2026-12-05（依 Ch6 第二次審查修正 2 項 P1、5 項 P2；先前已修第一次審查 7 項 P1、5 項 P2 與 2 個新手卡關點；codestory 06 check.js 6 頁 0 fail 0 warn，codeviz 06 build ok，overview 改為 13 步）
Last meaningful update (Ch2): 2026-12-04（Ch2 完成：code-story 6 回 check.js 0 fail 0 warn；code-walkthrough intro 8 步 + overview 14 步 build ok）
Last meaningful update (Ch2 審查): 2026-12-05（依 Ch2 審查修正 9 項 P1 程式碼區塊截斷、6 項 P2，補 2 張新手表：第 5 回「Kconfig 求值順序」、第 6 回「兩條 DT 展開路線」；UART0 巨集改寫為 135 個 #define（157 行含引用）；codeviz layout 修 board→dtsi 連線與兩條穿框虛線；codestory 02 check.js 6 頁 0 fail 0 warn，codeviz 02 build ok，瀏覽器逐一確認修正的程式碼區塊與 overview 圖）
Current blocking issue: 無
Last meaningful update (Ch1): 2026-12-04（Ch1 完成：code-story 5 回 check.js 0 fail 0 warn；code-walkthrough intro/overview build ok）
Last meaningful update (Ch5): 2026-12-05（Ch5 完成：code-story 6 回 check.js 0 fail 0 warn，每回截圖抽查；code-walkthrough intro 11 步 + overview 11 步 + ctz.html 17 步 run，build ok）
Last meaningful update (Ch4): 2026-12-04（Ch4 完成：code-story 6 回 check.js 0 fail 0 warn；code-walkthrough 3 頁 build ok）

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
- Fact: GDB 啟動方式已驗證：背景執行 `west build -d build -t debugserver`，再用 `~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin/arm-zephyr-eabi-gdb -batch -x <script> build/zephyr/zephyr.elf`，script 內 `target remote :1234`。結束用 `pkill -f 'qemu-system-arm.*zephyrproject/build/'`。
  Scope: 所有用 QEMU 的章節
  Evidence: 2026-12-04 實際執行，停在 `z_arm_reset`、`z_prep_c`、`arch_switch_to_main_thread`、`main`。
- Fact: `B1` 開機堆疊位址：`z_interrupt_stacks`=0x20000358（2048 B）、`z_idle_stacks`=0x20000b58（256 B）、`z_main_stack`=0x20000c58（1024 B）。復位時 MSP=0x20001058；進 `z_prep_c` 時 PSP=0x20000b58、CONTROL=2、BASEPRI=0x20；`arch_kernel_init` 後 MSP=0x20000b58；VTOR=0。
  Scope: Ch3
  Evidence: 2026-12-04 GDB 讀值。
- Fact: 在 Zephyr 裡，lm3s6965 沒有宣告 MPU，mps2 有宣告（`zephyr/soc/arm/mps2/Kconfig:11`）。所以 userspace 的 build 用 `mps2/an385`。
  Scope: Ch10
  Evidence: 用 grep 查 `CPU_HAS_ARM_MPU`。
- Fact: 遠端 repo 是 public 的 `https://github.com/RobertttBS/zephyr_tutor`，`origin/main` 追蹤 `main`。commit 用 gmail 作者 email，使用者已確認可以公開（其他 public repo 也用同一個 email）。
  Scope: 所有 commit 與 push
  Evidence: 2026-12-04 執行 `gh repo create --public --push` 成功。
- Fact: GitHub Pages 已開啟，來源是 `main` 根目錄（legacy Jekyll build）。網址 `https://robertttbs.github.io/zephyr_tutor/`，例如 `codestory/03-boot/index.html`。用途：在 iPad 用 Safari 閱讀。每次 push `main` 都會重新發佈。頁內 `vscode://` 連結在 iPad 上無作用。`README.md` 列出各章連結，Jekyll 把它轉成網站首頁；repo About 欄的 homepage 也設成這個網址。
  Scope: 所有章節的閱讀方式
  Evidence: 2026-12-04 使用者同意後執行 `gh api -X POST .../pages`；build 狀態 `built`；3 頁 HTTP 200；`index.html` 線上與本機 shasum 相同。

- Fact: `B7`（`~/zephyrproject/build-sync`，`qemu_cortex_m3`，`samples/synchronization`）可以 build，QEMU 上 thread_a、thread_b 輪流印出 `Hello World from cpu 0 on qemu_cortex_m3!`。
  Scope: Ch1
  Evidence: 2026-12-04 執行 `west build -p always … -d build-sync` 和 `-t run`。
- Fact: `B7` 實測值：`thread_a_sem`=0x20000040、`thread_b_sem`=0x20000050（`k_sem_area` 0x20 B，LMA 0x2e44）；`_k_thread_obj_thread_b`=0x20000060、`thread_a_data`=0x20000100、`z_idle_threads`=0x200001b0、`z_main_thread`=0x20000250、`_kernel`=0x200003dc；堆疊 thread_b 0x20000518、thread_a 0x20000918、interrupt 0x20000d18（2048）、idle 0x20001518（256）、main 0x20001618（1024）；`_end`=0x20001a18（RAM 6680 B）。`sizeof(struct k_thread)`=160（`THREAD_NAME=y`）、`struct k_sem`=16、`_static_thread_data`=48（@0x27a0）。thread_b 狀態 0x0→0x4（`z_setup_new_thread`）→0x80（`k_wakeup`）；thread_a 建立後 0x4、`k_thread_start` 後 0x80。`z_malloc_heap.heap`=0x20001a18、`z_malloc_heap_end`=0x20010000，`malloc` 被 GC；`k_malloc`、`k_heap_alloc`、`k_thread_stack_alloc` 不在 nm；`-DK_HEAP_MEM_POOL_SIZE=0`。thread_a 第一次 `k_sem_take`：count 1→0、回傳 0。
  Scope: Ch1
  Evidence: 2026-12-04 GDB（腳本在 scratchpad 的 g1/g2/g3.gdb，暫存）、`nm -S -n`、`objdump -h`、`.map`。

- Fact: `B8`（`build-isr`）實測值：`_vector_table`=0x0（VTOR=0），`_irq_vector_table`=0x40（0xac B，43 格），第 0–40 格是 `_isr_wrapper`|1=0x10dd，第 41 格 0x1ed（isr2）、第 42 格 0x219（isr1）。`_sw_isr_table`=0x2000003c（RAM，0x158=344 B，LMA 0x56c4；`DYNAMIC_INTERRUPTS` select `SRAM_SW_ISR_TABLE`），復位時全 0，main 時第 39 格 {0xca55e77e, 0x125 isr4}、第 40 格 {0xb01dface, 0x101 isr3}、其他 {0, 0x34e1 z_irq_spurious}；`sizeof(struct _isr_table_entry)`=8。pre0 `.intList`（VMA 0xffff8000，0x48 B）：表頭 {43, 0}，紀錄 {39,0,0x125,0xca55e77e}、{40,0,0x101,0xb01dface}、{41,1,0x1ed,0}、{42,1,0x219,0}；final ELF 沒有 `.intList`；pre0 與 final 的表格與 ISR 位址相同。觸發順序與 IPSR：isr1 0x3a(58)、isr2 0x39(57)、isr3 0x38(56,r0=0xb01dface)、isr4 0x37(55,r0=0xca55e77e)，再來 dynamic 的 0x36、0x35。isr1 時 LR=0xfffffffd、bt 無 `_isr_wrapper`；isr4 bt 有 `_isr_wrapper`（返回位址 0x10f3）。isr2 回傳 1 → `z_arm_exc_exit` 時 cache=current=0x20000250，不設 PendSV。NVIC：main 時 ISER1=0、IPR[39..42]=0x20；isr1 時 ISER1=0x400；isr4 時 ISER1=0x780、IPR[39,40]=0x40、IPR[41,42]=0x20。`_isr_wrapper` 編成 10 條指令（0x10dc–0x10f6），其中 3 次 load：literal pool 取表頭、`_sw_isr_table` 的 arg 和 isr。
  Scope: Ch6 第 1–5 回
  Evidence: 2026-12-05 GDB（scratchpad c6a/c6b/c6c.gdb，暫存）、nm、objdump -s -j .intList。
- Fact: `B9`（`build-work`）實測值：呼叫 `k_work_submit` 的是 thread_a（0x200000d0，prio 7，在 `run_tracing_workload`）。`demo_work`=0x20000008，送出前 {next 0, handler 0xed, queue 0, flags 0}；`k_sys_work_q`=0x20000498（thread 嵌在開頭，thread_id=0x20000498），prio -1，送出前 thread_state=0x2（pending，pended_on=notifyq 0x2000055c），pending 空、flags=0x1（STARTED）。handler 中：current=sysworkq、IPSR=0、demo_work flags=0x1（RUNNING）、queue=0x20000498、pending 空、queue flags=0x3（STARTED|BUSY）；bt `z_thread_entry` → `work_queue_main`（work.c:754）→ handler。`k_work_submit` 回傳 1，返回時 flags=0、current=thread_a。work.c:390（`z_reschedule` 之前）：demo_work flags=0x4（QUEUED）、queue=0x20000498、pending head=tail=0x20000008、sysworkq thread_state=0x80、pended_on=0、cache=0x20000498、current=0x200000d0。`k_sem_take` 返回後（main.c:100）：flags=0、queue 仍 0x20000498、sysworkq thread_state=0x2、pended_on=0x2000055c。`struct k_work_q` 偏移：thread_id +184、pending +188、notifyq +196、flags +212；`_kernel` cpus[0].current +8、ready_q.cache +20。`sizeof(struct k_work)`=16、`struct k_work_q`=216。
  Scope: Ch6 第 6 回、Ch6 code-walkthrough
  Evidence: 2026-12-05 GDB（scratchpad c6w/c6w2.gdb，暫存）。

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

### 2026-12-04: Ch3 的兩個 CW 候選合成一個主題

Status: Accepted
Context: Ch3 的 CW 候選是「`z_cstart` 整條路徑」和「各個 init level 的執行順序」。init level 是 `z_cstart` 路徑上的步驟。
Decision: 合成一個 `codeviz/03-boot/`：`intro.html` + `overview.html`（19 步，每個 init level 一步）。不自動做 detail 頁（Ch3 沒標 detail；SPEC §3 第 3 項是「可以」），兩個候選 detail 以 pending drill 留在 overview。
Reason: 分成兩個 overview 會重複同一條路徑。
Impact: 使用者要求時再做 `init-levels.html`、`stack-swap.html`。
Verification: code-walkthrough build.js：2 頁 ok，19 個錨點、8 個 cite 通過。

### 2026-12-04: Ch3 試做

Status: Accepted
Context: 全部約 75 回，成本高。
Decision: 先做完 Ch3，用它定下風格和 SPEC，再寫其他章。
Reason: Ch3 的路徑短，可以用 `B1` 在 QEMU 上跑，也可以用 GDB 檢查。
Impact: 其他章等 Ch3 完成之後才開始。
Verification: 未驗證

### 2026-12-04: Ch4 回目表（6 回）

Status: Accepted（使用者以 /goal 指示「先寫回目表，然後直接開始製作」，所以回目表未另外等確認）
Decision: 6 回：1 struct k_thread、2 thread_state、3 堆疊、4 z_swap→arch_swap 請求 PendSV、5 PendSV 存、6 PendSV 載（大完結）。例子用 `B1` 唯一一次切換：main 返回 → `k_thread_abort(_current)` → `z_thread_halt` → `z_swap_irqlock` → PendSV → idle。限制：main 存下的暫存器不會再被載回；idle 載回的是 `arch_new_thread` 偽造的 frame。
Evidence（2026-12-04 GDB，`B1`）:
- `sizeof(struct k_thread)`=128；base 0–47、callee_saved 48（36 B）、tls 100、arch 120（basepri）/124（swap_return_value）。`z_main_thread`=0x200000d0、`z_idle_threads`=0x20000050。
- 停在 main：main state=0x80、idle state=0x0、idle prio=15、idle callee_saved 全 0 且 psp=0x20000c28；idle 初始 frame：r0=0x1e0b、r1=&_kernel、pc=0x15c、xpsr=0x01000000。`z_idle_stacks`=0x20000b58（256）、`z_main_stack`=0x20000c58（1024），相鄰。
- `z_thread_halt` 進入時 main state=0x80、BASEPRI=0x20；arch_swap 寫 ICSR 前（0xfc6）main state=0x08、cache=idle、arch.basepri=0、swap_return_value=-11、ICSR=0x800。
- `z_arm_pendsv` 進入：lr=0xfffffffd、PSP=0x20000ff8（呼叫前 0x20001018）、硬體 frame r0..xpsr = 0,0x10000000,0,0x2000021c,0x20001088,0x12c9,0xfce,0x41000000；ICSR=0x80e。stmia 後 main callee_saved: v2=0x200000d0、v6=0x8、psp=0x20000ff8。
- `bx lr` 時：current=idle、PSP=0x20000c28、z_arm_tls_ptr=0x20000c4c、BASEPRI=0。之後 `z_thread_entry(idle)`：r0=0x1e0b、PSP=0x20000c48、CONTROL=2；main state=0x08。
- objdump：`z_thread_halt` 內聯 `svc 2`（k_panic）；`B1` 沒有 USERSPACE、IRQ_OFFLOAD，所以 SVC 只用在 panic/oops。
- `B1` 沒有 MPU_STACK_GUARD、STACK_SENTINEL、THREAD_STACK_INFO、INIT_STACKS，`MPU_GUARD_ALIGN_AND_SIZE`=0。
- 補量（2026-12-04）：main 建立後 state=0x4（`0xebc`）、`z_ready_thread` 前 0x0；idle 清 SLEEPING 前 0x4；halt 時 main user_options=0（K_ESSENTIAL 已清）；TLS：`0x20001054`=0x200000d0（z_tls_current）、main tls=0x2000104c；三塊堆疊在 section `noinit`。
- 溢位實驗（2026-12-04）：停在 main，把 idle 初始 frame 的 pc（0x20000c40）改成 0 → main 結束切到 idle 時 UsageFault「Illegal use of the EPSR」，CFSR=0x20000，Current thread 0x20000050，Halting system。lm3s6965 Kconfig 沒有 select CPU_HAS_ARM_MPU，MPU_STACK_GUARD 在 `if ARM_MPU` 內，無法開啟。
- 組語檔（.S）的 `#if` 不會被 code-story 灰掉；正文不得說「灰掉的」，要自己對 `.config`。
- check.js 注意：cite/focus 子字串含 tab 時 emit 通過但 check.js 判 FAIL；改用不含 tab 的子字串加行號。
Impact: 第 2–6 回直接引用以上數值；腳本在 scratchpad 的 g1.gdb（暫存，需要時重寫）。

### 2026-12-04: Ch1 改用新 build `B7`，回目表 5 回

Status: Accepted（使用者以 `/goal 完成 ch01` 指示完成整章，所以回目表未另外等確認；沿用 Ch4 先例）
Context: OUTLINE 指定 Ch1 用 `B1`，但 hello_world 沒有任何 `K_SEM_DEFINE`、`K_THREAD_DEFINE`（`_static_thread_data_area` 大小 0）。
Decision: 新增 `B7`（`build-sync`，`qemu_cortex_m3` + `samples/synchronization`），加進 `SPEC.md` §2；OUTLINE Ch1 標 ⚠ 修正 2。`B1` 只當空清單對照。回目表：1 一個映像、2 K_SEM_DEFINE、3 iterable section、4 K_THREAD_DEFINE、5 預設靜態配置（大完結）。
Reason: 例子必須讓主要說法在原始碼上成立（code-story style「Prefer an example whose code makes the main claim literally true」）。
Impact: OUTLINE ⚠ 修正 1 補充 libc `malloc_prepare` 仍會準備 heap。CW 頁只做 intro + overview（Ch1 沒標 detail），overview 留 1 個 pending drill `linker.html`（VMA/LMA）。codeviz 的編譯期、連結期連線用 `signal` kind，因為沒有「工具產生輸出」的 kind。
Verification: `build.js codestory/01-overview` 5 頁 0 fail 0 warn；`code-walkthrough build.js codeviz/01-overview` ok。

### 2026-12-04: Ch2 回目表（6 回）與 /goal 直接製作

Status: Accepted（先依 /goal「完成 ch 02」直接製作；2026-12-04 完成後使用者確認回目表）
Decision: 6 回，順序跟 CMake 實際執行順序（DTS 先於 Kconfig，與 OUTLINE 列的順序相反）：1 west→cmake 與模組清單、2 DTS 疊成樹（dtlib/edtlib）、3 gen_defines 與 DT_* 巨集、4 Kconfig 片段合併、5 Kconfig 符號解析（含 DTS→Kconfig）、6 兩份產物進入編譯（大完結）。主角 UART0。
Evidence（2026-12-04）: dry-run `west -v build -n -p always …` 印出 pristine/cmake/cmake --build 三條指令；`--cmake-only` 重跑後 4 個產物 shasum 不變；scratchpad 實驗（`west build --cmake-only -d <scratch>`，非 build ID）：fresh 設定的 `.config`、`devicetree_generated.h` 與 B1 相同；a.conf `MAIN_STACK_SIZE=2048` 覆蓋成功（trace=assign a.conf:1）；b.conf `SERIAL=n` 只出 warning（UART_CONSOLE assigned y got n）不中止；d.conf 未定義符號 → `error: Aborting due to Kconfig warnings`；c.overlay 關 uart0 → `DT_N_INST_0_ti_stellaris_uart` 改指 uart1、NUM_OKAY=3→2。`uart_stellaris_dev_cfg_0`@0x22c0 = {0x4000c000, 0x00b71b00}；`uart_stellaris_dev_data_0`=0x1c200；`console_out` 載入常數 0x2124（`__device_dts_ord_18`）。

### 2026-12-05: 依外部審查（Ch1–Ch4 review report）修正事實與渲染錯誤

Status: Accepted（使用者要求「合理的就修」）
Decision: 審查報告第一優先 12 項，逐項對原始碼、`.config`、`nm`、GDB 核對後修 10 項：Ch1 `#ifdef CONFIG_USERSPACE` 文案改成「不會被編譯」並說明頁面沒灰掉的原因（`.config` 沒列這個符號，產生器判為未知）；Ch1 第 2 回 `BUILD_ASSERT` 片段補 `end:`；Ch1 第 5 回「十幾個」改「33 個」（`nm -S -n build-sync/zephyr/zephyr.elf` 在 0x20000000–0x20000511 有 41 個有大小符號，扣表內 8 個；報告寫 32 不對）；Ch2 總圖 `edt.pickle` 邊改連 `kres`；Ch3 第 4 回 `fin` 狀態 1 補 PSP；Ch3 第 5 回 `_end` 寫全名；Ch3 第 2 回 GDB 改斷 `z_dummy_thread_init`；Ch3 codeviz 步驟 14 更新 `ram.mstk`；Ch4 第 1 回 aside 刪掉不在畫面上的 `CONFIG_SMP`/`CONFIG_SCHED_CPU_MASK`；Ch4 codeviz 步驟 1–4 暫存器值改成實測值；`hwsf.size` 行號 45→46。
Skipped: 「`linker.html` 未建立」不是錯誤，是 gen-lib 的 pending drill 功能（已在 Open TODOs）。
Evidence（2026-12-05 GDB，`B1`）: `z_dummy_thread_init` 入口 MSP=0x20000b58、PSP=0x20000b30；`z_impl_k_thread_abort` 第一行 BASEPRI=0、PSP=0x20001040、r4=0x2000104c、r5=0xd05、r9=8；`halt_thread` 時 BASEPRI=0x20（`z_thread_abort` 的 `z_sched_spinlock_lock`，`kernel/thread.c:1774`）；`arch_swap` 第一行 PSP=0x20001018。
Not done: 報告第二部分（P2 精確度）與第三部分（新手可讀性補強）未處理，列在 Open TODOs。
Update 2026-12-05（2）: 依使用者選擇補 4 個高槓桿新手段落（SPEC §4 新手可讀性規則）：Ch1 series intro 加「讀前地圖」表（MCU flash/RAM、.obj→.a→.elf、執行緒與堆疊、靜態與 heap；flash 256 KB/RAM 64 KB 取自 `lm3s6965.dtsi`），並把 5 處對 Ch3/Ch4 的過去式回引改成「會細講」；Ch2 intro 加 DTS vs Kconfig 分工表，第 2 回 §1 補 `&` 不是取址，第 3 回 §4 加 `##` 不先展開參數的範例表（`arm-zephyr-eabi-gcc -E -P` 實跑：`CAT(ID,_bar)`→`ID_bar`、`XCAT(ID,_bar)`→`42`）；Ch3 第 4 回 §3 加例外存檔/讀檔 4 步表，§5 補 idle 與之後的執行緒會用到 iframe；Ch4 第 5 回 EXC_RETURN 改成主線「返回票」說明＋位元表（`exception.h` 註解），第 6 回 §1 加 PENDSVCLR 4 時刻表（②④ 標明為原始碼註解描述的情況，B1 未觀察到）。`check.js` 4 章 0 fail 0 warn；新增的 6 處已用 headless Chrome 截圖目視。

## Recent completed work

- 2026-12-09 Ch1–Ch6 全教材圖例與說明流暢度優化（已驗證：6 章 `codestory` `check.js` 共 34 頁 0 fail 0 warn，6 章 `codeviz` 共 14 頁 `build: ok`，並以幾何稽核腳本與 headless Chrome 截圖逐章目視確認 0 截斷、0 重疊）：
  - `codestory` 流程圖座標與互動：將 Ch1–Ch6 全部 23 張 `flow` 圖（含 6 個 `series.json#map`）從 1-based `col`/`row` 改為 0-based（`story.template.html` 的 `drawFlow` 以 `max + 1` 計算欄列數），消除左／上空白欄列並放大節點寬度，解決全部長標籤截斷；補齊 Ch1–Ch6 所有缺漏的圖例 `caption` 讀圖提示與正文 `data-ref` 互動高亮。
  - `codeviz` 視覺與視窗優化：Ch1 拆開 `K_SEM_DEFINE` 與 `linker-defs.h` 兩個 120 行程式碼視窗為 4–7 行精準函式並加寬 `obj`/`ram`/`sem`；Ch2 加寬 `dtsi`/`board`/`node`/`hdr`/`cfg` 並精簡重複欄位名；Ch3 加寬 `ram`、內縮 `runlvl` 讓 `[函式呼叫]` 膠囊避開方框；Ch4 加寬中右欄走廊與 `mth`/`ith`，並將圖上 `r4–r11`/`r0–r3` 改為精簡摘要（完整值保留在下方 `regs` 面板）；Ch5 拉開中右欄走廊至 2.2 欄並加高 `z_priq_mq_add` 讓 `a-q16`/`a-q`/`a-bm` 成為平行直達水平箭頭，補上 `ctz.html` 的 `kern.cur` 寫入高亮並把第 17 步連線縮為 2 條；Ch6 拆開 `w-wk`（`叫醒 sysworkq`）與 `w-sw`（`PendSV 換人`），拉開 `sch` 與 `kern` 間距使 `[CPU 寫 RAM · 寫 cache]` 不再蓋住 `_kernel` 標題列，並補註第 7 步 `work_lock` 內填旗標的時序。
  - 新手心智模型與行文流暢度：新增 Ch1 VMA/LMA「出廠備份格 vs 開機工作桌」對照與 `K_SEM_DEFINE` vs `K_THREAD_DEFINE` 對照表、Ch2 Kconfig「天花板／基本盤／往上拉」三層心智模型、Ch3 四階段 MSP/PSP 交棒預告表與 Thumb 最低位元 3 情境表、Ch4 PendSV 的 MSP/PSP 分工表與首次啟動 vs 睡眠喚醒雙路徑 `bx lr` 對照表、Ch5 排程器四角色分工表與優先級→格號→低位元銜接句；補齊 Ch1–Ch6 首見術語白話與未反灰 `#if` 說明，並清除正文中殘留的開放列舉詞。

- 2026-12-05 Ch5 審查修正（已驗證：build/check 通過，第 1、2、5、6 回改動段落已截圖抽查）：
  - P1：ch02 `should_preempt` 與 ch06 `slice_reset`、`z_time_slice` 的 skip 範圍；ch06 `bt` 圖 `z_time_slice` depth 3；「六塊」；`ctz.html` 改成每行 C 一個子函式（addApp/addBit/addCi、remDeq/remClr/bestIndex），第 2–4、8–11 步的狀態逐步變化；notes「前 15 步」。
  - P2：「優先級數值 ≥ 0」、z_time_slice 補重設的原因（`sched.c:89` 只在 `thread != _current` 重設）、layout 標明偏移從 `_kernel` 起算、remove 任何一格變空都重算、`0xff00` 以 main 為例、「三個部分」。
  - 補強：第 1 回 §4 加 5 種 `preempt` 狀態表（2 列標「推算」）與二補數一句；第 5 回 §2 加 rbit 前後位元圖；首次出現的 O(1)/O(N)/O(log N)、little endian、`unlikely`、IPI 補白話。
  - 跳過：「讓 thread_b 跑 k_busy_wait 觀察自然輪轉」的延伸實驗提示，因為沒有實測，不寫進正文。
  - 工具：`~/.claude/skills/code-story/scripts/story-lib.js` 的 skip 結尾改成「從起點往後第一個符合的行」（備份在 `~/.claude/backups/2026-12-05-story-skip-end/`），所以 `*/`、`}` 可以當 skip 結尾。

- Date: 2026-12-04
  Outcome: Ch2 依使用者貼上的審閱意見修正 7 個錯誤、補 4 處脈絡、加 5 處易懂說明。重點：disabled 節點也有 `DT_N_INST_*`（okay 排前、disabled 排後；只有 `DT_INST_FOREACH_STATUS_OKAY` 只列 okay），修正 ch03、series.json、overview 2 個 answer；ch05 驗收補 283≠284 的原因（`CONFIG_COMPILER_OPT` 空字串在 trace 記成 unset）與重跑 `--cmake-only` 後 `assign` 變 506；ch04 中止條件補 `check_no_promptless_assign` 與 `FORCED_CONF_FILE` 例外；ch06 指令表補 `bx lr`。
  Verification: code-story build 6 回 + check.js 0 fail 0 warn；codeviz build ok（2 頁 check ok）；ch03 §3、ch04 §5、ch06 §4 截圖目視正常。證據：scratchpad expC `DT_N_INST_2_ti_stellaris_uart DT_N_S_soc_S_uart_4000c000`；objdump `1d9c: bx lr`；fresh2 trace Counter。

- Date: 2026-12-04
  Outcome: Ch2 完成。code-story `codestory/02-build/` 6 回（west→cmake 15 分、DTS 疊樹 19 分、DT 巨集 16 分、Kconfig 合併 14 分、Kconfig 解析 17 分、大完結 14 分）；code-walkthrough `codeviz/02-build/` intro（8 步 concept）＋ overview（14 步 narr，4 個 lane）。README 加 Ch2 列。OUTLINE Ch2 補 ⚠（執行順序 DTS 先於 Kconfig、節點名是 uart@ 不是 serial@）。
  Verification: SPEC §5：(1) 回目表於完成後經使用者確認（2026-12-04）；(2)(3) build.js 0 fail、check.js 6 頁 0 fail 0 warn；(4) 每回至少 2 節 headless Chrome 截圖，修了截斷與重疊（ch01 流程圖、ch04 佇列與流程圖、ch05 select 與 DT 流程圖、ch06 總圖、目錄地圖、codeviz 的 cfg 方框與連線）；(5) GDB 實跑 1 次（斷點 console_out、`*0x1d9a`：dev=0x2124、config=0x22c0、r3=0x4000c000、r1=0x2a）、QEMU 實跑 1 次（Booting banner + Hello World）；(6) 本檔已更新。`?main` 只靠結構保證（deep aside 沒有被後文引用），未逐頁目視。
  Evidence 補充：`gcc -E -P` 展開 uart_stellaris.c 得 `.uart = (volatile struct _uart *)1073790976U`；`compile_commands.json` 106 筆，`-imacros …/autoconf.h` 與 `-I …/include/generated` 皆 106/106；`sources.txt` 5343 個 Kconfig 檔；Kconfig.dts 4160 個 DT_HAS_*，11 個為 y；.config-trace 來源分布 assign 4、default 210、select 66、imply 3、unset 423。

- Date: 2026-12-04
  Outcome: Ch1 依外部審查修正。錯誤：`k_sem` iterable section 的用途改為「核心物件追蹤框架（`CONFIG_OBJ_CORE_SEM`，`sem.c` 的 `K_OBJ_TYPE_DEFINE` → 開機時 `obj_core_init_all` 走訪）」，不是使用者模式（`gen_kobject_list.py` 掃 DWARF，不靠這一排）；overview 的 `main.use` 移到 ④ 執行期；intro 名詞表「等不到」→「拿不到」；2 處開放列舉。補充：2 個 `cite`（`kernel.h` 的 `k_sem_take`、`k_thread_start`）、.o 順序與原始碼相反、`_##secname` 前導底線、`nm` 把 `noinit` 也標 `B`（清 0 範圍只到 `__bss_end` 0x20000514）、`thread_state` 位元白話、SVC/MMU/MPU 白話、RAM 圖標題；overview 的 RAM 格子改成「0（復位時）」→「已複製」，並說明 struct 方框在編譯期是初值樣板。
  Verification: code-story `check.js` 5 頁 0 fail 0 warn；codeviz build ok。overview 第 7、8、9 步 headless Chrome 截圖目視。`B7` `.config` 第 554 行 `# CONFIG_OBJ_CORE is not set` 已讀。

- Date: 2026-12-04
  Outcome: Ch1 完成。code-story 5 回（`codestory/01-overview/`，約 10–16 分鐘/回）；code-walkthrough `codeviz/01-overview/` intro（8 步 concept）+ overview（11 步 narr）。README 加 Ch1 列。
  Verification: `check.js` 5 頁 0 fail 0 warn；每回至少 2 節 headless Chrome 截圖目視（修了截斷標籤：ch01 記憶體圖與流程圖、ch04 流程圖、ch05 大完結流程圖；codeviz RAM/flash 欄位值重疊）。所有 proof 值為本 session GDB/nm/objdump 實測。`?main` 只抽查第 5 回 §2（讀得通），其他頁未逐頁目視。

- Date: 2026-12-04
  Outcome: Ch4 依審閱意見修正。ch06 §1 與 series.json 的 PENDSVCLR 說法改成與 pendsv.html 一致；ch02 驗收第 3 項拆成 z_init_cpu（idle 仍 0x0）與 init_idle_thread（0x4→0x0）兩項；ch04 §5「第 2 節」筆誤；ch01 proof 改 0xfffffff5；pendsv.html 每步更新 pc（0x80a–0x848）。補充：ch02 §2 加 DUMMY/ABORTING/SUSPENDING 表；ch04 §4 拆 ICSR 三個值；ch06 §3 加「為何可在 ldmia 前放寬 BASEPRI」（推論，已標明）；ch01 §1 加 preempt ≥ 0x0080；ch01 §3 caller-saved 補 lr；ch06 §6 銜接「第 5 回三處＋thread_state＝四處」。
  Verification: GDB 新實測：z_init_cpu 第一行 main=0x80、idle=0x0；寫 ICSR 後（0xfca）ICSR=0x1000e800（PENDSVSET、VECTPENDING=14、BASEPRI=0x20）；SHPR3=0x20e00000（SysTick 0x20、PendSV 0xe0）。只在 0x808 與 sys_clock_isr 設中斷點跑 2 次：PendSV 先進（frame pc=0xfce），之後 SysTick 才搶進 PendSV。code-story check 6 頁 0 fail 0 warn；codeviz build ok。
  未確認：GDB 停在 0xfca 後會先進 SysTick（一次讀到 ICSR=0x1400f800），推論是 GDB 停頓期間計時器仍在走；確認方法：QEMU 加 -icount 重跑。已寫進 ch04 §4 note。

- Date: 2026-12-04
  Outcome: Ch4 完成。code-story `codestory/04-thread/`（6 回：struct k_thread、thread_state、堆疊、arch_swap、PendSV 存、PendSV 載＋全景）；code-walkthrough `codeviz/04-thread/`（intro 9 步 concept、overview 15 步 narr、pendsv.html detail 20 步：run 18、model 2）。OUTLINE Ch4 補 ⚠ 3（無 MPU guard）、⚠ 4（SVC 只用於 panic/oops）。
  Verification: SPEC §5：回目表（使用者以 /goal 指示直接製作）；code-story build 0 fail、check.js 6 頁 0 fail 0 warn；每回 headless Chrome 截圖並修正截斷標籤（ch01 圖、ch03 §5、ch05 §1/§4、ch06 §6、目錄地圖）；GDB 實跑 4 次（g1–g4）；code-walkthrough build ok、check 3 頁 ok、無 ladder 警告。detail 頁的移植程式結束時與 GDB 實測比對 9 項（main.callee_saved v2/v6/psp、current、z_arm_tls_ptr、z_thread_entry 的 PSP/r0/r1/pc），全部一致。
  Correction: 進入 PendSV 時硬體已清掉 PENDSVSET（GDB 入口 ICSR=0x80e），PendSV 裡寫 PENDSVCLR 是取消「之後又被掛上的舊請求」；detail 頁已照此描述。

- Date: 2026-12-04
  Outcome: 執行 `git init`。寫好 `OUTLINE.md`、`SPEC.md`、`CLAUDE.md`。安裝 continuity ledger。
  Verification: OUTLINE 和 SPEC 引用的 74 個路徑，在 `~/zephyrproject` 底下全部存在（已用腳本逐一檢查）。

- Date: 2026-12-04
  Outcome: Ch3 第 1 回（5 節，約 12 分鐘）、第 2 回（6 節，約 16 分鐘）。build.js 估計的閱讀時間第 1 回低於 SPEC 的 15～20 分鐘；內容已涵蓋該回問題，未灌水。
  Verification: （第 3 回 5 節約 14 分鐘、第 4 回 6 節約 18 分鐘、第 5 回 5 節約 12 分鐘同樣通過；PendSV 第一次觸發在 main 結束後，已用 GDB 驗證）build.js 0 fail、check.js 0 warn；headless Chrome 截圖檢查；GDB 讀值（VTOR、NVIC IPR/ISER、SHPR1-3、SHCSR、CCR、.data/.bss）。

- Date: 2026-12-04
  Outcome: code-story flow 圖的 node kind `hook` 會畫出「eBPF」徽章，不適用 Zephyr。Ch3 全部改用 `code`/`stack`/`mem`。之後各章不要用 `hook`。
  Verification: 截圖確認徽章消失。

- Date: 2026-12-04
  Outcome: Ch3 完成。code-story `codestory/03-boot/`（5 回）；code-walkthrough `codeviz/03-boot/`（intro 10 步 concept、overview 19 步 narr）。
  Verification: SPEC §5 六項：回目表已確認；code-story build 0 fail；check.js 5 頁 0 fail 0 warn；每回 headless Chrome 截圖檢查並修正（截斷標籤、錯誤的空隙區塊、合併指標、eBPF 徽章）；正文 GDB 檢查全部實跑；RECORD 已更新。
- Date: 2026-12-04
  Outcome: code-walkthrough 的 `project({encoding})` 必須用預設 latin1；設成 utf8 時，含非 ASCII 註解的行（thread.c 的 `don’t`）會被 check.js 判為 stale。

- Date: 2026-12-04
  Outcome: Ch3 審查修正 9 項：ch02 表 `exc` caption 改「第三欄」；ch05 表 `stk` 標題改「兩塊堆疊」、全景圖 `bx` 改 `bx z_thread_entry`、「9 個方框」限定到 `main()`；ch04 補 `z_arm_tls_ptr` 一句；ch03 補 `z_device_state_init` 在 `B1` 被編譯掉；intro 中間欄改 7 個方框、`drv` 改「右中」；layout 新增 `cs-scb`（MMIO 寫 SHPR3/SHCSR），overview `akinit.exc` 改用它；overview PRE_KERNEL_2 更新 `scb.SHPR3`=0x20e00000，`bg.post` 加 `rl-drv`；4 處「等」改為完整列舉。
  Verification: `B1` .config 有 `THREAD_LOCAL_STORAGE=y`、無 `USERSPACE`；objdump `arch_switch_to_main_thread` 0x784–0x78a 寫 tls 指標，`z_cstart` 無 `z_device_state_init` 呼叫；`arch_bss_zero` 的 5 段 `#if` 與 reset.S 的 3 種情況已對原始碼。code-story build + check.js 5 頁 0 fail 0 warn；code-walkthrough build ok；`cs-scb` 在 SVG 是獨立連線（y=210，`cs-core` 在 y=174）。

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

### 2026-12-05: Ch5 回目表（6 回）並改用 `B7`

Status: Accepted（使用者以 /goal「實作 ch 05」指示直接製作，回目表未另外等確認，沿用 Ch4 先例）
Decision: Ch5 用 `B7` 而非 `B1`。`B1` 只有 main 進 ready queue；`B7` 排程設定相同（MULTIQ、TIMESLICING、TIMESLICE_SIZE=20、TIMESLICE_PRIORITY=0、METAIRQ=0、COOP 16、PREEMPT 15），有 main prio 0、thread_a/thread_b prio 7。6 回：1 優先級數字、2 should_preempt/cache、3 三種 ready queue、4 MULTIQ add/remove、5 rbit+clz 選人、6 時間片（大完結）。
Evidence（2026-12-05 GDB，`B7`，腳本在 scratchpad c5a–c5d.gdb，暫存）:
- `sizeof(struct _priq_mq)`=264（queues 256 + bitmask 4 + cached_queue_index 4）；runq @0x200003f4（_kernel+24）、bitmask @0x200004f4（+280）、cached_queue_index @0x200004f8（+284）；queues[16]@0x20000474、[23]@0x200004ac、[31]@0x200004ec。
- 停在 main：main prio 0 preempt 0x0、thread_b prio 7 preempt 0x7 state 0x80、idle prio 15 preempt 0xf；bitmask 0x810000、cached_queue_index 16、cache=main；queues[16]={main}、queues[23]={thread_b}、queues[31] 空（指回自己）；slice_ticks=2、slice_max_prio=0。thread 位址：main 0x20000250、thread_b 0x20000060、thread_a 0x20000100、idle 0x200001b0。
- main.c:127（`k_thread_start` 之後）：bitmask 仍 0x810000、index 16、cache=main、current=main；queues[23] head=thread_b tail=thread_a。
- thread_b 入口：index 23、cache=thread_b、bitmask 0x800000、main state 0x08、queues[16] 空。
- 正常執行（不停在 thread_b 入口）到 thread_a 入口：queues[23]={thread_a}、thread_b state 0x2（pending on thread_b_sem 0x20000050）；thread_a 的 k_busy_wait 期間 z_time_slice 到期 4 次，佇列只有 thread_a，不換人。
- 停在 thread_b 入口再繼續：z_time_slice 前 q23 head=b tail=a，下一次 head=a tail=b；到 thread_a 入口時 thread_b state 0x80、q23 head=a tail=b（GDB 暫停造成時間片到期）。
- 補量（c5g/c5h）：`z_cstart` 時 bitmask 0、index 0；`z_sched_init` 後 bitmask 0、index 31、queues[0] 指回自己（0x200003f4）；`bg_thread_main` 入口 bitmask 0x10000、index 16、cache=current=main；正常執行到 thread_a 入口 thread_b `pended_on`=0x20000050，`thread_b_sem.wait_q.waitq` head=tail=thread_b。
- idle 入口：bitmask 0、index 31、cache=idle、thread_a state 0x4、thread_b 0x2。
- slice_timeout 呼叫鏈：sys_clock_isr → timer_core_announce_from → sys_clock_announce_locked（timeout.c:417），z_time_slice 在 timeout.c:431。
- objdump：`rbit r3,r3` + `clz r3,r3` 在 0x136e（z_sched_unready_locked 內）、0x15b0（z_sched_halt_thread_locked 內），結果寫 [rX,#284]。

### 2026-12-05: 依 Ch6 第二次審查修正

Status: Accepted
Decision: story-lib 加 `toNear` 與 skip `[from, to, fromNear?, toNear?]`（備份在 `~/.claude/backups/2026-12-05-story-lib-near/`，api.md 已記），用來指定重複的 `#else`、`}`、`name##_body(void)` 行。第 1 回向量表不再留孤立的 `#else`/`#error`；第 5 回 `k_sem_take` 顯示到 `-EBUSY` 分支、`z_pend_curr` 與 `ARCH_ISR_DIRECT_DECLARE` 收在正確結尾；第 6 回兩個 struct 顯示完整（含 `struct k_thread thread;`）；第 3 回只略過共享中斷的內容，保留 `if`/`else`。補白話：ZTEST、小端序、VMA、ISPR、mutex。`sub → wq.pend` 連線試做後撤回：截圖顯示直線和單折線都穿過 `demo_work` 並蓋住 `flags` 列。
Verification: codestory build.js + check.js 6 頁 0 fail 0 warn；codeviz build ok；瀏覽器讀出第 1、3、5、6 回的程式碼區塊逐行核對；s-p 連線截圖（overview 第 6 步）。

### 2026-12-05: 依 Ch6 審查修正

Status: Accepted
Decision: `_isr_wrapper` 改記 10 條指令（objdump 0x10dc–0x10f6），第 4、5 回統一寫「其中兩次讀 `_sw_isr_table`」。`#if` 反灰：`flags` 只能把符號設成已定義，無法設成未定義，所以 `ARM_CUSTOM_INTERRUPT_CONTROLLER`、`ARMV8_M_SE` 不反灰；第 4 回在正文說明（`autoconf.h` 沒有這些符號），第 1 回用 `skip` 跳過 ARMv6-M 與 ARMv8-M SE 分支。程式碼區塊補到結尾 `}`；第 5 回 `ARCH_ISR_DIRECT_DECLARE` 顯示到第 252 行（與第 242 行無法用子字串區分，改用 `skip` 略過結尾 `#if`）。第 3 回補 linker 對 `.o` 與 `.a` 的規則；第 6 回 §5 加「thread 送出 vs ISR 送出」對照表（ISR 欄未確認）。codeviz overview：第 1 步改為開機當下的狀態，最後一步拆成「清掉記號」與「再睡回去」（共 13 步），`s-f` 標籤改「設 QUEUED」，刪除未使用的 `main.run`，overview 問題改成 RUNNING 時再送出（回傳 2）。`SPEC.md` B1 列移除 Ch6，`OUTLINE.md` Ch6 標題改 `B8`、`B9`。
Verification: codestory build.js + check.js 6 頁 0 fail 0 warn；codeviz build.js 2 頁 ok；截圖檢查 overview 第 1、6、8、12、13 步，第 5 回 §2、第 6 回 §5。

### 2026-12-05: Ch6 code-story 與 code-walkthrough

Status: Accepted
Decision: `codestory/06-irq/` 6 回（第 1–5 回 `B8`，第 6 回 `B9`）；第 6 回 §5 用流程圖串起整章，「從 ISR 送出」標未確認。`codeviz/06-irq/`：intro（8 步 concept）、overview（12 步 narr，thread_a 的一次 `k_work_submit` 到 handler，數值為 GDB 實測；中間沒停下的步驟在文中註明沿用下一個量測點）。CW 候選沒有標 detail 頁，未做 detail。`OUTLINE.md` Ch6 加 ⚠ 說明 build 變更，`README.md` 加 Ch6 列。
Verification: code-story build.js + check.js 6 頁 0 fail 0 warn；每回至少 2 節 headless Chrome 截圖（修了第 6 回流程圖截斷標籤）；code-walkthrough build.js 2 頁 ok，overview 第 7、10 步截圖（修了 `_kernel` 被連線標籤蓋住）。

### 2026-12-05: Ch5 code-walkthrough

Status: Accepted
Decision: `codeviz/05-sched/`：intro（11 步 concept）、overview（11 步 narr，B7 正常執行從開機到 idle，數值為 GDB 實測）、`ctz.html`（OUTLINE 標的 detail 頁，17 步 run：JS port 執行 z_priq_mq_add/remove/best_queue_index/best 與逐位元 rbit/clz，第 ⑤ 階段是假想 prio −3 執行緒的換輸入）。只自動做 1 個 detail 頁（上限 2），overview 的 4 個 drill 都落在 `ctz.html`。
Verification: code-walkthrough build.js：3 頁 ok；overview、ctz、intro 各截圖 1 步目視。

## Open TODOs

- TODO: Ch1 overview 上待展開的 detail：「連結器怎麼算出兩個位址」（`linker.html`，VMA/LMA）。
  Priority: 3
  Next action: 使用者要求時才做（Ch1 的 CW 候選沒有標 detail 頁）。
- TODO: Ch2 overview 可再做的 detail（Ch2 的 CW 候選沒有標 detail 頁，未自動做）：「dtlib 怎麼合併同一個節點」（第 5–6 步，屬性清單的 before/after）、「DT_INST_REG_ADDR 一層層展開」（第 13–14 步）。
  Priority: 3
  Next action: 使用者要求時才做。
- TODO: 製作 Ch7（核心同步與鎖機制，`B1`）。
  Priority: 1
  Next action: 先確認 `B1` 能否實測 `z_pend_curr`／`z_unpend_first_thread`（hello_world 可能沒有等待者，必要時改用 `B7`），再寫 `codestory/07-*/series.json` 回目表給使用者確認。CW 候選有標 detail 頁。
- TODO: Ch6 未確認項目：ISR 裡呼叫 `k_work_submit` 時由 `z_arm_exc_exit` 設 PendSV（第 6 回 §5 標未確認）。`B9` 從 thread_a 送出，`B8` 測試程式不送 work。
  Priority: 3
  Next action: 使用者要求時，另做一個在 ISR 裡呼叫 `k_work_submit` 的 build，在 `z_arm_exc_exit` 讀 ICSR bit 28。
- TODO: Ch5 未確認項目：cooperative／`k_sched_lock` 擋下更重要執行緒時 cache 留在原地（第 2 回 §4）。`B7` 沒有更重要的執行緒，`k_thread_priority_set` 被 GC，無法在 GDB 製造。Meta-IRQ 也只讀原始碼。
  Priority: 3
  Next action: 使用者要求時，另做一個加了 `K_PRIO_COOP` 執行緒（或開 `NUM_METAIRQ_PRIORITIES`）的 build 實測。
- TODO: Ch4 overview 上沒有展開的 drill：全部 10 個 drill 都落在 `pendsv.html`，沒有待展開項目。可再做的 detail（使用者要求時）：被中斷搶的換人（`z_arm_exc_exit` → PendSV），`B1` 的 hello_world 不會發生，需要另一個 sample。
  Priority: 3
  Next action: 使用者要求時才做。
- TODO: Ch3 overview 上兩個待展開的 detail 頁：「init_entry 陣列的走訪」（`init-levels.html`）、「兩塊堆疊的角色交換」（`stack-swap.html`）。
  Priority: 3
  Next action: 使用者要求時才做（Ch3 的 CW 候選沒有標 detail 頁）。
- TODO: 確認 `B5`（PM）和 `B6`（tracing、coredump）的 board 和 sample 組合。
  Priority: 3
  Next action: 寫到 Ch12 和 Ch15 時再查。
- TODO: 確認 Ch10 的 `k_object` 查找方式（gperf 或 rbtree）。
  Priority: 3
  Next action: 讀 `zephyr/kernel/userspace/userspace.c`。

- TODO: 工具端可選增強（審查報告第三批剩餘項目）：`code-walkthrough` 的 `undef` 未定義符號反灰、`code-story` `check.js` 程式碼區塊大括號／`#if` 配對檢查。
  Priority: 3
  Next action: 目前 Ch1–Ch6 所有頁面已逐一核對無截斷，後續寫新章節若有需要再擴充工具腳本。

## Resolved debug summaries

（無）

## Handoff summary

Read first: `AGENTS.md`、`SPEC.md`，然後是本檔的 Open TODOs。
Current priority: Ch1–Ch6 已完成並通過審查修正（2026-12-08）與全教材圖例／說明流暢度優化（2026-12-09）。最優先待辦為 Ch7（核心同步與鎖機制）：先寫 `codestory/07-*/series.json` 回目表給使用者確認。`AGENTS.md`、`SPEC.md` 尚有先前留下的本機未 commit 修改，提交教材改動時不要覆蓋或混入。
Do not repeat: 不要重新討論 source root 的選擇，也不要重新核對 OUTLINE 的路徑（2026-12-04 已完成）。
Next action: 寫 Ch7 回目表給使用者確認。沿用作法：先用 GDB 一次量完需要的值，再逐回寫；cite/focus 子字串不要含 tab；`skip` 的結尾取起點之後第一個符合的行，可以用 `*/` 或 `}`；同一段裡重複的行（`#else`、`}`）用 `toNear` 或 skip 的第 3、4 個元素（fromNear、toNear）指定行號。

### 2026-12-05: Ch6 回目表（6 回）並改用 `B8`、`B9`

Status: Accepted（使用者以 `/goal 繼續做 ch06` 要求不停下，視為採用）
Context: `B1` 的 `_sw_isr_table` 43 格全是 `z_irq_spurious`（`build/zephyr/isr_tables.c`），沒有 `IRQ_CONNECT`；`work.c` 符號不在 `nm`（`system_work_q.c` 註解寫 pay-per-use linkage）。B1 無法實測 Ch6 任何主題。
Decision: 第 1–5 回用 `B8`（`build-isr`，`tests/arch/common/gen_isr_table`）：第 39、40 格是 `IRQ_CONNECT`（arg `0xca55e77e`、`0xb01dface`），第 41、42 格是 direct ISR。第 6 回用 `B9`（`build-work`，`samples/subsys/tracing/basic`，`CONFIG_TRACING=n`、`CONFIG_SEMIHOST=n`），main 呼叫 `k_work_submit(&demo_work)`。已加進 `SPEC.md` §2。
Verification: 2026-12-05 兩者 build 成功；`B8` QEMU 輸出 `SUITE PASS ... pass = 3, fail = 0`；`B9` QEMU 開機並輪流印出 thread_a/thread_b；`B9` nm 有 `k_sys_work_q`、`work_queue_main`、`k_work_submit`、`demo_work_handler`。開 tracing 的 `B9` 會讓 `work.c` 多 44 個 `SYS_PORT_TRACING` hook，所以關掉。

### 2026-12-04: Ch3 小節改為目標導向結構

Status: Accepted（使用者要求）
Decision: 每一小節開頭寫「目標」和「問題」，再貼程式，結尾「結果」。細節（B1 沒開的 #if、別名、數值推導）移進標為「進階（可跳過」的 aside。
Impact: 其他章節沿用此結構。Ch3 的 .js 在雲端分支改好，2026-12-04 merge 進 main 後在 Mac 重建 HTML，`check.js` 0 fail 0 warn。排版未目視檢查。

### 2026-12-04: Ch3 改成新版 code-story goal-first API

Status: Accepted（使用者要求「改並重建」）
Decision: code-story skill 在 17:42 更新後，Ch3 無法 build。改法：`series.json` 每回的 `question`/`answer` 換成 `goal`/`done`；每節的 lead 與「這一節的目標／問題」段落移進 `section(title, {goal, problem})`；每個 `conclude` 加 `proof`（實測值）；「進階」aside 改 `kind: 'deep'`；每回加 `verify()`。第 1 回原本的第 5 節「驗收」改成 `verify()`，暫存器對照表因 `verify()` 只收 HTML 而拿掉。標題改名：Ch3-2 §1「列出 C 環境還缺的東西」、Ch3-5 §4「執行使用者的主程式並交給 idle」、Ch3-5 §5「把整條開機路徑串起來」。
Impact: proof 用到的新實測（2026-12-04 GDB）：`sizeof(struct init_entry)`=8；在 `z_cstart` 時 NVIC `0xE000E400` 前 8 位元組全是 `0x20`；`.bss` 788 B 全為 0；`z_thread_entry` 第一行 `r0`=`0xd05`、current=`0x200000d0`。`check.js` 0 fail 0 warn。排版只抽查第 1、2 回，沒有逐頁目視。
Update 2026-12-04: code-story 的 `verify()` 改成可帶圖（`verify(html, {fig})`）。第 1 回的暫存器對照表已放回驗收，只保留 ① 復位後、② 進入 `z_prep_c` 兩欄。原本的第 ③ 欄（`arch_kernel_init` 之後）是第 2 回的結果，不放進第 1 回。數值沿用 commit `559e07c` 的 GDB 實測。`check.js` 0 fail 0 warn，驗收框已截圖目視。
Update 2026-12-04（2）: 主線的 B1 設定細節（哪些 Kconfig 沒開、空 hook、`__weak`）改成 `kind: 'deep'` 的進階 aside：第 2 回 §1、§2、§6，第 3 回 §5，第 4 回 §1。第 3 回 §5 改名「讓同一優先級也有固定順序」，主線只講同優先級的名字排序規則；6 項執行順序表移到 `verify({fig})`。`check.js` 0 fail 0 warn；第 3 回 §5＋驗收、第 2 回 §1（`?main`）已截圖目視。第 5 回沒有需要移的細節，未改。
Update 2026-12-04（3）: 依外部審閱修正 Ch3。內容：第 4 回 §6 補回 `B1` 會執行的 `z_tls_current = k_sched_current_thread_query();`（`CONFIG_CURRENT_THREAD_USE_TLS=y`；objdump `z_thread_entry` 0x166–0x178 已驗證），並連到 §5 的 `z_arm_tls_ptr` 與 `__aeabi_read_tp`；§3 補 `iframe->pc &= 0xfffffffe` 的原因（cite `thread.c` 註解）；§5 focus 加 `ldr r4, =z_thread_entry`。第 1 回 §2、§3 補 cite（`reset.S` 情況註解與 `__start` 別名、`exception.h` 優先級定義、`lm3s6965.dtsi` 3 個優先級位元）；`aside()` 不收 cite，所以 cite 掛在相鄰的 `p`。第 2 回驗收的 SHPR3 說明區分 `0xe0`（PendSV，本回）與 `0x20`（SysTick，第 3 回）。可讀性：第 2、4、5 回驗收改 `<ol>`；與 GDB aside 重複的 `proof` 縮成數值；第 1 回 §3 重複的 GDB aside 刪除（proof 已含指令與值）；TLS、MULTIQ 首次出現加白話；第 1 回 §1 的 ARM 約定從 `problem` 移到正文；第 4 回 §4 `offset_prio` 換算改 deep aside，cite 移到該節 `conclude`。審閱提到的第 2 回 §1、第 3 回 §5 細節原本就在 deep aside，未改。`check.js` 0 fail 0 warn；第 2 回驗收、第 4 回 §6 已截圖目視。
Update 2026-12-04（4）: Ch3 第 2 回 §2.4 補齊脈絡：在開頭明確點出「`BASEPRI=0x20` 只是架門檻、數字越小越優先、復位值 0 會穿過去」，並在表後正面回答「此時 `ISER=0` 仍要先改優先級的兩個原因（後續驅動開 ISER 與系統運行後 `irq_lock()` 用 `__set_BASEPRI_MAX(_EXC_IRQ_DEFAULT_PRIO)`，附 `asm_inline_gcc.h` cite）」。另在 Ch3 §1.3 與 §2.4 aside 補上「`BASEPRI=0` 在 Cortex-M 硬體上是關閉遮罩（全部放行），且優先級 0 留給 fault 與 SVC」。`build.js` 與 `check.js` 5 頁 0 fail 0 warn。
