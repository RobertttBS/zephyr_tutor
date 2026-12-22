# Ch1 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

- Fact: `B7` 實測值：`thread_a_sem`=0x20000040、`thread_b_sem`=0x20000050（`k_sem_area` 0x20 B，LMA 0x2e44）；`_k_thread_obj_thread_b`=0x20000060、`thread_a_data`=0x20000100、`z_idle_threads`=0x200001b0、`z_main_thread`=0x20000250、`_kernel`=0x200003dc；堆疊 thread_b 0x20000518、thread_a 0x20000918、interrupt 0x20000d18（2048）、idle 0x20001518（256）、main 0x20001618（1024）；`_end`=0x20001a18（RAM 6680 B）。`sizeof(struct k_thread)`=160（`THREAD_NAME=y`）、`struct k_sem`=16、`_static_thread_data`=48（@0x27a0）。thread_b 狀態 0x0→0x4（`z_setup_new_thread`）→0x80（`k_wakeup`）；thread_a 建立後 0x4、`k_thread_start` 後 0x80。`z_malloc_heap.heap`=0x20001a18、`z_malloc_heap_end`=0x20010000，`malloc` 被 GC；`k_malloc`、`k_heap_alloc`、`k_thread_stack_alloc` 不在 nm；`-DK_HEAP_MEM_POOL_SIZE=0`。thread_a 第一次 `k_sem_take`：count 1→0、回傳 0。
  Scope: Ch1
  Evidence: 2026-12-04 GDB（腳本在 scratchpad 的 g1/g2/g3.gdb，暫存）、`nm -S -n`、`objdump -h`、`.map`。

### 2026-12-04: Ch1 改用新 build `B7`，回目表 5 回

Status: Accepted（使用者以 `/goal 完成 ch01` 指示完成整章，所以回目表未另外等確認；沿用 Ch4 先例）
Context: OUTLINE 指定 Ch1 用 `B1`，但 hello_world 沒有任何 `K_SEM_DEFINE`、`K_THREAD_DEFINE`（`_static_thread_data_area` 大小 0）。
Decision: 新增 `B7`（`build-sync`，`qemu_cortex_m3` + `samples/synchronization`），加進 `SPEC.md` §2；OUTLINE Ch1 標 ⚠ 修正 2。`B1` 只當空清單對照。回目表：1 一個映像、2 K_SEM_DEFINE、3 iterable section、4 K_THREAD_DEFINE、5 預設靜態配置（大完結）。
Reason: 例子必須讓主要說法在原始碼上成立（code-story style「Prefer an example whose code makes the main claim literally true」）。
Impact: OUTLINE ⚠ 修正 1 補充 libc `malloc_prepare` 仍會準備 heap。CW 頁只做 intro + overview（Ch1 沒標 detail），overview 留 1 個 pending drill `linker.html`（VMA/LMA）。codeviz 的編譯期、連結期連線用 `signal` kind，因為沒有「工具產生輸出」的 kind。
Verification: `build.js codestory/01-overview` 5 頁 0 fail 0 warn；`code-walkthrough build.js codeviz/01-overview` ok。

- Date: 2026-12-04
  Outcome: Ch1 依外部審查修正。錯誤：`k_sem` iterable section 的用途改為「核心物件追蹤框架（`CONFIG_OBJ_CORE_SEM`，`sem.c` 的 `K_OBJ_TYPE_DEFINE` → 開機時 `obj_core_init_all` 走訪）」，不是使用者模式（`gen_kobject_list.py` 掃 DWARF，不靠這一排）；overview 的 `main.use` 移到 ④ 執行期；intro 名詞表「等不到」→「拿不到」；2 處開放列舉。補充：2 個 `cite`（`kernel.h` 的 `k_sem_take`、`k_thread_start`）、.o 順序與原始碼相反、`_##secname` 前導底線、`nm` 把 `noinit` 也標 `B`（清 0 範圍只到 `__bss_end` 0x20000514）、`thread_state` 位元白話、SVC/MMU/MPU 白話、RAM 圖標題；overview 的 RAM 格子改成「0（復位時）」→「已複製」，並說明 struct 方框在編譯期是初值樣板。
  Verification: code-story `check.js` 5 頁 0 fail 0 warn；codeviz build ok。overview 第 7、8、9 步 headless Chrome 截圖目視。`B7` `.config` 第 554 行 `# CONFIG_OBJ_CORE is not set` 已讀。

- Date: 2026-12-04
  Outcome: Ch1 完成。code-story 5 回（`codestory/01-overview/`，約 10–16 分鐘/回）；code-walkthrough `codeviz/01-overview/` intro（8 步 concept）+ overview（11 步 narr）。README 加 Ch1 列。
  Verification: `check.js` 5 頁 0 fail 0 warn；每回至少 2 節 headless Chrome 截圖目視（修了截斷標籤：ch01 記憶體圖與流程圖、ch04 流程圖、ch05 大完結流程圖；codeviz RAM/flash 欄位值重疊）。所有 proof 值為本 session GDB/nm/objdump 實測。`?main` 只抽查第 5 回 §2（讀得通），其他頁未逐頁目視。

- Date: 2026-12-22
  Outcome: 第 3、5 回的「未確認」改成量到的結果。
  Verification: `verify/ch01-flash`：`rwatch` 0x2e44 起 32 B，第一次在 `arch_data_copy` 的 `memcpy` 觸發；從 `z_cstart` 到第 20 次 `k_sem_take` 沒有再觸發。`verify/ch01-heap`：heap 58856 B 先填 0xAA，`sys_heap_init` 返回後有 76 B 不同：+0 4 B（chunk 0 標頭，9 個單位、使用中）、+8 60 B（end_chunk=7356、avail_buckets=0x1000、buckets[13]，最後一格=9）、+72 8 B（chunk 9 標頭 7347 個單位，前後指標都指向自己）、+58848 4 B（結尾標記）。
