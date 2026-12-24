# Zephyr 核心導讀 — Outline

- 原始碼版本：Zephyr 4.5.99，commit `f6d6c71e94a`。
- 路徑都相對於 source root `~/zephyrproject`（見 `SPEC.md` §1）。
- Build ID（`B1`…）定義在 `SPEC.md` §2。
- 「CW 候選」是指適合另外用 code-walkthrough 做成逐步頁面的流程。每章的 code-story 完成之後，自動做這些流程的 overview 頁。
- 標「（detail 頁）」的 CW 候選，也會自動做 detail 頁。規則見 `SPEC.md` §3。
- 標記「⚠ 修正」的項目跟原始草稿不同，原因在同一行說明。

## 第一部：系統架構與編譯期魔法

### Ch1 系統總覽與核心哲學 — `B7`（`B1` 只當對照）
- 問題：Zephyr 的核心物件為什麼在編譯期就決定好了？
- 內容：
  - 單一平坦位址空間。
  - 預設靜態配置。
  - 跟 Linux `fork()`/`exec()` 的差別。
  - nano/microkernel 合併的歷史只放在前言，不寫成一回，因為現在的原始碼裡沒有對應的 code。
- ⚠ 修正：原稿寫「零動態配置」，改成「預設靜態配置」，因為 `zephyr/kernel/kheap.c` 和 `zephyr/kernel/dynamic.c` 都存在。另外，`B7` 開機時 libc 的 `malloc_prepare` 仍會把剩餘 RAM（`0x20001a18`–`0x20010000`）初始化成 `z_malloc_heap`，只是沒有人呼叫 `malloc`，所以 `malloc` 本體被連結器丟掉（`zephyr/lib/libc/common/source/stdlib/malloc.c`）。
- ⚠ 修正 2：`B1`（hello_world）沒有任何 `K_SEM_DEFINE` 或 `K_THREAD_DEFINE`，`_static_thread_data_area` 大小是 0。所以 Ch1 改用 `B7`（`samples/synchronization`：2 個 `K_SEM_DEFINE`、1 個 `K_THREAD_DEFINE`、1 個 `k_thread_create`）。
- 主角：`K_THREAD_DEFINE`、`K_SEM_DEFINE` 怎麼展開成 iterable section。
- 檔案：
  - `zephyr/include/zephyr/kernel.h`
  - `zephyr/include/zephyr/sys/iterable_sections.h`
  - `build-sync/zephyr/zephyr.map`
- CW 候選：一個 `K_SEM_DEFINE` 從巨集一路到 `.map` 裡的位址。

### Ch2 建置系統與組態引擎 — `B1`
- 問題：`west build` 怎麼把 Kconfig 和 DTS 變成 `autoconf.h` 和 `devicetree_generated.h`？
- 內容：
  - `west` → CMake 的流程。
  - Kconfig 的階層與符號解析。
  - `edtlib` → `gen_defines.py` → `DT_*` 巨集的零執行期開銷。
- 檔案：
  - `zephyr/scripts/west_commands/build.py`
  - `zephyr/cmake/modules/kconfig.cmake`
  - `zephyr/scripts/kconfig/kconfig.py`
  - `zephyr/cmake/modules/dts.cmake`
  - `zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py`
  - `zephyr/scripts/dts/gen_defines.py`
  - `build/zephyr/include/generated/zephyr/autoconf.h`
  - `build/zephyr/include/generated/zephyr/devicetree_generated.h`
- ⚠ 修正：CMake 實際執行順序是 DTS 先、Kconfig 後（`zephyr/cmake/modules/zephyr_default.cmake` 的模組清單 `dts` 在 `kconfig` 前），因為 Kconfig 的 `DT_HAS_*` 和 `SRAM_SIZE` 等預設值要讀 `edt.pickle`（`zephyr/scripts/kconfig/kconfigfunctions.py`）。所以系列順序是 DTS（第 2、3 回）再 Kconfig（第 4、5 回）。
- ⚠ 修正 2：`B1` 的 UART0 節點路徑是 `/soc/uart@4000c000`（`zephyr/dts/arm/ti/lm3s6965.dtsi:62`），巨集前綴是 `DT_N_S_soc_S_uart_4000c000`，不是 `serial@`。
- CW 候選：一個 DTS node（UART0）從 `.dts` 一路變成 `DT_*` 巨集。

### Ch3 系統啟動與初始化流水線 — `B1`（試做章）
- 問題：從 Reset Vector 到 `main()` 依序執行了哪些步驟？
- 內容：
  - `reset.S` → `z_prep_c` → `z_cstart` → `bg_thread_main` → `main`。
  - `SYS_INIT` 的各個等級。
- ⚠ 修正：linker section 名稱是 `.z_init_<level>_P_<prio>_SUB_<sub>_`（`zephyr/include/zephyr/init.h:121`），不是 `.init_*`。
- 檔案：
  - `zephyr/arch/arm/core/cortex_m/reset.S`
  - `zephyr/arch/arm/core/cortex_m/prep_c.c`
  - `zephyr/kernel/init.c`
  - `zephyr/include/zephyr/init.h`
- CW 候選：`z_cstart` 整條路徑，以及各個 init level 的執行順序。

## 第二部：執行緒、排程與中斷

### Ch4 執行緒模型與上下文切換 — `B1`
- 問題：一個 thread 被換下 CPU 時，它的狀態存在哪裡？
- 內容：
  - `struct k_thread`。
  - 狀態 bitmask。
  - stack 與 MPU guard。
  - Cortex-M 的 PendSV 與 SVC。
- ⚠ 修正 1：thread 狀態是 bitmask，定義在 `zephyr/include/zephyr/kernel_structs.h:55-76`，包括 `DUMMY`、`PENDING`、`SLEEPING`、`DEAD`、`SUSPENDED`、`ABORTING`、`SUSPENDING`、`QUEUED`。沒有 Ready 這個 flag。
- ⚠ 修正 2：Cortex-M 也支援 `USE_SWITCH`（`zephyr/arch/arm/core/cortex_m/Kconfig:231`）。`B1` 沒有開啟它，所以走 `swap_helper.S` 的 PendSV 路徑。`arm-m-switch.c` 只當作對照。
- ⚠ 修正 3：`B1` 沒有 MPU stack guard。lm3s6965 沒有 select `CPU_HAS_ARM_MPU`，`MPU_STACK_GUARD` 在 `zephyr/arch/arm/core/mpu/Kconfig` 的 `if ARM_MPU` 內，無法開啟；`STACK_SENTINEL`、`THREAD_STACK_INFO` 也沒開，main 堆疊底部緊貼 idle 堆疊頂端。
- ⚠ 修正 4：`B1` 的 SVC 只用在 `k_panic`/`k_oops`（`svc 2`，`zephyr/arch/arm/core/cortex_m/svc.S`），不用來換人，也不用來啟動第一個執行緒。
- 檔案：
  - `zephyr/include/zephyr/kernel/thread.h`
  - `zephyr/kernel/thread.c`
  - `zephyr/kernel/include/kswap.h`
  - `zephyr/arch/arm/core/cortex_m/swap_helper.S`
  - `zephyr/arch/arm/core/cortex_m/thread.c`
- CW 候選：一次 `z_swap` 加上 PendSV 時，暫存器和 stack 的變化（detail 頁）。

### Ch5 確定性排程器 — `B7`
- 問題：`next_up()` 怎麼在 O(1) 時間內選出下一個 thread？
- 內容：
  - cooperative 與 preemptive 優先級。
  - ready queue 的三種實作：SIMPLE、SCALABLE、MULTIQ。
  - time slicing。
  - Meta-IRQ。
- ⚠ 修正：Kconfig 預設是 `SCHED_SIMPLE`，但 `B1`、`B7` 實際用的是 `CONFIG_SCHED_MULTIQ=y`（board defconfig）。兩者的 `NUM_METAIRQ_PRIORITIES=0`。
- 改用 `B7`（2026-12-05）：`B1` 只有 main 會進 ready queue，bitmask 只有一個位元；`B7` 的排程設定與 `B1` 相同，且有 main（prio 0）、thread_a、thread_b（prio 7）。
- 檔案：
  - `zephyr/kernel/sched.c`
  - `zephyr/kernel/priority_queues.c`
  - `zephyr/kernel/include/priority_q.h`
  - `zephyr/kernel/timeslicing.c`
- CW 候選：MULTIQ 的 bitmask 加上 `__builtin_ctz` 選 thread（detail 頁）。

### Ch6 中斷處理與延遲執行 — `B8`、`B9`
- 問題：`IRQ_CONNECT` 寫下的 ISR，最後怎麼變成向量表裡的一格？
- 內容：
  - `gen_isr_tables.py`。
  - direct ISR。
  - ISR context 的限制。
  - `k_work` 與 `k_work_q`。
- 檔案：
  - `zephyr/include/zephyr/arch/arm/irq.h`
  - `zephyr/include/zephyr/sw_isr_table.h`
  - `zephyr/scripts/build/gen_isr_tables.py`
  - `zephyr/arch/arm/core/cortex_m/isr_wrapper.c`
  - `zephyr/kernel/work.c`
- CW 候選：`k_work_submit` 送出之後，到 handler 被執行為止的流程。
- ⚠ 修正：`B1`（hello_world）沒有任何 `IRQ_CONNECT`（`_sw_isr_table` 43 格都是 `z_irq_spurious`），`work.c` 也沒被連結進來，無法實測。所以第 1–5 回改用 `B8`（`tests/arch/common/gen_isr_table`），第 6 回與 CW 改用 `B9`（`samples/subsys/tracing/basic`，`CONFIG_TRACING=n`）。

## 第三部：同步原語與核心通訊

### Ch7 核心同步與鎖機制 — `B10`
- 問題：所有會阻塞的 API 共用哪一套等待與喚醒機制？
- 內容：
  - `irq_lock` 與 `k_spinlock` 在單核時的行為（SMP 留到 Ch14）。
  - `k_sched_lock`。
  - `_wait_q_t`。
- 檔案：
  - `zephyr/include/zephyr/spinlock.h`
  - `zephyr/include/zephyr/arch/arm/asm_inline_gcc.h`
  - `zephyr/kernel/include/wait_q.h`
  - `zephyr/kernel/sched.c`
  - `zephyr/kernel/include/ksched.h`
  - `zephyr/kernel/sem.c`（只當使用者的例子，細節留到 Ch8）
- CW 候選：`z_pend_curr` 與 `z_sched_wake` 時，wait queue 和 ready queue 的變化（detail 頁）。
- ⚠ 修正 1：`B1` 沒有連結 `z_pend_curr` 和 `k_sem_take`，沒有任何執行緒會等待，所以改用 `B10`（`apps/lab`）。
- ⚠ 修正 2：原稿寫 `z_unpend_first_thread`。這個版本的函式是 `z_unpend_first_thread_locked`（`zephyr/kernel/include/ksched.h:325`），`k_sem_give` 透過 `z_sched_wake`（同檔第 368 行）呼叫它。

### Ch8 執行緒間通訊與資料傳遞 — `B11`（`apps/ipc`）
- ⚠ 修正：`B1`、`B7`、`B9` 都沒有連結 msgq、condvar、event、pipe、mbox、queue 的實作。改用自製的 `apps/ipc`，不改 `apps/lab`，避免 Ch5–7 的量測值和行號失效。
- 問題：sem、mutex、msgq 這些 API，怎麼建立在同一個 wait queue 上？
- 內容：
  - `k_sem`。
  - `k_mutex`，包括優先級繼承。
  - `k_condvar`。
  - `k_event`。
  - `k_fifo` 與 `k_lifo`。
  - `k_msgq`。
  - `k_pipe`。
  - `k_mbox`。
- 檔案：
  - `zephyr/kernel/sem.c`
  - `zephyr/kernel/mutex.c`
  - `zephyr/kernel/condvar.c`
  - `zephyr/kernel/events.c`
  - `zephyr/kernel/queue.c`
  - `zephyr/kernel/msg_q.c`
  - `zephyr/kernel/pipe.c`
  - `zephyr/kernel/mailbox.c`
- CW 候選：
  - mutex 優先級繼承時，優先級怎麼升高和恢復（detail 頁）。
  - `k_msgq` 的環形緩衝區。

## 第四部：記憶體管理與硬體保護

### Ch9 記憶體配置器與物件池 — `B2`、`B13`（`apps/heap`）
- 問題：沒有 MMU 時，`k_heap` 怎麼在有限時間內找到可用的空間？
- 內容：
  - 記憶體碎片問題。
  - `sys_heap` 的 chunk、bucket、`avail_buckets` bitmask。
  - `k_mem_slab` 的 free list。
- ⚠ 修正：`k_heap` 不是夥伴系統。`zephyr/lib/heap/heap.c` 用的是依大小分級的 bucket 加上 bitmask。夥伴系統是舊的 `k_mem_pool`，已經移除。
- 檔案：
  - `zephyr/kernel/kheap.c`
  - `zephyr/lib/heap/heap.c`
  - `zephyr/lib/heap/heap.h`
  - `zephyr/kernel/mem_slab.c`
- CW 候選：`sys_heap_alloc` 與 `free` 時，chunk 怎麼切開與合併（detail 頁）。

### Ch10 使用者模式與硬體記憶體保護 — `B3`、`B14`（`apps/userspace`，因為 `hello_world_user` 沒有使用任何 kernel object）
- 問題：user thread 呼叫 `k_sem_give` 時，核心怎麼檢查它有沒有權限？
- 內容：
  - `k_mem_domain` 與 MPU region。
  - syscall 進入路徑：從 SVC 到 `z_vrfy_*`，再到 `z_impl_*`。
  - `k_object` 查找。
- 檔案：
  - `zephyr/kernel/userspace/userspace.c`
  - `zephyr/kernel/userspace/mem_domain.c`
  - `zephyr/scripts/build/gen_kobject_list.py`
  - `zephyr/arch/arm/core/cortex_m/svc.S`
  - `zephyr/arch/arm/core/mpu/arm_mpu.c`
- ⚠ 修正：這個 commit 的 `k_object` 查找沒有用 rbtree。`CONFIG_DYNAMIC_OBJECTS` 關閉時（`B3`、`B14`），`k_object_find` 是 gperf 完美雜湊；開啟時，執行期建立的物件另外走 `zephyr/kernel/userspace/userspace.c` 的 dlist 線性查找。
- CW 候選：一次 syscall 的完整來回。

## 第五部：時間、電源與裝置驅動模型

### Ch11 時間管理與計時器子系統 — `B12`（`apps/timeout`）
- ⚠ 修正：`B1` 沒有連結 `k_timer`，也看不到 3 個 timeout 同時排隊。改用自製的 `apps/timeout`，放 3 個到期時間不同的 timeout，不改 `apps/lab`。
- 問題：tickless 核心怎麼決定下一次在什麼時候觸發中斷？
- 內容：
  - system tick 與 tickless。
  - timeout 差分串列（`dticks`）。
  - `k_timer` 的回呼。
- 檔案：
  - `zephyr/kernel/timeout.c`
  - `zephyr/kernel/timer.c`
  - `zephyr/drivers/timer/cortex_m_systick.c`
  - `zephyr/kernel/timeout/list.h`（差分串列）
  - `zephyr/drivers/timer/system_timer_generic.h`（定時換算）
- CW 候選：插入 3 個 timeout 之後差分串列的樣子，以及 tick 到期時的處理（detail 頁）。

### Ch12 電源管理架構 — `B15`（`apps/pm`）
- 問題：idle thread 怎麼決定要進入哪一個電源狀態？
- 內容：
  - System PM 的狀態機。
  - Device Runtime PM 的參考計數。
- 檔案：
  - `zephyr/kernel/idle.c`
  - `zephyr/subsys/pm/pm.c`
  - `zephyr/subsys/pm/device_runtime.c`
- ⚠ 修正：`qemu_cortex_m3` 的 SoC 沒有 PM hook，改用自製的 `apps/pm`；`pm_state_set` 和 3 個 power state 是教材自製，不代表真實晶片。
- CW 候選：idle 決定電源狀態，從算出剩下的 tick、policy 挑狀態，到睡下去和醒來收尾。

### Ch13 統一裝置驅動模型 — `B1`
- 問題：`DEVICE_DT_DEFINE` 產生了哪些物件？它們各放在 Flash 還是 RAM？
- 內容：
  - `struct device` 的 `config`、`data`、`api`。
  - 編譯期多型。
- 檔案：
  - `zephyr/include/zephyr/device.h`
  - `zephyr/kernel/device.c`
  - `B1` 用到的 UART driver
  - `zephyr/drivers/serial/uart_stellaris.c`
  - `zephyr/soc/ti/lm3s6965/soc_config.c`
  - `zephyr/include/zephyr/drivers/uart/uart_internal.h`
- ⚠ `B1` 上 SoC 打開 UART 時脈的 `SYS_INIT` 排在三個 UART 裝置初始化之後。
- CW 候選：一次 `uart_poll_out` 從 API 一路到 driver 的過程。

## 第六部：多核與效能剖析

### Ch14 對稱多處理 — `B17`（`apps/smp`），`B4` 只當對照
- 問題：CPU1 喚醒一個 thread 時，怎麼讓 CPU0 去重新排程？
- 內容：
  - IPI。
  - 全域鎖與 `k_spinlock` 在 SMP 下的行為。
  - per-CPU 資料（`_kernel.cpus[]`）。
- 檔案：
  - `zephyr/kernel/smp/smp.c`
  - `zephyr/kernel/smp/ipi.c`
  - `zephyr/kernel/smp/sched_smp.c`
  - `zephyr/kernel/sched.c`
- ⚠ 主要 build 用 `B17`，因為把 thread 固定在某個 CPU 需要 `CONFIG_SCHED_CPU_MASK`。
- ⚠ 全域 `irq_lock` 不是每次換人都放開：只有 `z_swap_switch_irqlock` 這條路徑會放開，跟 `doc/kernel/services/smp/smp.rst` 的說法不同，以原始碼為準。這條路徑不看目前是誰拿著鎖，所以另一個 CPU 改優先級換人時會清掉持有者的鎖。
- CW 候選：CPU1 喚醒一個 thread，送出 IPI，然後 CPU0 重新排程。

### Ch15 核心追蹤與除錯基礎設施 — `B6`（`apps/debug`）、`B18`
- 問題：沒有開啟 tracing 時，tracing hook 為什麼完全不佔成本？
- 內容：
  - `sys_port_trace_*` 巨集。
  - thread analyzer。
  - stack sentinel。
  - fatal error 與 coredump。
- 檔案：
  - `zephyr/include/zephyr/tracing/tracing.h`
  - `zephyr/subsys/debug/thread_analyzer/thread_analyzer.c`
  - `zephyr/kernel/fatal.c`
  - `zephyr/subsys/debug/coredump/coredump_core.c`
  - `zephyr/arch/arm/core/cortex_m/coredump.c`
- CW 候選：一個 thread 除以 0，走過 usage fault、`z_fatal_error`、coredump，最後停機。
- ⚠ `CONFIG_TRACING` 關閉時，tracing 巨集展開成 `do {} while (false)`；stack sentinel 只在換執行緒和離開例外時檢查；ARM 專屬的原因代號會印成 `Unknown error`。
