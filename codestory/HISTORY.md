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
