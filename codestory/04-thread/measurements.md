# Ch4 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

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

- Date: 2026-12-04
  Outcome: Ch4 依審閱意見修正。ch06 §1 與 series.json 的 PENDSVCLR 說法改成與 pendsv.html 一致；ch02 驗收第 3 項拆成 z_init_cpu（idle 仍 0x0）與 init_idle_thread（0x4→0x0）兩項；ch04 §5「第 2 節」筆誤；ch01 proof 改 0xfffffff5；pendsv.html 每步更新 pc（0x80a–0x848）。補充：ch02 §2 加 DUMMY/ABORTING/SUSPENDING 表；ch04 §4 拆 ICSR 三個值；ch06 §3 加「為何可在 ldmia 前放寬 BASEPRI」（推論，已標明）；ch01 §1 加 preempt ≥ 0x0080；ch01 §3 caller-saved 補 lr；ch06 §6 銜接「第 5 回三處＋thread_state＝四處」。
  Verification: GDB 新實測：z_init_cpu 第一行 main=0x80、idle=0x0；寫 ICSR 後（0xfca）ICSR=0x1000e800（PENDSVSET、VECTPENDING=14、BASEPRI=0x20）；SHPR3=0x20e00000（SysTick 0x20、PendSV 0xe0）。只在 0x808 與 sys_clock_isr 設中斷點跑 2 次：PendSV 先進（frame pc=0xfce），之後 SysTick 才搶進 PendSV。code-story check 6 頁 0 fail 0 warn；codeviz build ok。
  原本的推論「GDB 停頓期間計時器仍在走」不成立，見下一則（2026-12-22）。

- Date: 2026-12-22
  Outcome: 停在 0xfca 後先進 SysTick，原因是 west 帶的 QEMU 參數 `-icount shift=6,align=off,sleep=off`。改寫 ch04 §4 note。
  Verification: `verify/ch04-icount`（sleep=off）停下時 SYST_CVR ≤ 1，繼續後 SysTick 先進；手動 `stepi` 重現 ICSR=0x1400f800。`ch04-icount-on`（sleep=on）和 `ch04-noicount` 停下時 CVR 約 1199 萬，繼續後 PendSV 先進。三者停 2 秒後 CVR 都不變；三者中途不停時都是 PendSV 先進。
  未確認：QEMU 內部在哪一步把虛擬時間跳到計時器到期點。確認方法：讀 QEMU 原始碼處理 sleep=off 的部分。

- Date: 2026-12-04
  Outcome: Ch4 完成。code-story `codestory/04-thread/`（6 回：struct k_thread、thread_state、堆疊、arch_swap、PendSV 存、PendSV 載＋全景）；code-walkthrough `codeviz/04-thread/`（intro 9 步 concept、overview 15 步 narr、pendsv.html detail 20 步：run 18、model 2）。OUTLINE Ch4 補 ⚠ 3（無 MPU guard）、⚠ 4（SVC 只用於 panic/oops）。
  Verification: SPEC §5：回目表（使用者以 /goal 指示直接製作）；code-story build 0 fail、check.js 6 頁 0 fail 0 warn；每回 headless Chrome 截圖並修正截斷標籤（ch01 圖、ch03 §5、ch05 §1/§4、ch06 §6、目錄地圖）；GDB 實跑 4 次（g1–g4）；code-walkthrough build ok、check 3 頁 ok、無 ladder 警告。detail 頁的移植程式結束時與 GDB 實測比對 9 項（main.callee_saved v2/v6/psp、current、z_arm_tls_ptr、z_thread_entry 的 PSP/r0/r1/pc），全部一致。
  Correction: 進入 PendSV 時硬體已清掉 PENDSVSET（GDB 入口 ICSR=0x80e），PendSV 裡寫 PENDSVCLR 是取消「之後又被掛上的舊請求」；detail 頁已照此描述。

- Date: 2026-12-25
  Outcome: 重跑溢位實驗（停在 main，把 `0x20000c40` 改成 0），量出 UsageFault 真正發生的位置。有沒有帶 west 的 `-icount` 參數，結果相同。
  Verification: 換到 idle 後停在 pc=0，xpsr=0x01000000（T=1），CFSR=0，沒有出錯。CPU 把向量表當指令執行，走到 `0xec`（`_vector_end`，也是 `main`），lr=0、PSP=0x20000c48、current=idle，Hello World 印第二次。`main` 用 `pop {r3, pc}` 返回到 0，xpsr=0x60000000（T=0），接著進 `z_arm_fault`，CFSR=0x20000，frame 的 pc=0、lr=0xf7。重跑：`verify/run.sh ch04-overflow`。
