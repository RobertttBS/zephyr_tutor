# 跨章的審查與修正紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

### 2026-12-05: 依外部審查（Ch1–Ch4 review report）修正事實與渲染錯誤

Status: Accepted（使用者要求「合理的就修」）
Decision: 審查報告第一優先 12 項，逐項對原始碼、`.config`、`nm`、GDB 核對後修 10 項：Ch1 `#ifdef CONFIG_USERSPACE` 文案改成「不會被編譯」並說明頁面沒灰掉的原因（`.config` 沒列這個符號，產生器判為未知）；Ch1 第 2 回 `BUILD_ASSERT` 片段補 `end:`；Ch1 第 5 回「十幾個」改「33 個」（`nm -S -n build-sync/zephyr/zephyr.elf` 在 0x20000000–0x20000511 有 41 個有大小符號，扣表內 8 個；報告寫 32 不對）；Ch2 總圖 `edt.pickle` 邊改連 `kres`；Ch3 第 4 回 `fin` 狀態 1 補 PSP；Ch3 第 5 回 `_end` 寫全名；Ch3 第 2 回 GDB 改斷 `z_dummy_thread_init`；Ch3 codeviz 步驟 14 更新 `ram.mstk`；Ch4 第 1 回 aside 刪掉不在畫面上的 `CONFIG_SMP`/`CONFIG_SCHED_CPU_MASK`；Ch4 codeviz 步驟 1–4 暫存器值改成實測值；`hwsf.size` 行號 45→46。
Skipped: 「`linker.html` 未建立」不是錯誤，是 gen-lib 的 pending drill 功能（已在 Open TODOs）。
Evidence（2026-12-05 GDB，`B1`）: `z_dummy_thread_init` 入口 MSP=0x20000b58、PSP=0x20000b30；`z_impl_k_thread_abort` 第一行 BASEPRI=0、PSP=0x20001040、r4=0x2000104c、r5=0xd05、r9=8；`halt_thread` 時 BASEPRI=0x20（`z_thread_abort` 的 `z_sched_spinlock_lock`，`kernel/thread.c:1774`）；`arch_swap` 第一行 PSP=0x20001018。
Not done: 報告第二部分（P2 精確度）與第三部分（新手可讀性補強）未處理，列在 Open TODOs。
Update 2026-12-05（2）: 依使用者選擇補 4 個高槓桿新手段落（SPEC §4 新手可讀性規則）：Ch1 series intro 加「讀前地圖」表（MCU flash/RAM、.obj→.a→.elf、執行緒與堆疊、靜態與 heap；flash 256 KB/RAM 64 KB 取自 `lm3s6965.dtsi`），並把 5 處對 Ch3/Ch4 的過去式回引改成「會細講」；Ch2 intro 加 DTS vs Kconfig 分工表，第 2 回 §1 補 `&` 不是取址，第 3 回 §4 加 `##` 不先展開參數的範例表（`arm-zephyr-eabi-gcc -E -P` 實跑：`CAT(ID,_bar)`→`ID_bar`、`XCAT(ID,_bar)`→`42`）；Ch3 第 4 回 §3 加例外存檔/讀檔 4 步表，§5 補 idle 與之後的執行緒會用到 iframe；Ch4 第 5 回 EXC_RETURN 改成主線「返回票」說明＋位元表（`exception.h` 註解），第 6 回 §1 加 PENDSVCLR 4 時刻表（②④ 標明為原始碼註解描述的情況，B1 未觀察到）。`check.js` 4 章 0 fail 0 warn；新增的 6 處已用 headless Chrome 截圖目視。

- 2026-12-09 Ch1–Ch6 全教材圖例與說明流暢度優化（已驗證：6 章 `codestory` `check.js` 共 34 頁 0 fail 0 warn，6 章 `codeviz` 共 14 頁 `build: ok`，並以幾何稽核腳本與 headless Chrome 截圖逐章目視確認 0 截斷、0 重疊）：
  - `codestory` 流程圖座標與互動：將 Ch1–Ch6 全部 23 張 `flow` 圖（含 6 個 `series.json#map`）從 1-based `col`/`row` 改為 0-based（`story.template.html` 的 `drawFlow` 以 `max + 1` 計算欄列數），消除左／上空白欄列並放大節點寬度，解決全部長標籤截斷；補齊 Ch1–Ch6 所有缺漏的圖例 `caption` 讀圖提示與正文 `data-ref` 互動高亮。
  - `codeviz` 視覺與視窗優化：Ch1 拆開 `K_SEM_DEFINE` 與 `linker-defs.h` 兩個 120 行程式碼視窗為 4–7 行精準函式並加寬 `obj`/`ram`/`sem`；Ch2 加寬 `dtsi`/`board`/`node`/`hdr`/`cfg` 並精簡重複欄位名；Ch3 加寬 `ram`、內縮 `runlvl` 讓 `[函式呼叫]` 膠囊避開方框；Ch4 加寬中右欄走廊與 `mth`/`ith`，並將圖上 `r4–r11`/`r0–r3` 改為精簡摘要（完整值保留在下方 `regs` 面板）；Ch5 拉開中右欄走廊至 2.2 欄並加高 `z_priq_mq_add` 讓 `a-q16`/`a-q`/`a-bm` 成為平行直達水平箭頭，補上 `ctz.html` 的 `kern.cur` 寫入高亮並把第 17 步連線縮為 2 條；Ch6 拆開 `w-wk`（`叫醒 sysworkq`）與 `w-sw`（`PendSV 換人`），拉開 `sch` 與 `kern` 間距使 `[CPU 寫 RAM · 寫 cache]` 不再蓋住 `_kernel` 標題列，並補註第 7 步 `work_lock` 內填旗標的時序。
  - 新手心智模型與行文流暢度：新增 Ch1 VMA/LMA「出廠備份格 vs 開機工作桌」對照與 `K_SEM_DEFINE` vs `K_THREAD_DEFINE` 對照表、Ch2 Kconfig「天花板／基本盤／往上拉」三層心智模型、Ch3 四階段 MSP/PSP 交棒預告表與 Thumb 最低位元 3 情境表、Ch4 PendSV 的 MSP/PSP 分工表與首次啟動 vs 睡眠喚醒雙路徑 `bx lr` 對照表、Ch5 排程器四角色分工表與優先級→格號→低位元銜接句；補齊 Ch1–Ch6 首見術語白話與未反灰 `#if` 說明，並清除正文中殘留的開放列舉詞。

- Date: 2026-12-04
  Outcome: 執行 `git init`。寫好 `OUTLINE.md`、`SPEC.md`、`CLAUDE.md`。安裝 continuity ledger。
  Verification: OUTLINE 和 SPEC 引用的 74 個路徑，在 `~/zephyrproject` 底下全部存在（已用腳本逐一檢查）。

- Date: 2026-12-04
  Outcome: code-walkthrough 的 `project({encoding})` 必須用預設 latin1；設成 utf8 時，含非 ASCII 註解的行（thread.c 的 `don’t`）會被 check.js 判為 stale。

### 2026-12-25: 題庫審題時發現的教材錯誤（已修正）

出題和審題時對照原始碼記下的，格式是「章/回 節」。2026-12-25 逐條對照原始碼、`.config`、反組譯或 GDB 確認後全部修正，沒有不成立的條目；同章其他頁、圖解頁和題庫的相同說法一起改了。下面保留修正前的問題描述，行號是修正前的。新增的量測：`verify/ch04-overflow`、`verify/ch12-basepri`。

- 01/01 §2 圖說「同一份 main.c 在 Ch10 會變成什麼」：沒有使用者執行緒就不走 svc（ch01-one-image.js:82）；01/02 §2 BUILD_ASSERT「退回 common.h 的寫法」對 GCC 不成立，會變成空的（ch02-sem-define.js:101）
- 01/02 §3「一般全域變數放進 .data」：B7 有 -fdata-sections，.o 裡是 .data.<名稱>
- 01/05 §1 補充：z_interrupt_stacks 實際定義在 zephyr/kernel/init.c:137，不是架構程式
- 01/05 §2 kheap.c：不是被 --gc-sections 丟掉，是一開始就沒從 libkernel.a 取出（B7 zephyr.map 無 kheap.c.obj）
- 01/05 §2 表格 mempool.c 列：k_free 有編譯（mempool.c:58 在 #if 之前），只是沒進映像
- 01/05 §2（ch05-static-by-default.js:84）系統 heap 大小「加總」：實際是各 ADD_SIZE_* 加總後與 CONFIG_HEAP_MEM_POOL_SIZE 取較大值（kernel/CMakeLists.txt:150-172）
- 02/01 §3 補充（ch01-west-to-cmake.js:145）B1 不是走「專案在 repo 裡」那條路，west 先設 ZEPHYR_BASE（實跑 log 證實）；02/02 §5（ch02-devicetree-merge.js:262、266）「後面的步驟都讀 edt.pickle」漏了 dtc（dts.cmake:330）
- 02/03 §2（ch03-dt-macros.js:69）「沒有 binding 的值不會產生巨集」太絕對：標準屬性會產生（edtlib.py:1881-1887）；圖說（:82）status 另有字串版
- 02/04 §1「B1 只有前兩項有東西」：依同節圖，有東西的是 [0] defconfig 和 [2] prj.conf
- 02/04 §2 進階（ch04-kconfig-merge.js:101）MD5 比對漏了 devicetree 與 Kconfig 檔（kconfig.cmake:397-419）
- 02/06 §4（ch06-two-headers.js:143）「等 FIFO 有空位」應為「等 FIFO 全空」（uart_stellaris.c:253 TXFE）；§5（:186）「最終映像裡沒有 Kconfig」：zephyr.elf 符號表有 284 個 CONFIG_*
- 03/01 §3「BASEPRI=0x20 後一般中斷都進不來」：復位後 IRQ 優先級都是 0，擋不住，與 3-2 §4 矛盾；03/02 §3「要在進入 C 之前」：arch_bss_zero 本身是 C 函式
- 03/02 §6 SHPR3「0xff 只保留高 3 位」：實際是左移 5 位（core_cm3.h:1742-1753）；03/01 §2「省電喚醒也一樣」與 reset.S 註解不符
- 03/03 §5〔3〕「裝置項目都排在 SYS_INIT 前面」：沒有 devicetree 節點的裝置 sub_prio 也是 0（device.h:1292-1294）
- 03/04 §5 圖說 PSP「指向結尾」實際低 16 B；「程式開頭的 CONFIG_INSTRUMENT_THREAD_SWITCHING」位置不對
- 03/05 §2〔3〕ALLOCATE_HEAP_AT_STARTUP：需 CONFIG_MMU 才定義，B1 走 #else（malloc.c:40-42、221；ch05-bg-to-main-recap.js:77）；§5〔1〕「每個方框都是函式」不精確
- 04/01 §1「同一時間只會在一個佇列上」和 §2 timeout 佇列矛盾（timeout 是另一個節點）
- 04/01 §5「這樣的結構在 B1 有兩份」：還有 _thread_dummy，共三份（sched.c:42；ch01-thread-struct.js:193）
- 04/02 §5 idle thread_state「一直是 0」和同節表格 0x04 矛盾
- 04/03 §3〔4〕、§5：把 fill_init_stack 說成溢位檢查，它只量用量；§5〔7〕「跳往偶數 0x0 時觸發錯誤」不精確（Thumb 狀態取自 xPSR；QEMU 實測先從 0 正常執行一次）
- 04/03 §5「main 用超過 1024 B」：頂端 16 B 是 TLS，函式呼叫超過 1008 B 就越界
- 04/05 §4 圖說（ch05-pendsv-save.js:178）callee_saved.psp 是「唯一的連結」：k_thread.tls 也指進同一塊堆疊
- 04/06 §3 進階「這時 r4–r11 和 PSP 還是 main 的值」：r4、r6、r7 已被 PendSV 當暫存用（swap_helper.S:146、148、183）
- 05/02 §4「睡覺、等待、結束」讓第 ② 條成立：實際傳進 update_cache 的都是 1，走第 ① 條（sched.c:138、:268、:674）；表格結果仍正確
- 05/03 §3 進階：「樹變空時歸零幾乎不會碰到」不對，註解只說重新編號那件事；歸零常發生（priority_q.h z_priq_rb_remove；ch03-runq-choice.js:105）
- 05/04 §3 進階「runq_add 用 __ASSERT 擋掉 idle」：B7 沒開 ASSERT，真正原因是 idle 沒呼叫 z_ready_thread（ch04-mq-add-remove.js:105）
- 05/05 §3 程式碼下方的註（ch05-mq-best.js:101）：兩個分支說反了。實際是 `#ifdef CONFIG_SMP` 每次重算，`#else` 讀快取；「B7 讀快取」的結論正確（priority_q.h:358-362）
- 05/06 §1 slice_ticks 是「最多」連續跑的 tick 數：timeout 多加 1 tick，可能跑 2–3 tick（由原始碼推得）
- 06/02 §2 目標句（ch02-irq-connect.js:57）「每呼叫一次」應為「原始碼裡每寫一行」
- 06/02 §2「每呼叫一次 IRQ_CONNECT…放一筆」易誤解，應說「每寫一行」；「名字不能重複」的理由在 { } 作用域內不成立（未編譯驗證）
- 06/03 §3「兩個驅動登記同一號時要報錯」：只有 swt 分支會報；兩筆 direct 同號會默默蓋掉（gen_isr_tables_parser_carrays.py:152，讀碼得出）
- 06/05 §3（ch05-direct-isr.js:102）「只是另一個名字：」冒號後接的是 isr2，不是別名宣告
- 06/06 §5 圖說「前四格」應為前五格；§4 ret=1 未提 2 的情況
- 07-sync/02 §2 表格標題「前幾條指令」漏了 push（objdump）
- 07-sync/02 §4 K_SPINLOCK「離開時自動解鎖」漏了 break/goto/return 不解鎖的例外（spinlock.h）
- 07-sync/03 §2「計時器在第 10 ms 到期、晚 30 ms」：timeout.c 多加 1 tick，實際 10–20 ms、晚 20–30 ms（ch03-sched-lock.js:70、series.json:142）
- 07-sync/05 §3【結果】「單核時中斷從頭到尾都關著」和同節表格④矛盾（ch05-pend-curr.js:108、series.json:187）
- 08/02 §5「放開的人一定是拿的人」就用 mutex：說法太寬，與 8-1 §1 DMA 例子衝突（建議補「而且一次只能一個人」）
- 08/03 §3〔7〕「上面的實測裡 high 等的時間大約就是 low 剩下的工作」：前文只有 semaphore 160 ms；應補 mutex 實測 30～40 ms（ch03-priority-boost.js:71）
- 08/09 §3 實測 used=0 和表格 used=3 指不同的 used，未註明
- 08/09 §4 表格「read，緩衝區空了 → -EPIPE」漏：睡著時已收到一部分的讀方被 close 叫醒，回傳已收到數量（pipe.c rc = buf.used ? …）
- 09/03 §1〔3〕「所有管理資料」：每段大小與旗標在各 chunk 表頭
- 09/05 §2〔4〕「沒有人會再讀它」和 §3〔4〕重複歸還會讀到舊表頭矛盾，應加「正常使用時」
- 10/05 §3 問題與先猜一題：把 void 當成中止的理由；k_sem_take 回傳 int 也一樣 K_OOPS（kernel/sem.c:205-209）
- 11/04 §3「剛通報完，沒有已經走掉的格數」：回呼超過 1 tick 時不成立
- 11/05 §3〔2〕「還沒到期過（次數 0）」不精確：應為「上次讀取之後還沒到期過」（ch05-callback.js:95）
- 12/01 §2〔5〕毫秒除以 10 漏無條件進位（clock.h:127、133）；12/02 §1〔2〕min-residency-us 也包含進入時間
- 12/02 §2「拿 C 行（睡 300 ms）走一次」沒說明 C 行是 nap("C", 300)
- 12/04 §2〔6〕〔8〕「BASEPRI 擋住的中斷則叫不醒」：真實硬體成立；QEMU 實測照樣醒，正文沒說明
- 12/05 §2「usage 的修改都包在一把全域 spinlock 裡」：pm_device_runtime_enable（device_runtime.c:602）沒拿鎖；ISR-safe 裝置用 pm->lock
- 12/05 §2「只有 usage 0→1 的 get 會呼叫恢復」：第 6 回撤銷預約是例外
- 12/06 §4 兩套機制「各自獨立」和 §3（put_async 的 timeout 影響 idle）不一致
- 13/02 §2 state「三者都在編譯時填好值」：Z_DEVICE_STATE_DEFINE 沒給初值（device.h:1091-1093）；§3「數字小的排前面」其實是字串排序（linker-defs.h:71-74）
- 13/04 §3「linker 比的是字串」漏了優先級位數不同時位數少的先排（9 在 10 前；ld 實測）；13/03 §2「baud rate 可能在執行中被改」：這個 driver 只讀不改（uart_stellaris.c:228、581）
- 13/05 §4【結果】「say() 的程式碼沒有任何分支」：main.c:67 的 while 也是分支，應說「沒有判斷是哪一種 driver」
- 13/05 §5「它走完整張裝置表比名字」：device.c:101-105 找到就 return（ch05-one-api.js:144）
- 14/01 §1「確認兩個 CPU 真的同時在跑」：hello_loop 是輪流印，證明不了同時
- 14/03 §4「不會換人，也就不會放鎖」：irq_unlock 會減層數，單層時 global_lock 會被清掉（sched.c:474；ch03-global-lock.js:128；GDB 已實測：global_lock 1→0，執行者不變）
- 14/05 §5「它的暫存器一個都還沒存」：進中斷時 x0–x18、lr 已存（vector_table.S），還沒存的是 x19 之後
- 15/01 §1【結果】「有 ENTER 和 EXIT 兩個巨集；take、init、reset 也有」：init/reset 用的是單一 SYS_PORT_TRACING_OBJ_FUNC（sem.c:73,81,195）
- 15/02 §3（ch02-hook-on.js:76）「一次 give 一共經過兩個函式呼叫」只算進入點，實際共 4 個；15/01 §1（ch01-hook-off.js:33）init、reset 只有單一追蹤點（sem.c:73、81、195）
- 15/02 §3「一次 give 一共經過兩個函式呼叫」：只算進入點，離開點另有 exit 和 _user（tracing_user.c:891-894）
- 15/03 §1「它和上面的塗料不同」：這句之前沒提過塗料
- 15/03 §3〔5〕中斷處理程式「沒有東西可以單獨丟掉」：只靠 __ASSERT 擋，沒開時仍會 k_thread_abort（kernel/fatal.c，讀碼得出）
