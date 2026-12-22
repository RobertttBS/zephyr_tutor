# Ch2 實測值與製作紀錄

2026-12-22 從 `.ai/RECORD.md` 移來，內容沒有改寫。文中的 scratchpad 腳本已不存在；可重跑的量測在 `verify/`。

### 2026-12-04: Ch2 回目表（6 回）與 /goal 直接製作

Status: Accepted（先依 /goal「完成 ch 02」直接製作；2026-12-04 完成後使用者確認回目表）
Decision: 6 回，順序跟 CMake 實際執行順序（DTS 先於 Kconfig，與 OUTLINE 列的順序相反）：1 west→cmake 與模組清單、2 DTS 疊成樹（dtlib/edtlib）、3 gen_defines 與 DT_* 巨集、4 Kconfig 片段合併、5 Kconfig 符號解析（含 DTS→Kconfig）、6 兩份產物進入編譯（大完結）。主角 UART0。
Evidence（2026-12-04）: dry-run `west -v build -n -p always …` 印出 pristine/cmake/cmake --build 三條指令；`--cmake-only` 重跑後 4 個產物 shasum 不變；scratchpad 實驗（`west build --cmake-only -d <scratch>`，非 build ID）：fresh 設定的 `.config`、`devicetree_generated.h` 與 B1 相同；a.conf `MAIN_STACK_SIZE=2048` 覆蓋成功（trace=assign a.conf:1）；b.conf `SERIAL=n` 只出 warning（UART_CONSOLE assigned y got n）不中止；d.conf 未定義符號 → `error: Aborting due to Kconfig warnings`；c.overlay 關 uart0 → `DT_N_INST_0_ti_stellaris_uart` 改指 uart1、NUM_OKAY=3→2。`uart_stellaris_dev_cfg_0`@0x22c0 = {0x4000c000, 0x00b71b00}；`uart_stellaris_dev_data_0`=0x1c200；`console_out` 載入常數 0x2124（`__device_dts_ord_18`）。

- Date: 2026-12-04
  Outcome: Ch2 依使用者貼上的審閱意見修正 7 個錯誤、補 4 處脈絡、加 5 處易懂說明。重點：disabled 節點也有 `DT_N_INST_*`（okay 排前、disabled 排後；只有 `DT_INST_FOREACH_STATUS_OKAY` 只列 okay），修正 ch03、series.json、overview 2 個 answer；ch05 驗收補 283≠284 的原因（`CONFIG_COMPILER_OPT` 空字串在 trace 記成 unset）與重跑 `--cmake-only` 後 `assign` 變 506；ch04 中止條件補 `check_no_promptless_assign` 與 `FORCED_CONF_FILE` 例外；ch06 指令表補 `bx lr`。
  Verification: code-story build 6 回 + check.js 0 fail 0 warn；codeviz build ok（2 頁 check ok）；ch03 §3、ch04 §5、ch06 §4 截圖目視正常。證據：scratchpad expC `DT_N_INST_2_ti_stellaris_uart DT_N_S_soc_S_uart_4000c000`；objdump `1d9c: bx lr`；fresh2 trace Counter。

- Date: 2026-12-04
  Outcome: Ch2 完成。code-story `codestory/02-build/` 6 回（west→cmake 15 分、DTS 疊樹 19 分、DT 巨集 16 分、Kconfig 合併 14 分、Kconfig 解析 17 分、大完結 14 分）；code-walkthrough `codeviz/02-build/` intro（8 步 concept）＋ overview（14 步 narr，4 個 lane）。README 加 Ch2 列。OUTLINE Ch2 補 ⚠（執行順序 DTS 先於 Kconfig、節點名是 uart@ 不是 serial@）。
  Verification: SPEC §5：(1) 回目表於完成後經使用者確認（2026-12-04）；(2)(3) build.js 0 fail、check.js 6 頁 0 fail 0 warn；(4) 每回至少 2 節 headless Chrome 截圖，修了截斷與重疊（ch01 流程圖、ch04 佇列與流程圖、ch05 select 與 DT 流程圖、ch06 總圖、目錄地圖、codeviz 的 cfg 方框與連線）；(5) GDB 實跑 1 次（斷點 console_out、`*0x1d9a`：dev=0x2124、config=0x22c0、r3=0x4000c000、r1=0x2a）、QEMU 實跑 1 次（Booting banner + Hello World）；(6) 本檔已更新。`?main` 只靠結構保證（deep aside 沒有被後文引用），未逐頁目視。
  Evidence 補充：`gcc -E -P` 展開 uart_stellaris.c 得 `.uart = (volatile struct _uart *)1073790976U`；`compile_commands.json` 106 筆，`-imacros …/autoconf.h` 與 `-I …/include/generated` 皆 106/106；`sources.txt` 5343 個 Kconfig 檔；Kconfig.dts 4160 個 DT_HAS_*，11 個為 y；.config-trace 來源分布 assign 4、default 210、select 66、imply 3、unset 423。
