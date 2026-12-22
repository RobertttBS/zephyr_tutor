# Ch5 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

- 2026-12-05 Ch5 審查修正（已驗證：build/check 通過，第 1、2、5、6 回改動段落已截圖抽查）：
  - P1：ch02 `should_preempt` 與 ch06 `slice_reset`、`z_time_slice` 的 skip 範圍；ch06 `bt` 圖 `z_time_slice` depth 3；「六塊」；`ctz.html` 改成每行 C 一個子函式（addApp/addBit/addCi、remDeq/remClr/bestIndex），第 2–4、8–11 步的狀態逐步變化；notes「前 15 步」。
  - P2：「優先級數值 ≥ 0」、z_time_slice 補重設的原因（`sched.c:89` 只在 `thread != _current` 重設）、layout 標明偏移從 `_kernel` 起算、remove 任何一格變空都重算、`0xff00` 以 main 為例、「三個部分」。
  - 補強：第 1 回 §4 加 5 種 `preempt` 狀態表（2 列標「推算」）與二補數一句；第 5 回 §2 加 rbit 前後位元圖；首次出現的 O(1)/O(N)/O(log N)、little endian、`unlikely`、IPI 補白話。
  - 跳過：「讓 thread_b 跑 k_busy_wait 觀察自然輪轉」的延伸實驗提示，因為沒有實測，不寫進正文。
  - 工具：`~/.claude/skills/code-story/scripts/story-lib.js` 的 skip 結尾改成「從起點往後第一個符合的行」（備份在 `~/.claude/backups/2026-12-05-story-skip-end/`），所以 `*/`、`}` 可以當 skip 結尾。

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

### 2026-12-05: Ch5 code-walkthrough

Status: Accepted
Decision: `codeviz/05-sched/`：intro（11 步 concept）、overview（11 步 narr，B7 正常執行從開機到 idle，數值為 GDB 實測）、`ctz.html`（OUTLINE 標的 detail 頁，17 步 run：JS port 執行 z_priq_mq_add/remove/best_queue_index/best 與逐位元 rbit/clz，第 ⑤ 階段是假想 prio −3 執行緒的換輸入）。只自動做 1 個 detail 頁（上限 2），overview 的 4 個 drill 都落在 `ctz.html`。
Verification: code-walkthrough build.js：3 頁 ok；overview、ctz、intro 各截圖 1 步目視。
