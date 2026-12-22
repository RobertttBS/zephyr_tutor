# Ch3 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

- Fact: `B1` 開機堆疊位址：`z_interrupt_stacks`=0x20000358（2048 B）、`z_idle_stacks`=0x20000b58（256 B）、`z_main_stack`=0x20000c58（1024 B）。復位時 MSP=0x20001058；進 `z_prep_c` 時 PSP=0x20000b58、CONTROL=2、BASEPRI=0x20；`arch_kernel_init` 後 MSP=0x20000b58；VTOR=0。
  Scope: Ch3
  Evidence: 2026-12-04 GDB 讀值。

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
  Outcome: Ch3 審查修正 9 項：ch02 表 `exc` caption 改「第三欄」；ch05 表 `stk` 標題改「兩塊堆疊」、全景圖 `bx` 改 `bx z_thread_entry`、「9 個方框」限定到 `main()`；ch04 補 `z_arm_tls_ptr` 一句；ch03 補 `z_device_state_init` 在 `B1` 被編譯掉；intro 中間欄改 7 個方框、`drv` 改「右中」；layout 新增 `cs-scb`（MMIO 寫 SHPR3/SHCSR），overview `akinit.exc` 改用它；overview PRE_KERNEL_2 更新 `scb.SHPR3`=0x20e00000，`bg.post` 加 `rl-drv`；4 處「等」改為完整列舉。
  Verification: `B1` .config 有 `THREAD_LOCAL_STORAGE=y`、無 `USERSPACE`；objdump `arch_switch_to_main_thread` 0x784–0x78a 寫 tls 指標，`z_cstart` 無 `z_device_state_init` 呼叫；`arch_bss_zero` 的 5 段 `#if` 與 reset.S 的 3 種情況已對原始碼。code-story build + check.js 5 頁 0 fail 0 warn；code-walkthrough build ok；`cs-scb` 在 SVG 是獨立連線（y=210，`cs-core` 在 y=174）。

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
