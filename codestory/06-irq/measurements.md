# Ch6 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

- Fact: `B8`（`build-isr`）實測值：`_vector_table`=0x0（VTOR=0），`_irq_vector_table`=0x40（0xac B，43 格），第 0–40 格是 `_isr_wrapper`|1=0x10dd，第 41 格 0x1ed（isr2）、第 42 格 0x219（isr1）。`_sw_isr_table`=0x2000003c（RAM，0x158=344 B，LMA 0x56c4；`DYNAMIC_INTERRUPTS` select `SRAM_SW_ISR_TABLE`），復位時全 0，main 時第 39 格 {0xca55e77e, 0x125 isr4}、第 40 格 {0xb01dface, 0x101 isr3}、其他 {0, 0x34e1 z_irq_spurious}；`sizeof(struct _isr_table_entry)`=8。pre0 `.intList`（VMA 0xffff8000，0x48 B）：表頭 {43, 0}，紀錄 {39,0,0x125,0xca55e77e}、{40,0,0x101,0xb01dface}、{41,1,0x1ed,0}、{42,1,0x219,0}；final ELF 沒有 `.intList`；pre0 與 final 的表格與 ISR 位址相同。觸發順序與 IPSR：isr1 0x3a(58)、isr2 0x39(57)、isr3 0x38(56,r0=0xb01dface)、isr4 0x37(55,r0=0xca55e77e)，再來 dynamic 的 0x36、0x35。isr1 時 LR=0xfffffffd、bt 無 `_isr_wrapper`；isr4 bt 有 `_isr_wrapper`（返回位址 0x10f3）。isr2 回傳 1 → `z_arm_exc_exit` 時 cache=current=0x20000250，不設 PendSV。NVIC：main 時 ISER1=0、IPR[39..42]=0x20；isr1 時 ISER1=0x400；isr4 時 ISER1=0x780、IPR[39,40]=0x40、IPR[41,42]=0x20。`_isr_wrapper` 編成 10 條指令（0x10dc–0x10f6），其中 3 次 load：literal pool 取表頭、`_sw_isr_table` 的 arg 和 isr。
  Scope: Ch6 第 1–5 回
  Evidence: 2026-12-05 GDB（scratchpad c6a/c6b/c6c.gdb，暫存）、nm、objdump -s -j .intList。

- Fact: `B9`（`build-work`）實測值：呼叫 `k_work_submit` 的是 thread_a（0x200000d0，prio 7，在 `run_tracing_workload`）。`demo_work`=0x20000008，送出前 {next 0, handler 0xed, queue 0, flags 0}；`k_sys_work_q`=0x20000498（thread 嵌在開頭，thread_id=0x20000498），prio -1，送出前 thread_state=0x2（pending，pended_on=notifyq 0x2000055c），pending 空、flags=0x1（STARTED）。handler 中：current=sysworkq、IPSR=0、demo_work flags=0x1（RUNNING）、queue=0x20000498、pending 空、queue flags=0x3（STARTED|BUSY）；bt `z_thread_entry` → `work_queue_main`（work.c:754）→ handler。`k_work_submit` 回傳 1，返回時 flags=0、current=thread_a。work.c:390（`z_reschedule` 之前）：demo_work flags=0x4（QUEUED）、queue=0x20000498、pending head=tail=0x20000008、sysworkq thread_state=0x80、pended_on=0、cache=0x20000498、current=0x200000d0。`k_sem_take` 返回後（main.c:100）：flags=0、queue 仍 0x20000498、sysworkq thread_state=0x2、pended_on=0x2000055c。`struct k_work_q` 偏移：thread_id +184、pending +188、notifyq +196、flags +212；`_kernel` cpus[0].current +8、ready_q.cache +20。`sizeof(struct k_work)`=16、`struct k_work_q`=216。
  Scope: Ch6 第 6 回、Ch6 code-walkthrough
  Evidence: 2026-12-05 GDB（scratchpad c6w/c6w2.gdb，暫存）。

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

### 2026-12-05: Ch6 回目表（6 回）並改用 `B8`、`B9`

Status: Accepted（使用者以 `/goal 繼續做 ch06` 要求不停下，視為採用）
Context: `B1` 的 `_sw_isr_table` 43 格全是 `z_irq_spurious`（`build/zephyr/isr_tables.c`），沒有 `IRQ_CONNECT`；`work.c` 符號不在 `nm`（`system_work_q.c` 註解寫 pay-per-use linkage）。B1 無法實測 Ch6 任何主題。
Decision: 第 1–5 回用 `B8`（`build-isr`，`tests/arch/common/gen_isr_table`）：第 39、40 格是 `IRQ_CONNECT`（arg `0xca55e77e`、`0xb01dface`），第 41、42 格是 direct ISR。第 6 回用 `B9`（`build-work`，`samples/subsys/tracing/basic`，`CONFIG_TRACING=n`、`CONFIG_SEMIHOST=n`），main 呼叫 `k_work_submit(&demo_work)`。已加進 `SPEC.md` §2。
Verification: 2026-12-05 兩者 build 成功；`B8` QEMU 輸出 `SUITE PASS ... pass = 3, fail = 0`；`B9` QEMU 開機並輪流印出 thread_a/thread_b；`B9` nm 有 `k_sys_work_q`、`work_queue_main`、`k_work_submit`、`demo_work_handler`。開 tracing 的 `B9` 會讓 `work.c` 多 44 個 `SYS_PORT_TRACING` hook，所以關掉。
