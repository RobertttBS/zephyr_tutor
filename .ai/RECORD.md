# RECORD.md

## Current state

- 2026-12-25：repo 從 Desktop 搬到 `~/orca/projects/zephyr_tutor`。指向舊路徑的 13 個 build 目錄已從新位置重建，`tools/build-all.sh` 回傳 0。重建後沒有重跑 `verify/run.sh`（使用者決定）。`build-pm`（`B5`）原本帶的 `apps/pm/latency.overlay` 在 repo 裡不存在，這次依 `SPEC.md` §2 不帶 overlay 重建。
- 2026-12-25：Ch1–Ch15 都做完了。Ch8–Ch15 由一章一個 subagent 製作，各經一次 `SPEC.md` §6 審查，P1 全部修掉。`tools/build-all.sh` 回傳 0，`verify/run.sh` 59 組全部 ok（含 `ch14-run.sh`）。Ch8–Ch15 每頁在 1100 與 500 寬看過截圖；圖解頁在最後一輪只看第 1、中、末步，淺色模式、收合區塊和互動沒有全部走過。
Status: 全部頁面做完並走查過；2026-12-25 push 到 `main`
Current blocking issue: 無
蘇格拉底家教（`tutor/`）：2026-12-25 起全部 88 回都有題庫，也都能用 Claude 語音上課。每回都經另一個沒看過答案的審題者盲答和核對原始碼，P1 全部修正並重審（包含原型留下的 Ch5 第 5 回，換掉 4 題）。
- 已驗證：全部測試（含 88 回各走一次開課、出題、作答、換節、下課存筆記）；88 回用 1440 和 390 寬、深淺色在瀏覽器自動檢查；上課面板用 `--mock` 服務和真的 CLI 走過。
- 教材正文：約 64 條錯誤已修正並合併到 `main`（2026-12-25）。
- 2026-12-25 傍晚：使用者在真的語音通話上了 Ch1 第 1 回（停在第 2 節確認題）。通話紀錄顯示語音端曾在使用者送出確認題答案前講出答案；原因未確認（用那堂課的通話時間戳確認）。
- 首頁 `README.md` 已補 Gemini 語音的啟動步驟；步驟未實際照做。
- 未驗證：真的語音通話換章。只有使用者能試。
- 2026-12-26：`fix/voice-latency`（減少語音上課的停頓）和 `tutor-claude-voice`（repo 搬家紀錄）合併到 `main`，全部頁面已重建，163 項測試通過。
- 2026-12-26：使用者決定不再保留閱讀用副本，`AGENTS.md`、`SPEC.md` 已移除它的路徑。閱讀和引用都用 `~/zephyrproject/zephyr`（實測在 `f6d6c71e94a`）。
- 2026-12-26：「開始學習」改為直接互動（已合併到 `main`；真的語音通話結果未記錄）。
- 2026-12-26：「開始學習」會先讀下課筆記並給建議（已合併到 `main`；真的語音通話結果未記錄）。

- 2026-12-26：Antigravity 語音上課講完會停住的問題已在 `fix/voice-handoff` 修改，尚未合併；真的語音通話未驗證。

## Active goals

1. Goal: 用 code-story 系列製作 `OUTLINE.md` 的 15 章 Zephyr 核心導讀，每章一個系列。選定的流程另外用 code-walkthrough 做成逐步頁面。
   Acceptance condition: 每一章都符合 `SPEC.md` §5 的完成條件。
   Evidence status: Reported

## Durable project facts

各章的實測值在 `codestory/<NN>-<slug>/measurements.md`。可重跑的量測在 `verify/`。

- Fact: source root `~/zephyrproject` 和閱讀用副本 `~/Desktop/ZephyrStudy/zephyr` 當時都在同一個 commit `f6d6c71e94a`（Zephyr 4.5.99）。
  Scope: 所有章節
  Evidence: 2026-12-04 對兩邊各跑一次 `git rev-parse --short=11 HEAD`，結果相同。
- Fact: `B1`（`~/zephyrproject/build`，`qemu_cortex_m3`，hello_world）可以 build，也可以在 QEMU 上執行，並印出 `Hello World! qemu_cortex_m3/ti_lm3s6965`。
  Scope: Ch2–4, 13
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
- Fact: 在 Zephyr 裡，lm3s6965 沒有宣告 MPU，mps2 有宣告（`zephyr/soc/arm/mps2/Kconfig:11`）。所以 userspace 的 build 用 `mps2/an385`。
  Scope: Ch10
  Evidence: 用 grep 查 `CPU_HAS_ARM_MPU`。
- Fact: 遠端 repo 是 public 的 `https://github.com/RobertttBS/zephyr_tutor`，`origin/main` 追蹤 `main`。commit 用 gmail 作者 email，使用者已確認可以公開（其他 public repo 也用同一個 email）。
  Scope: 所有 commit 與 push
  Evidence: 2026-12-04 執行 `gh repo create --public --push` 成功。
- Fact: GitHub Pages 已開啟，來源是 `main` 根目錄（legacy Jekyll build）。網址 `https://robertttbs.github.io/zephyr_tutor/`，例如 `codestory/03-boot/index.html`。用途：在 iPad 用 Safari 閱讀。每次 push `main` 都會重新發佈。線上頁面的原始碼連結指向 GitHub 固定 commit；用 `file:` 開啟時才連 `vscode://`。`README.md` 列出各章連結，Jekyll 把它轉成網站首頁；repo About 欄的 homepage 也設成這個網址。
  Scope: 所有章節的閱讀方式
  Evidence: 2026-12-04 使用者同意後執行 `gh api -X POST .../pages`；build 狀態 `built`；3 頁 HTTP 200；`index.html` 線上與本機 shasum 相同。
- Fact: `B7`（`~/zephyrproject/build-sync`，`qemu_cortex_m3`，`samples/synchronization`）可以 build，QEMU 上 thread_a、thread_b 輪流印出 `Hello World from cpu 0 on qemu_cortex_m3!`。
  Scope: Ch1、Ch5
  Evidence: 2026-12-04 執行 `west build -p always … -d build-sync` 和 `-t run`。
- Fact: `B10`（`~/zephyrproject/build-lab`，`qemu_cortex_m3`，本 repo 的 `apps/lab`）可以 build 和執行，最後印出 `lab done`。
  Scope: Ch5 第 2、6 回，Ch6 第 6 回，Ch7，每章的「動手改」
  Evidence: 2026-12-22 `verify/serial.sh` 的輸出，以及 `verify/ch05-lab`、`ch06-lab`、`ch07-lab`。
- Fact: `K_THREAD_DEFINE(name, …)` 的 `name` 在 GDB 裡讀不到正確指標（得到 0）。要用 `&_k_thread_obj_<name>`。
  Scope: 所有 GDB 腳本
  Evidence: 2026-12-22 `ch05-lab` 第一版讀到 coop state=0x4、cache is coop=0，換成物件符號後是 0x80 和 1。

- Fact: `west build -t run`／`debugserver` 啟動 QEMU 時帶 `-icount shift=6,align=off,sleep=off`；`verify/run.sh` 預設不帶。用 GDB 停下再繼續時，兩者的 SysTick 時機不同。需要時在 `.gdb` 第二行寫 `# qemu: <參數>`。
  Scope: 所有跟中斷先後有關的量測
  Evidence: `build/build.ninja` 的 QEMU 命令列，以及 `verify/ch04-icount*`、`ch04-noicount`。

- Fact: Ch9 的製作已完成（code-story 6 回、CW 3 頁），2026-12-25 審查修後通過（4 個 P1 已修）。重跑：`PORT=24900 verify/run.sh ch09-frag ch09-bucket ch09-slab ch09-kheap`。`k_heap_free` 叫醒全部等待者讓它們重試；`k_mem_slab_free` 把區塊直接交給排頭。
  Scope: Ch9
  Evidence: 2026-12-25 `codestory/09-heap/measurements.md`。

- Fact: Ch10 的製作已完成（code-story 5 回、CW 3 頁），2026-12-25 審查修後通過（4 個 P1 已修，`002e615`）。重跑：`PORT=25000 verify/run.sh ch10-kobj ch10-svc ch10-deny ch10-b3`。mps2 的 verify 腳本用第二行 `# qemu: -machine mps2-an385` 覆蓋機型；MPU 暫存器要在特權模式下用 GDB 讀。
  Scope: Ch10
  Evidence: 2026-12-25 `codestory/10-userspace/measurements.md`。

- Fact: Ch11 的製作已完成（code-story 5 回、CW 3 頁），2026-12-25 審查修後通過（`6120d7d`）。重跑：`PORT=25100 verify/run.sh ch11-…`（7 個 `ch11-*`）。
  Scope: Ch11
  Evidence: 2026-12-25 `codestory/11-timer/measurements.md`。
- Fact: GDB 停下再繼續時，`-icount sleep=off` 會讓虛擬時間跳到下一個計時器期限（`curr_tick` 每停一次多 100）。量 tick 數用 `sleep=on`；不帶 `-icount` 而多個 QEMU 平行跑時，tick 數會抖動。QEMU icount 下 SysTick 一次最多定 1 秒，所以 `k_msleep(1000)` 進 2 次 ISR。
  Scope: 所有量 tick 的章節
  Evidence: 2026-12-25 `verify/ch11-*`。

- Fact: Ch8 的製作已完成（code-story 10 回、CW 5 頁），2026-12-25 審查修後通過（`11e9231`）。圖解產生器讀原始碼的預設編碼改為 `utf8`。重跑：`PORT=24800 verify/run.sh ch08-…`（8 支）。`k_busy_wait` 量的是經過時間，不是該執行緒用掉的 CPU 時間；`orig_prio`、`held_mutexes`、`mutex_pended_on` 是 `k_thread` 的欄位，不在 `.base` 裡；`B11` 沒開 `CONFIG_ASSERT`；GDB 在 `msg_q.c` 下行號中斷點不可靠。
  Scope: Ch8
  Evidence: 2026-12-25 `codestory/08-ipc/measurements.md`。

- Fact: Ch13 的製作已完成（code-story 5 回、CW 2 頁），2026-12-25 審查修後通過（`d406b1d`、`1a19a01`）。重跑：`PORT=25300 verify/run.sh ch13-struct ch13-init ch13-poll ch13-poly`。`B1` 的 `struct device` 是 28 B；時脈函式（分區 `50_SUB_0_`）排在裝置的 `50_SUB_00018_` 之後，QEMU 量到它進入時 `RCGC1=0x0`。實體板上的後果未確認（查 datasheet 的 RCGC1 或上板）。
  Scope: Ch13、Ch3
  Evidence: 2026-12-25 `codestory/13-device/measurements.md`。

- Fact: Ch12 的製作已完成（code-story 6 回、CW 2 頁），2026-12-25 審查修後通過（`e0656d1`）。重跑：`PORT=25200 verify/run.sh ch12-…`（6 支）。`K_FOREVER` 時 idle 拿到 `0x7fffffff`（`SYSTEM_CLOCK_SLOPPY_IDLE` 沒開）；SysTick 驅動收到扣掉醒來延遲的 tick（31 → 30），沒有改 `LOAD`；UART console 也會呼叫 `pm_device_runtime_get`／`put_async`。`B5` 加 overlay 後多數進 `RUNTIME_IDLE` 的原因未確認（停在 `pm_policy_next_state` 看 `ticks`）。
  Scope: Ch12
  Evidence: 2026-12-25 `codestory/12-pm/measurements.md`。

- Fact: Ch15 的製作已完成（code-story 6 回、CW 2 頁），2026-12-25 審查修後通過（`e3d6706`）。重跑：`PORT=25500 verify/run.sh ch15-…`（5 支）。
  Scope: Ch15
  Evidence: 2026-12-25 `codestory/15-debug/measurements.md`。

- Fact: Ch14 的製作已完成（code-story 5 回、CW 3 頁），2026-12-25 審查修後通過（`ad4fdbe`）。重跑：`PORT=25400 verify/ch14-run.sh`（`verify/run.sh` 不帶名稱時會一起跑）。在這個 commit，全域 `irq_lock` 只在 `z_swap_switch_irqlock` 換人時放開，`k_msleep`、`k_sem_take` 不放開；誤用會讓系統卡死。這條放鎖路徑不看目前是誰拿著鎖（`kernel/smp/smp.c:90-95`），所以另一個 CPU 用 `k_thread_priority_set` 換人會清掉持有者的鎖，`B17` 實測 `other_got_lock_inside=1`。看起來像上游缺陷，是否有人回報過未確認（查 upstream issue）。
  Scope: Ch14
  Evidence: 2026-12-25 `codestory/14-smp/measurements.md`。

## Architecture and decisions

### 2026-12-26: 遠端語音上課，每一輪都留一題在畫面上

Status: 已實作（`fix/voice-handoff`，未合併）。真的語音通話未驗證
Symptom（使用者回報，記在 Ch1-3 下課筆記的 TODO）: 講完重點後不主動接續；語音端自行回答，還提到不存在的標號三。
Cause（依 Antigravity 2026-12-26 00:48–01:06 的對話紀錄）: Antigravity 的語音前台（talker）會自己回答，不一定把話轉給家教。家教的講解以口頭小問題結尾，畫面上沒有題目；使用者說「繼續」時只有前台回話。點選答案則每次都叫醒家教。
Decision:
- 遠端上課的 `directive` 不再要求口頭小問題或加深問題；API key 版不變。
- `next_step` 要求先在背景出下一題，再於同一輪講解並唸題。答對後直接換節並出探底題。
- 頁面在確認題出現時顯示「先聽講解，再作答」，題目旁顯示「點選後家教會接著講」。
- 服務版本改為 `remote: 5`，舊服務要重啟。
Verification: 170 項測試與 `tutor/check.js` 通過；headless Chromium 在 1440、1024（深色）、390 寬走過探底、作答、確認題、答錯、換題、下課，沒有頁面錯誤。
Limit: 前台仍可能自己接話、編內容或先說出答案，本 repo 無法關掉它。`SKILL.md` 只能要求家教醒來後更正。開口前多跑一個背景指令，紀錄中約 1–6 秒。

### 2026-12-26: 「開始學習」先讀下課筆記，再給 2 個選擇

Status: Accepted（使用者：「照建議」）。2026-12-26 合併到 `main`
Decision:
- 擴充 `tutor-voice`，不另做 skill。`node tutor/claude.js progress` 從 `NOTES_DIR` 的下課筆記還原進度（`tutor/lib/progress.js`），印出最多 2 個建議，等使用者選才開課。
- 不新增進度檔。沒下課存筆記的課、網頁上自己做的選擇題都不算。
- 使用者手改的筆記以現在的內容為準：TODO 打勾就算補完。通過過的節不會因為後來跳過而退回。
- `.agents/skills.json` 指到 `.claude/skills`，讓 Antigravity 直接找到 skill，不複製檔案。
- 上課時不用讀、也不用更新本檔。
- `tutor/lib/note.js` 的筆記格式改變時，`progress.js` 要一起改；測試用真的 `saveNote` 產生筆記，會抓到不一致。
Verification: 169 項測試通過；用使用者現有的 2 份筆記跑過 `progress`；`agy -p` 列出 3 個 skill 和正確路徑，並說「開始學習」會先讀 `tutor-voice`。
Limit: 真的語音通話未驗證。「接著上」照章號順序，不照 `README.md` 建議的「Ch2 最後讀」。

### 2026-12-26: 「開始學習」一律走直接互動，不走 API key 版

Status: Accepted（使用者目標：Claude Code 和 Antigravity 說「開始學習」都直接互動）。2026-12-26 合併到 `main`
Cause（Confirmed，依 Antigravity 2026-12-25 23:23 的對話紀錄）: Antigravity 啟動服務後打開首頁 `/`，首頁的連結全是 `?tutor`（API key 版）。直接互動版是 `start` 印出的 `?tutor=claude`。官方文件寫明 Antigravity 會自動讀 `AGENTS.md`；`.claude/skills` 不在它的 skill 路徑裡，`AGENTS.md` 當時也沒寫上課的入口。
Decision:
- `AGENTS.md` 加上「開始學習」的入口，指到 `tutor-voice` 的 `SKILL.md`，並禁止打開首頁。
- 首頁和服務啟動訊息標明「API key 版」；直接互動版的面板標題改為「語音上課」，不再寫 Claude。
- `README.md` 把直接互動排在前面，API key 版的步驟移到 `tutor/README.md`。
- 網址參數 `tutor=claude` 和 `tutor/claude.js` 不改名。
Verification: 163 項測試通過；headless Chrome 看過首頁（1440、500）和上課頁（1440，含出題）。
Limit: 還沒在 Antigravity 和 Claude 的真實語音通話說過「開始學習」。只有使用者能試。

### 2026-12-26: 語音上課少跑工具：作答後自動標示、`ask --wait`

Status: Accepted（使用者：「照你的建議做」）。2026-12-26 合併到 `main`。真的語音通話未驗證
Decision:
- 作答後由服務自動標示：探底後標第一題確認題的 `evidence`，確認題答錯標那一題的，答對不標。最多 3 處，程式碼對得到單一行時只標那一行。不用探底題自己的依據，因為 356 題裡有 272 題的依據只在目標或問題句。712 題確認題中 19 題標不到，由 Claude 照舊用 `point`。
- `wait`、`answer` 的結果附 `pointed` 和 `next_question`（不含答案）；`start`、`next`、`goto` 先印探底題。所以 `ask <種類> --wait` 可以在背景一次完成出題和等待。
- 頁面在自動標示後顯示「已收到，看標示的地方聽講解」。
- 服務版本改為 `remote: 4`，舊服務要重啟。
- 不做常駐 MCP：CLI 啟動實測約 0.17 秒，不是停頓的主因。
Verification: 163 項測試與 `tutor/check.js` 通過；headless Chromium 在 1440、1024（深色）、390 寬走過出題、答錯、重新整理、答對、換節、下課，單處和 3 處標示各一次，沒有頁面錯誤。點選到背景指令結束 10–22 ms。
Limit: Claude 收到結果到開口的秒數要在語音課量，基準是 6.2 秒。

### 2026-12-25: 語音上課的停頓：由指令當場提醒 Claude

Status: Accepted。真的語音通話未驗證
Observed（對話紀錄時間戳，課堂 `2fed706b`）:
- 停頓 1：收到要求後約 13 秒題目已出好，但 Claude 在前景執行 `wait`，這一輪卡住 2 分鐘。期間語音端一直回答「伺服器還在啟動」。當時磁碟上的 skill 已寫明要在背景執行，Claude 照的是對話裡較早載入的舊版。
- 停頓 2：作答到通知不到 1 秒，`wait` 沒有延遲。Claude 收到通知後 6.2 秒才回話，其中約 3 秒花在先更新工作清單。
Decision: `ask` 印出「背景執行 `wait`，立刻結束這一輪」；`wait` 的作答結果加上 `next_step`，要求直接回話。skill 加上重讀本檔、先回話再更新清單。頁面作答後已顯示「已收到，等 Claude 接話」，不改。
Verification: `node --test tutor/test/*.test.js` 51 項通過，`tutor/check.js` 通過。
Limit: Claude 讀結果和產生回覆仍要幾秒，無法歸零。

### 2026-12-25: Claude 語音上課改用背景等待、同課跳節和標號

Status: Accepted（使用者：「一切按照你的建議」）。真的語音通話未驗證
Decision:
- `wait` 固定在背景執行，作答、收題、下課時自己結束。每題結果只算第一次送達，之後標 `already_delivered`。
- 新增 `goto`、`next --skip`、`end`、`defer`、`status`、`ask confirm --skip-probe`。跳節留在同一堂課；`start` 會接續沒下課的課堂，`--new` 才重開，並先存舊筆記。課堂狀態只存在服務的記憶體，不再用 `tutor/.claude-lesson`。
- 高亮和語音無法用時間對齊（CLI 不知道聲音何時播出），改成一次標最多 3 處並編號，講解時說標號。
- `answer` 要附選項內容片段，和目前這題對不上就不送出。Claude 不代使用者作答，語音記錄的答案會顯示在頁面。
Verification: `node --test tutor/test/*.test.js` 51 項通過，`tutor/check.js` 通過；用 headless Chromium 在 1440、1024、390 寬走過出題、點選、說的作答、跳節、重新整理、下課，沒有頁面錯誤。

### 2026-12-25: 公開檔案不放本機家目錄；回的長度不加長

Status: Accepted（使用者：「都照你的推薦」）
Decision: 兩個產生器寫 HTML 時把家目錄換成 `~`，檢查器讀檔前展開，頁面用 `file:` 開啟時從自己的位置展開。generator `.js` 改用 `require('os').homedir()`。回的閱讀時間改為約 5–20 分鐘（`SPEC.md` §3）。git 歷史裡的舊版本仍含路徑，不改寫歷史。
Verification: `tools/build-all.sh` 回傳 0，`verify/run.sh` 59 組 ok，`node --test tutor/test/*.test.js` 34 項通過；`*.html`、`*.js` 查不到家目錄。

### 2026-12-04: Source root 使用 `~/zephyrproject`

Status: Accepted
Context: 有兩份同一個 commit 的原始碼。
Decision: 教材只引用 `~/zephyrproject`。`ZephyrStudy/zephyr` 是閱讀用的副本（2026-12-26 起不再保留）。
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

### 2026-12-22: 依全教材審查改版

Status: Accepted（使用者：「全部按照你的建議修改」）
Context: `B1` 沒有 `z_pend_curr`、`z_impl_k_sem_take`、`z_impl_k_mutex_lock`；`B1`、`B7`、`B9` 都沒有 `k_msgq`、`k_condvar`、`k_event`、`k_pipe`、`k_mbox`、`k_queue` 的實作符號。原本的 GDB 腳本只在暫存目錄，產生器只在 `~/.claude/skills`。
Decision:
- 自製範例 app `apps/lab`（`B10`）、GDB 腳本 `verify/`、產生器副本 `tools/` 都放進 repo。頁面只用 `tools/` 建置，`~/.claude/skills` 沒有改動，兩邊從此各自演進。
- Ch7、Ch8、Ch11 改用 `B10`；Ch8、Ch11 要先擴充 app。
- `series.json` 新增 `predict`（每回）和 `lab`（每章）。
- 「GDB 實測」aside 和 `proof` 預設收合，降低主線的十六進位值數量。
- 已完成章節的紀錄移到各章 `measurements.md`；`AGENTS.md` 的除錯規範刪到只剩本專案會用到的部分。
Verification: Ch5-2、Ch5-6、Ch6-6、Ch4-6 的「未確認」已用 `B10` 量到並改寫。6 個「動手改」都用暫存副本實際 build，需要執行的 3 個也看過輸出。展開前可見的十六進位值：Ch3-2 從 102 降到 50，Ch3-4 從 89 降到 32。

### 2026-12-22: `.config` 沒列出的 `CONFIG_*` 視為沒定義

Status: Accepted
Context: Kconfig 相依條件不成立的符號（例如單核的 `CONFIG_SMP`）不會出現在 `.config`。產生器原本當成「未知」而不反灰，頁面會跟正文說的不同。
Decision: 修改 `tools/code-walkthrough/scripts/gen-lib.js` 的 `parseConfig`。`autoconf.h` 由 `.config` 產生，所以沒列出就是沒定義。
Verification: 全部頁面重建後 0 fail 0 warn；11 個舊頁的灰色標示因此更正，8 處「產生器無法判斷所以沒反灰」的說明已刪改。

### 2026-12-22: 圖解頁連線標籤畫完後才挑位置

Status: Accepted
Context: 標籤原本固定放在連線中點，會壓到方框裡的文字。
Decision: `tools/code-walkthrough/assets/viewer.template.html` 先畫完整張圖，量出既有文字的範圍，再沿連線挑重疊最少的點；放不下時省略類別字首（例如「CPU 寫 RAM」），類別仍可從線色和圖例看出。
Verification: 64 頁在 1100 與 500 寬自動檢查 0 個問題，先前重疊的步驟放大看過。

### 2026-12-24: 蘇格拉底家教（`tutor/`，在 `tutor` branch）

Status: Accepted（使用者確認流程「先探底，再講，再確認」，要求先寫 SPEC 再做原型，並同意推 `tutor` branch）
Decision: 公開頁只放選擇題，不含 AI 與金鑰。語音家教只在本機跑（`node tutor/server.js`），金鑰放 `tutor/.env`，瀏覽器只拿短期 token，模型用 `gemini-live-1`。題庫獨立成 `tutor/bank/<章>/<回>.json`，由 `tutor/inject.js` 在建置之後加進 HTML，不改 `tools/`。先只做 Ch5 第 5 回。
Impact: `tools/build-all.sh` 會自動執行 `node tutor/inject.js`（2026-12-25 起；`059edc0` 重建時曾把第 5 回的題目洗掉）。只用 `build.js` 單獨重建 `codestory/05-sched` 時，仍要手動執行 `inject.js`。
與「先猜一題」的分工: `predict` 是每回 1 題、放在頁首、展開看答案；探底是每節 1 題、點選後給對應的回應。Ch5 第 5 回兩者問的內容沒有重複，都保留。
Verification: 在 `7c0f3f6` 的頁面上，`tutor/check.js` 通過；`node --test tutor/test/*.test.js` 全部通過，語音連線接假的 Gemini 測試；jsdom 走過作答流程與家教面板。未用真的金鑰、麥克風和真實瀏覽器試過。題目依據只核對頁面裡的程式碼摘錄與實測值，沒有另外讀 source root。

### 2026-12-24: PM 體驗把關 skill 與語音家教聚焦（在 `tutor` branch）

Status: Accepted（使用者要求：體驗要像 Apple 的 app 一樣直覺，問題在使用者實測之前先由 skill 找出並修掉）
Decision: 新增 `.claude/skills/pm-review/`。語音家教用 `point_at` 標出正在講的段落或程式碼行，標示和題目都等前面的聲音播完才出現；桌面面板改成側欄，窄螢幕改成下方半版；上課中隱藏正文裡重複的題目；收起面板時按鈕顯示是否正在聽；只有一回題庫時，首頁直接打開那一回。
Verification: `node --test tutor/test/*.test.js` 28 項通過，`tutor/check.js` 通過；用示範模式在瀏覽器走完 4 節並存下筆記，看過 1440、1024、390 寬與深淺色。未驗證：真人試聽時，標示和聲音的同步感受。

### 2026-12-25: 語音家教中斷、重講與沒反應

Status: 使用者用喇叭和真麥克風走完第 1、2 節，回報沒什麼問題。第 3 節因 Gemini 額度用完而沒有開始。試用紀錄顯示第 2 節的確認題被「還沒講解」誤擋 5 次、一次口頭作答沒被接受；原因是使用者一開口就把講解字數壓回 35，已移除該規則，尚未用真的 Gemini 複驗
Symptom（使用者回報）: 講到一半停住、換內容重講；對它說話沒有反應；移動頁面時也停。
Cause: 喇叭聲漏進麥克風時，Gemini 判斷有人說話而中斷自己。模擬 10% 與 40% 回音都能穩定重現，沒有回音就不會。系統預設輸出是外接喇叭。「說話沒反應」是另一個原因，已由使用者確認：Chrome 用的是 BenQ 螢幕的麥克風（不是系統預設的 MacBook 麥克風），而它沒打開；未開時最大音量約 0.0003，打開後恢復正常。「移動頁面會中斷」沒有重現：捲動不送訊息，模擬敲擊聲也不會中斷。
Decision: 用喇叭時，家教講話期間只送靜音，另有「我要插話」；偵測到耳機才開放直接插話。`point_at`、`defer_topic` 改成 NON_BLOCKING + SILENT。講解不足時不能出確認題。標示後沉默、或模型沒有真的出題時，由程式接續。收音改 16 kHz，面板加音量條，終端機記事件與音量（不記內容）。

### 2026-12-25: 下課時存逐字稿

Status: 使用者要求；自動測試和示範模式已驗證，真的 Gemini 未驗證（額度用完）
Decision: 雙方說的話、題目、作答附時間存成「<筆記檔名> 逐字稿.md」，和筆記同資料夾，不進 git。每輪結束先送到本機服務的記憶體，下課才寫檔。沒有正常下課就不會存。終端機紀錄仍然不印對話內容。

### 2026-12-25: Ch8–Ch15 改成平行製作

Status: Accepted（使用者提議交給多個 subagent）
Decision: 一章一個 subagent，分兩批（Ch8–11、Ch12–15）。共用檔案（`RECORD.md`、`SPEC.md`、`OUTLINE.md`、`README.md`）只由主 agent 寫；各回進度記在該章的 `measurements.md`。Ch8、Ch11 改用新的 `apps/ipc`（`B11`）、`apps/timeout`（`B12`），不擴充 `apps/lab`。回目表不等使用者確認；每章做完後另找沒看過製作過程的 subagent 依 `SPEC.md` §6 審查；可以 push `main`。

### 2026-12-25: Claude 語音上課實驗（`tutor-claude-voice` branch）

Status: Trial（使用者同意做最小實驗）
Decision: Claude Code 語音通話用 `tutor/claude.js` 驅動本機面板（`?tutor=claude`，SSE 加 long poll）。判對錯仍用 `lib/engine.js`。Gemini 模式保留。
Verification: `node --test tutor/test/*.test.js` 39 項通過；用 CLI 加 headless Chrome 走過高亮、出題、點選、答錯回饋，看過 1440、1280、1024、390；Gemini mock 模式可開始上課。未用真的語音通話試過。
Known gap: 390 寬時面板會蓋住高亮的程式碼行。

### 2026-12-25: 題庫擴到全部章節
- 決定：每一回由一個 subagent 出題，另一個沒看過出題過程的 subagent 先盲答再核對。P1 修完要重審；P2 照審題者原文採用時不重審。全部 subagent 用 Opus（使用者指定）。
- 決定：教材正文的錯只記錄，不在這個 branch 改。
- 決定：`tools/build-all.sh` 造成的 `generated` 時間戳差異不 commit，只 commit 題庫區塊。
- 決定：`start` 要指定 `<章>-<回>`；沒指定時只接續目前的課堂，沒有課堂就列清單，不默默選一回。換到別回時，舊課堂一律先存筆記。
- 決定：筆記檔名和標題加上「Ch章-回」。`status.remote` 升到 3，舊服務要重啟。舊分頁顯示連到新一回的連結，不自動跳頁。
- 出題守則寫在 `tutor/SPEC.md` §5。

## Constraints and conventions

- Constraint: push `main` 之前必須先問使用者。修缺陷不用先問，測試全過就 push `tutor`（2026-12-25 使用者決定，細節在 `SPEC.md`）。
  Reason: repo 是公開的，push `main` 會直接更新 GitHub Pages。
- Constraint: 原始碼樹只讀不寫，產出的檔案都放在這個 repo。build 目錄例外，放在 `~/zephyrproject` 底下。
  Reason: 路徑要跟 `compile_commands.json`、clangd、GDB 一致。
- Constraint: `rm` 是 `trash` 的 alias。這台機器沒有 `timeout`，QEMU 要在背景執行，然後結束自己啟動的那一個行程。
  Reason: 本機環境。

## Known risks

- Risk: `B1` 的 PRE_KERNEL_1 中，3 個 UART 裝置 init（`SUB_000xx`）排在 SoC 打開 UART 時脈的 `uart_stellaris_init`（`SUB_0`）之前。QEMU 不受影響；實體板是否出錯未確認。
  Trigger: 讀者在實體 lm3s6965 上照做。
  Mitigation: Ch3 第 3 回已標「未確認」並寫出確認方法。
- Risk: 原始碼更新之後，頁面會過期。
  Trigger: 執行 `west update` 或切換 commit。
  Mitigation: 依 `SPEC.md` §1 的步驟，跑 `check.js` 並修正頁面。

## Open TODOs

- TODO: 重啟 `node tutor/server.js` 後，在 Antigravity 開新對話上一回課，確認講解後不會停住，點選答案後家教會接著講。
  Priority: 1
  Next action: 使用者試用後回報結果。
- TODO: 在 Claude 桌面版開語音說「開始學習」，確認先說出上次進度和 2 個選擇，第一個打開的頁面標題是「語音上課」。Antigravity 已由 2026-12-26 00:48 的對話紀錄確認。
  Priority: 2

- DONE: 2026-12-25 `origin/fix/ch01-07-review` 的內容修正已移植到 `main`（未用 merge）。版型改動（`story.template.html`、`viewer.template.html`、`quiz.css`，含 1180 px 以下改單欄）沒有移植。部分移植項目沿用分支審查的依據，沒有另外對原始碼；未重跑 QEMU／GDB。branch 已依使用者指示從 GitHub 刪除（最後的 commit 是 `78a4a34`）。
- DONE: 2026-12-25 雲端審查重查移植後的 `main`（`beb5615`）：舊的 16 條 P1 都已修好，重建 143 頁和手寫檔一致。剩下的 1 條 P1（Ch2 第 3 回：沒有 binding 的節點，漏了 `/cpus`、`/zephyr,user` 例外）在 `fix/dt-macro-binding-exception` 修正，使用者同意後已合併到 `main`。
- DONE: 2026-12-25 同一次審查剩下的 10 條 P2 已在 `fix/review-p2` 修正，使用者同意後已合併到 `main`。新增 `verify/ch04-regs`、`verify/ch14-selfprio`。未確認：Ch8 第 3 回原本 160 ms 的成因（雲端重跑多為 130～140 ms，見 `08-ipc/measurements.md`）。雲端無法重建 `10-userspace/04-kobject`，還要在使用者的機器跑一次 `tools/build-all.sh` 和 `verify/run.sh`。

T1–T6 已在 2026-12-22 全部完成。push `main` 必須另外問使用者。

- DONE: T1 2026-12-22 的改版已 commit 到本機，沒有 push。
- DONE: T2 34 回都量過，逐一核對主線剩下的十六進位值（2026-12-22）。
  計法：展開前可見的文字，不含程式碼區塊、「驗收」段落（§4 允許放位址）和 SVG 的 `<title>`（內容跟圖上標籤重複）。舊計法含後兩項，數字不能直接比較。同一計法下，Ch1-4 從 52 降到 31，Ch4-5 從 41 降到 18，Ch4-3 從 39 降到 7。
  - Ch1（第 1 回起）：8、13、20、31、35
  - Ch2（第 1 回起）：0、17、19、1、2、35
  - Ch3（第 1 回起）：15、34、2、18、5
  - Ch4（第 1 回起）：12、19、7、17、18、26
  - Ch5（第 1 回起）：50、6、2、13、17、2
  - Ch6（第 1 回起）：38、35、32、14、9、15
  留下的值屬於 3 類：會變化的狀態值與暫存器值；正文正在運算或比對的位元組與遮罩（例如 Ch5-1 的 `preempt`）；位址本身就是該回主題（Ch1-3 的 VMA／LMA、Ch1-5 的「全部都有固定位址」表、Ch2-6 的裝置位址、Ch6-1 的向量表格位）。
- DONE: T3 Ch7 code-story 6 回（2026-12-22）。build/check 6 頁 0 fail 0 warn，每一節都截圖看過，`verify/run.sh` 11 組全部 ok。實測值與未實測的部分寫在 `codestory/07-sync/measurements.md`。
- DONE: T4 Ch7 code-walkthrough（2026-12-22）：`codeviz/07-sync/` 的 intro（9 步）、overview（11 步）、`pend-wake.html`（23 步，`z_pend_curr` 與 `z_sched_wake`）。細看頁的 port 會和 `verify/ch07-lab.expected` 比對，不一致就產生失敗。`README.md` 已加 Ch7。
- DONE: T5 排版檢查（2026-12-22）。40 回、7 個目錄頁在 1100 與 500 寬都看過截圖。17 個圖解頁各看 5 個步驟，全部步驟另用腳本檢查標籤截斷與重疊，結果 0 個問題。修正：圖解頁連線標籤壓到文字；目錄頁窄螢幕右側被切；目錄頁簡介表格沒有樣式；窄螢幕呼叫鏈檔名與表格中文欄一字一行；程式碼略過行裡有註解結尾時，後面的行被當成註解上色（Ch4 第 1 回）。
- DONE: T6 前 3 處「未確認」已量到並改寫（2026-12-22），腳本 5 個：`verify/ch01-flash`、`ch01-heap`、`ch04-icount`、`ch04-icount-on`、`ch04-noicount`。
  - Ch1 第 3 回：flash 初值只在開機的 `memcpy` 被讀，之後 20 次 `k_sem_take` 期間沒有再被讀。
  - Ch1 第 5 回：`sys_heap_init` 在 heap 裡寫了 76 B，分 4 段。
  - Ch4 第 4 回：原本的推論不成立。原因是 `west` 帶的 `-icount …,sleep=off`，不是停頓期間計時器仍在走。
  - Ch3 第 3 回需要實體 lm3s6965，維持「未確認」。

以下項目等使用者要求或寫到該章時才做。

- TODO: 2026-12-25 使用者需求（2026-12-25 提出）：下載這個專案的讀者打開來用時，可以標記哪些內容學過、哪些沒學過。範圍（回／小節、手動標或上課後自動標、存在哪裡）還沒決定，做之前先跟使用者確認。建議：以小節為單位，用現有確認題的結果自動標，另可手動改，存在瀏覽器 localStorage。
- DONE: 2026-12-25 `tutor-voice` 的 6 個操作卡點，以及同一堂課記下的代送作答、換節空等、下課紀錄，都已修改（見同日決策）。
- DONE: 2026-12-25 語音上課的 2 次停頓已查出原因並修改（見同日決策「停頓」）。效果要在下一項的語音課驗證。
- TODO: 在真的語音通話驗證 `tutor-voice` 的修改：標號 1、2、3 是否跟得上講解；背景 `wait` 結束後 Claude 是否接話，而且不和使用者交錯；出題後是否馬上唸題、點選後幾秒開口（修改前 6.2 秒）、有 `pointed` 時是否不再跑 `point`、是否提早說出下一題。
  Priority: 1
  Next action: 上 1 節課，再用對話紀錄的時間戳比對。也試一次「上第 6 章第 2 回」和下課後接下一回。使用者另一份副本的舊服務要先更新並重啟（`status.remote` 要是 4）。

- DONE: 2026-12-25 題庫審題時發現的教材錯誤約 64 條全部修正（2026-12-25 使用者同意後合併到 `main`）。清單在 `codestory/HISTORY.md` 最後一節。
- TODO: 使用者 2026-12-25 回報語音家教「目前語音是不錯」，但想改用 Claude 自己的聲音。家教原型其餘試用（`tutor/README.md`），並決定 `tutor/SPEC.md` §9 的 6 個問題。
  Priority: 2
  Next action: 收到 skill 的 Note structure 後改 `tutor/lib/note.js`。
- TODO: Meta-IRQ（Ch5 第 2 回）只讀過原始碼，沒有實測。
  Priority: 3
  Next action: 需要另一個開 `NUM_METAIRQ_PRIORITIES` 的 build。
- TODO: 決定 `tools/` 的產生器修改要不要同步回 `~/.claude/skills`。目前兩邊各自維護，其他 tutor repo 用不到這次的改進。
  Priority: 3
  Next action: 等使用者決定。
- TODO: Ch1 overview 上待展開的 detail：「連結器怎麼算出兩個位址」（`linker.html`，VMA/LMA）。
  Priority: 3
  Next action: 使用者要求時才做（Ch1 的 CW 候選沒有標 detail 頁）。
- TODO: Ch2 overview 可再做的 detail（Ch2 的 CW 候選沒有標 detail 頁，未自動做）：「dtlib 怎麼合併同一個節點」（第 5–6 步，屬性清單的 before/after）、「DT_INST_REG_ADDR 一層層展開」（第 13–14 步）。
  Priority: 3
  Next action: 使用者要求時才做。
- TODO: Ch4 overview 上沒有展開的 drill：全部 10 個 drill 都落在 `pendsv.html`，沒有待展開項目。可再做的 detail（使用者要求時）：被中斷搶的換人（`z_arm_exc_exit` → PendSV），`B1` 的 hello_world 不會發生，需要另一個 sample。
  Priority: 3
  Next action: 使用者要求時才做。
- TODO: Ch3 overview 上兩個待展開的 detail 頁：「init_entry 陣列的走訪」（`init-levels.html`）、「兩塊堆疊的角色交換」（`stack-swap.html`）。
  Priority: 3
  Next action: 使用者要求時才做（Ch3 的 CW 候選沒有標 detail 頁）。
- TODO: 工具端可選增強（審查報告第三批剩餘項目）：`code-story` `check.js` 程式碼區塊大括號／`#if` 配對檢查。
  Priority: 3
  Next action: 目前 Ch1–Ch6 所有頁面已逐一核對無截斷，後續寫新章節若有需要再擴充工具腳本。

- TODO: `HARDENING_BASIC` 在重複歸還、寫超出範圍時是否觸發 `k_panic`，未實測（Ch9）。
  Priority: 3
  Next action: 在 `apps/heap` 暫存副本製造錯誤後用 GDB 停在 `z_fatal_error`。
- TODO: Ch9 審查剩下的 P2：`gen-intro.js:20` 下一步出現反黃空欄位、`gen-overview.js:88` 高亮行和圖不同步、`ch02-mem-slab.js:93` 睡眠路徑只有 cite；建議在 `ch03-chunk.js` 加「40／48／44 B」對照表。
  Priority: 3
  Next action: 使用者要求時再修。
- TODO: Ch10 剩下的 P2：`gen-stack.js` 的 xPSR 副本畫得比 `svc.S:367` 晚；建議第 3 回加「3 個返回位址」對照表。`arch_syscall_oops` 讀 `ssf_contents[3]` 是否超出特權堆疊頂端未確認（GDB 停在該處讀位址）。
  Priority: 3
  Next action: 使用者要求時再查。
- TODO: Ch15 的 lab 省 96 byte 而不是 100 byte，原因未確認（看 `worker_entry` 反組譯的 `sub sp`）。coredump 輸出格式可再做 detail 頁（使用者要求時）。
  Priority: 3
  Next action: 使用者要求時再查。
- TODO: `layout-check.js` 回報產生器模板的按鈕高度小於 32px。
  Priority: 3
  Next action: 8 章完成後改 `tools/` 的模板。

## Resolved debug summaries

（無）

## Handoff summary

- 2026-12-26：`fix/voice-handoff` 讓遠端語音上課每一輪都以畫面上的題目結束，尚未合併到 `main`。
- 2026-12-26：`feat/progress` 加上 `progress` 指令和 `.agents/skills.json`，已合併到 `main`。
- 2026-12-26：`fix/direct-voice-start` 讓「開始學習」在 Claude Code 和 Antigravity 都走直接互動，已合併到 `main`。
- 2026-12-25：工作位置改為 `~/orca/projects/zephyr_tutor`。build 目錄仍在 `~/zephyrproject`。下次跑 `verify/run.sh` 時，若位址和 `measurements.md` 不同，先確認是否因路徑改變。
- 2026-12-25：15 章全部完成。修缺陷開 `fix/<主題>` branch，合併到 `main` 前先問（本次 Ch8–Ch15 製作期間使用者授權直接 push `main`）。下文提到 `tutor` branch 的舊決策只是紀錄。
- Ch8 起各章有自己的 app（`apps/<名稱>`），build ID 見 `SPEC.md` §2。A53 的量測用 `verify/ch14-run.sh`。

Read first: `AGENTS.md`、`SPEC.md`，然後是本檔的 Open TODOs。
Current priority: 重啟服務，試 Open TODOs 第一項；上 1 節語音課，量作答到開口的秒數。
Do not repeat: 不要重新討論 source root 的選擇，也不要重新核對 OUTLINE 的路徑（2026-12-04 已完成）。
寫作時注意：cite 和 focus 的子字串不要含 tab；`skip` 的結尾取起點之後第一個符合的行；同一段裡重複的行（`#else`、`}`）用 `toNear` 或 skip 的第 3、4 個元素指定行號；flow 圖不要用 `hook` 這個 kind（會畫出 eBPF 徽章）；圖解產生器讀原始碼的預設編碼是 `utf8`；`.config` 沒列出的 `CONFIG_*` 一律視為沒定義，會反灰，不能當 focus。
