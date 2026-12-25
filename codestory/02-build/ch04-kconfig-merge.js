// 第 4 回：把設定片段合併成一份 .config
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const KC = 'zephyr/cmake/modules/kconfig.cmake';
const KP = 'zephyr/scripts/kconfig/kconfig.py';
const KL = 'zephyr/scripts/kconfig/kconfiglib.py';
const DEF = 'zephyr/boards/qemu/cortex_m3/qemu_cortex_m3_defconfig';
const PRJ = 'zephyr/samples/hello_world/prj.conf';
const CF = 'zephyr/cmake/modules/configuration_files.cmake';
const EXT = 'zephyr/cmake/modules/extensions.cmake';
const SER = 'zephyr/drivers/serial/CMakeLists.txt';

// 實驗的完整指令（west 這一條還沒有逐字跑過，頁面上標未確認）
const EXP = `printf 'CONFIG_MAIN_STACK_SIZE=2048\\n' &gt; /tmp/a.conf
west build -b qemu_cortex_m3 zephyr/samples/hello_world -d /tmp/build-exp --cmake-only -- -DEXTRA_CONF_FILE=/tmp/a.conf`;

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，<code>gen_defines.py</code> 把 UART0 的每個值寫成一行 <code>#define</code>，驅動的 <code>DT_INST_REG_ADDR(0)</code> 展開成 <code>1073790976U</code>，最後成為 flash 裡 <code>0x22c0</code> 的常數。DTS 這條線走完了。' +
    '設定清單的下一項是 <code>kconfig</code>：決定哪些功能要編進來、每個可調數值是多少，例如 <code>uart_stellaris.c</code> 要不要編、main 的堆疊要多大。')

  // ── 1 ────────────────────────────────────────────────
  .section('列出所有要合併的設定片段', {
    goal: 'CMake 得到一份有順序的片段清單：<code>B1</code> 是先 <code>qemu_cortex_m3_defconfig</code>、再 <code>prj.conf</code>。',
    problem: '<b>Kconfig</b> 是 Zephyr 的組態系統：一大堆名叫 <code>CONFIG_XXX</code> 的符號，每個是布林、整數、字串或十六進位。符號的定義散在各目錄的 <code>Kconfig</code> 檔裡（下一回），使用者只寫想改的那幾個，寫在「片段」檔裡，一行一個 <code>CONFIG_XXX=值</code>。' +
      '<code>B1</code> 至少有兩個人有意見：板子（要開序列埠和 console，也就是把 <code>printk</code> 的字送出去的那段程式）和應用程式（hello_world）。兩邊可能設定同一個符號。所以第一步是<b>把所有片段排成一張有順序的清單</b>，越後面的越優先。' })
  .p('<b>console</b> 是 Zephyr 裡負責把 <code>printk</code> 的字送出去的那段程式。<code>B1</code> 送到 UART0，第 6 回細看。',
     { cite: ['zephyr/drivers/console/uart_console.c', '__printk_hook_install(console_out);'] })
  .p('先看這兩個片段的內容。板子的 defconfig：')
  .code({
    file: DEF, fn: 'CONFIG_CONSOLE=y', end: 'CONFIG_SCHED_MULTIQ=y',
    focus: {
      ser: { has: 'CONFIG_SERIAL=y', refs: ['m-def'] },
      mq: { has: 'CONFIG_SCHED_MULTIQ=y', refs: ['m-def'] },
    },
  })
  .code({
    file: PRJ, fn: '# nothing here', end: '# nothing here',
    focus: { n: { has: '# nothing here', refs: ['m-prj'] } },
    note: 'hello_world 的 <code>prj.conf</code> 只有一行註解：應用程式沒有要改任何設定。<code>configuration_files</code> 模組預設就去應用程式目錄找 <code>prj.conf</code>，而且找不到會報錯（<code>REQUIRED</code>）。',
  })
  .p('<code>kconfig.cmake</code> 把各種來源的片段排成一張清單：')
  .code({
    file: KC, fn: 'set(', near: 358, end: '# Create a list of absolute paths to the .config sources from', to: ')', toNear: 368,
    focus: {
      bd: { has: '${BOARD_DEFCONFIG}', refs: ['m-def'] },
      cf: { has: '${CONF_FILE_AS_LIST}', refs: ['m-prj'] },
      ex: { has: '${EXTRA_CONF_FILE_AS_LIST}', refs: ['m-ext'] },
      cli: { has: '${EXTRA_KCONFIG_OPTIONS_FILE}', refs: ['m-cli'] },
    },
  })
  .p(`順序是固定的：${r('m-def', '板子的 defconfig')} 最前，接著板子的版本和擴充、${r('m-prj', '應用程式的 <code>CONF_FILE</code>')}（預設是 <code>prj.conf</code>；應用程式目錄裡有 <code>boards/&lt;板子名稱&gt;.conf</code> 時，會自動接在它後面，hello_world 沒有）、shield（插在板子上的擴充板）的、${r('m-ext', '<code>EXTRA_CONF_FILE</code>')}，` +
     `接著是${r('m-cli', '命令列上的 <code>-DCONFIG_XXX=…</code>')}（CMake 先把它們寫成一個暫存片段），${r('m-bin', '最後是 build 目錄裡的 <code>*.conf</code>')}。<code>B1</code> 只有板子的 defconfig 和 <code>prj.conf</code> 這兩項。`,
     { cite: [[CF, 'zephyr_file(CONF_FILES ${APPLICATION_CONFIG_DIR} KCONF CONF_FILE NAMES "prj.conf" SUFFIX ${FILE_SUFFIX} REQUIRED)'], [CF, 'zephyr_file(CONF_FILES ${APPLICATION_CONFIG_DIR}/boards KCONF CONF_FILE SUFFIX ${FILE_SUFFIX})']] })
  .fig({
    type: 'queue', id: 'frags',
    slots: [
      { id: 'm-def', label: 'defconfig', cls: 'meta' },
      { id: 'm-rev', label: '版本·擴充', cls: 'dim' },
      { id: 'm-prj', label: 'prj.conf', cls: 'data' },
      { id: 'm-sh', label: 'shield', cls: 'dim' },
      { id: 'm-ext', label: 'EXTRA', cls: 'dim' },
      { id: 'm-cli', label: '-DCONFIG', cls: 'dim' },
      { id: 'm-bin', label: 'build/*.conf', cls: 'dim' },
    ],
    ptrs: [ { id: 'm-p0', label: '先讀', at: 0 }, { id: 'm-p6', label: '最後讀＝最優先', at: 6 } ],
    caption: 'defconfig 指 <code>qemu_cortex_m3_defconfig</code>，EXTRA 指 <code>EXTRA_CONF_FILE</code>。灰色是 <code>B1</code> 沒有的來源。清單裡的每個檔案也會記進 <code>build_info.yml</code> 的 <code>kconfig.files</code>。',
  })
  .conclude('kconfig.cmake 依固定順序把板子 defconfig、應用程式 prj.conf、額外片段和命令列設定排成 merge_config_files；B1 的清單是 qemu_cortex_m3_defconfig、prj.conf。',
    { proof: '<code>build/build_info.yml</code>：<code>kconfig: files: [ …/boards/qemu/cortex_m3/qemu_cortex_m3_defconfig, …/samples/hello_world/prj.conf ]</code>，<code>user-files: [ …/prj.conf ]</code>',
      cite: [KC, 'build_info(kconfig files PATH ${input_configs})'] })

  // ── 2 ────────────────────────────────────────────────
  .section('讓後面的片段蓋過前面的', {
    goal: '同一個符號在兩個片段裡都有值時，最後讀到的那個生效，其他沒被提到的符號保持前面片段的值。',
    problem: '清單排好了，接著要一份一份讀進來。如果每讀一份就把設定整個清掉重來，最後只剩最後一份片段的內容，板子的 <code>CONFIG_SERIAL=y</code> 就不見了。' +
      '要的是<b>疊加</b>：第一份照常讀，之後每一份只改它提到的符號。' })
  .p('CMake 用 <code>execute_process</code> 啟動 <code>kconfig.py</code>，參數依序是 Kconfig 根檔、輸出的 <code>.config</code>、輸出的 <code>autoconf.h</code>、以及上一節的片段清單。<code>kconfig.py</code> 讀片段的方式：')
  .code({
    file: KP, fn: 'def main():', end: 'print(kconf.load_config(config, replace=False))',
    from: 'print("Parsing " + args.kconfig_file)',
    skip: [['    if args.handwritten_input_configs:', '    # Load files']],
    focus: {
      parse: { has: 'kconf = Kconfig(args.kconfig_file, warn_to_stderr=False, suppress_traceback=True)' },
      first: { has: 'print(kconf.load_config(args.configs_in[0]))', refs: ['o-def'], state: 'ov:讀完第一份' },
      rest: { has: 'print(kconf.load_config(config, replace=False))', refs: ['o-a'], state: 'ov:讀完全部' },
    },
  })
  .p(`第一份片段用預設的 <code>replace=True</code>：先把所有符號標成「沒被設定過」，再讀入 ${r('o-def', '<code>SERIAL</code>')} 與 ${r('o-con', '<code>CONSOLE</code>')}。其餘的用 <code>replace=False</code>：不清除，直接把讀到的值設上去，例如實驗裡把 ${r('o-a', '<code>MAIN_STACK_SIZE</code> 改成 2048')}。同一個符號被設兩次，後設的值就是它的「使用者值」。kconfiglib 的說明寫得很直接：載入一行 <code>CONFIG_FOO=…</code> 等於對 <code>FOO</code> 呼叫一次 <code>set_value()</code>。`,
     { cite: [KL, 'Loads symbol values from a file in the .config format. Equivalent to'] })
  .fig({
    type: 'memory', id: 'ov', title: '3 個符號的使用者值（實驗：多加一個 a.conf）',
    states: [
      { name: '讀完第一份', note: '讀完 qemu_cortex_m3_defconfig（replace=True）', regions: [
        { id: 'o-def', label: 'SERIAL', sub: 'y（defconfig）', w: 4, cls: 'meta' },
        { id: 'o-con', label: 'CONSOLE', sub: 'y（defconfig）', w: 4, cls: 'meta' },
        { id: 'o-a', label: 'MAIN_STACK_SIZE', sub: '（沒人設）→ 預設 1024', w: 5, cls: 'free' } ] },
      { name: '讀完全部', note: '再讀 prj.conf、a.conf（replace=False）：只有 a.conf 提到的符號被改', regions: [
        { id: 'o-def', label: 'SERIAL', sub: 'y（defconfig）', w: 4, cls: 'meta' },
        { id: 'o-con', label: 'CONSOLE', sub: 'y（defconfig）', w: 4, cls: 'meta' },
        { id: 'o-a', label: 'MAIN_STACK_SIZE', sub: '2048（a.conf:1）', w: 5, cls: 'hot' } ] },
    ],
    caption: '<code>B1</code> 本身的 prj.conf 是空的，所以這裡用實驗多加一個只有 <code>CONFIG_MAIN_STACK_SIZE=2048</code> 的 a.conf，看後面的片段怎麼蓋過預設值。',
  })
  .aside('本章的「實驗」都是另開一個 build 目錄，只設定、不編譯，不會動到 <code>B1</code> 的 <code>build</code>。以 a.conf 為例，在 <code>~/zephyrproject</code> 執行：' +
     '<div class="code"><pre style="padding:8px 14px">' + EXP + '</pre></div>' +
     '未確認：這條指令是完整形式，沒有逐字跑過。確認方法：log 要有 <code>Merged configuration \'/tmp/a.conf\'</code>，<code>/tmp/build-exp/zephyr/.config</code> 要有 <code>CONFIG_MAIN_STACK_SIZE=2048</code>。',
     { kind: 'note', title: '自己做這個實驗' })
  .aside('第二次設定（build 目錄已有 <code>.config</code>）通常不會重新合併：<code>kconfig.cmake</code> 把所有片段、合併後的 <code>zephyr.dts</code> 和所有 Kconfig 檔的 <b>MD5</b>（檔案內容的雜湊指紋，改一個字指紋就會變）串起來存在 <code>.cmake.dotconfig.checksum</code>。全部沒變，就把 <code>input_configs</code> 換成 <code>.config</code> 自己。第 1 回重跑 <code>--cmake-only</code> 時 log 印的是 <code>Loaded configuration \'…/build/zephyr/.config\'</code> 和 <code>No change to configuration</code>，就是這條路。這也代表：你用 <b>menuconfig</b>（在終端機裡用互動選單勾選 Kconfig 設定的工具）改過的 <code>.config</code>，只要這些檔案都沒變，就不會被片段蓋掉。<br>' +
     '同一批檔案也登記在 CMake 的 <code>CMAKE_CONFIGURE_DEPENDS</code>（DTS 檔由 <code>dts.cmake</code> 登記）。所以改了它們之後只下 <code>west build</code>，Ninja 也會先重跑設定，再編譯。',
     { kind: 'deep' })
  .aside('<b>menuconfig</b> 是在終端機裡用選單改 Kconfig 設定的工具，它直接改 build 目錄裡的 <code>.config</code>。下次設定時，要片段、DTS、Kconfig 檔<b>三者都沒變</b>，這份 <code>.config</code> 才會沿用。' +
     '只改一個 overlay，合併後的 <code>zephyr.dts</code> 就變了，<code>.config</code> 會從片段重新產生，<b>menuconfig 的改動會不見</b>。另外，<code>-p always</code> 會先清空 build 目錄，<code>.config</code> 也一起刪掉（第 1 回第 2 節），所以帶著它重新 build，改動一定不見。想留下的設定要寫進 <code>prj.conf</code>。',
     { kind: 'warn', title: 'menuconfig 的改動什麼時候會不見' })
  .conclude('kconfig.py 先用 replace=True 載入第一份片段，其餘用 replace=False 疊加，同一個符號後設的值生效；多加 a.conf 後 MAIN_STACK_SIZE 從 1024 變成 2048。',
    { proof: 'a.conf 實驗 <code>west build … --cmake-only -- -DEXTRA_CONF_FILE=a.conf</code>：log 依序 <code>Loaded configuration \'…/qemu_cortex_m3_defconfig\'</code>、<code>Merged configuration \'…/prj.conf\'</code>、<code>Merged configuration \'…/a.conf\'</code>；<code>.config</code> 得到 <code>CONFIG_MAIN_STACK_SIZE=2048</code>，<code>.config-trace.json</code> 記錄來源 <code>[\'assign\', [\'…/a.conf\', 1]]</code>（<code>B1</code> 本身是 <code>[\'default\', [\'…/kernel/Kconfig\', 144]]</code>）',
      cite: [[KC, 'set(config_checksum_files ${config_checksum_files};${ZEPHYR_DTS})'], [KC, 'set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS', 495]] })

  // ── 3 ────────────────────────────────────────────────
  .section('讓寫錯的片段停在設定階段', {
    goal: '片段裡指派一個不存在的符號時，設定階段就失敗，不會帶著錯誤的組態繼續編譯。',
    problem: '片段是人手寫的。拼錯一個字（<code>CONFIG_SERIL=y</code>），kconfiglib 會發現沒有這個符號，然後……忽略它？如果只是忽略，你以為開了序列埠，實際上沒開，要等到執行時沒有輸出才發現。' +
      '另一種情況是值「沒設進去」：你寫 <code>=y</code>，但它依賴的東西沒開，最後還是 <code>n</code>。這兩種錯都必須在<b>設定階段</b>就讓人看到。' })
  .code({
    file: KP, fn: 'def main():', end: 'err("Aborting due to Kconfig warnings")',
    from: 'kconf.warn_assign_undef = True',
    skip: [['        # prj.conf may override settings from the board configuration, so', 'print(kconf.load_config(config, replace=False))'],
           ['        # Check that there are no assignments to promptless symbols, which', '        # when using an old configuration and updating Kconfig files.'],
           ['        check_assigned_choice_values(kconf)', '    warn_only = r"warning:.*set more than once."']],
    focus: {
      undef: { has: 'kconf.warn_assign_undef = True', refs: ['w-d'] },
      chk: { has: 'check_assigned_sym_values(kconf)', refs: ['w-b'] },
      loop: { has: 'for warning in kconf.warnings:', refs: ['w-d'] },
      err: { has: 'err("Aborting due to Kconfig warnings")', refs: ['w-d'] },
    },
  })
  .p(`手寫的片段（CMake 傳 <code>--handwritten-input-configs</code>）會打開 ${r('w-d', '<code>warn_assign_undef</code>')}：指派不存在的符號，kconfiglib 會在 <code>kconf.warnings</code> 裡加一條。` +
     `<b><code>kconf.warnings</code> 不是空的，就 <code>err()</code> 中止</b>（只有用了 <code>FORCED_CONF_FILE</code> 時，「set more than once」這種警告例外，只印不中止）。另外，片段指派沒有提示文字的符號，<code>check_no_promptless_assign</code> 會直接 <code>err()</code> 中止。` +
     `「值沒設進去」則由 ${r('w-b', '<code>check_assigned_sym_values</code>')} 檢查，它用的是 <code>kconfig.py</code> 自己的 <code>warn()</code>，只印出來，原始碼註解說「暫時保持為警告」。`,
     { cite: [[KP, '        # different value than the one it was assigned. Keep that one as just a'], [KP, 'warn_only = r"warning:.*set more than once."'], [KP, 'is assigned in a configuration file, but is not directly']] })
  .fig({
    type: 'table', id: 'warn',
    cols: ['實驗片段', 'kconfig.py 的輸出', '結果'],
    rows: [
      { id: 'w-d', cells: ['<code>CONFIG_NO_SUCH_THING=y</code>', '<code>warning: attempt to assign the value \'y\' to the undefined symbol NO_SUCH_THING</code><br><code>error: Aborting due to Kconfig warnings</code>', '設定失敗，CMake 停在 <code>kconfig.cmake</code>'], cls: 'bad' },
      { id: 'w-b', cells: ['<code>CONFIG_SERIAL=n</code>', '<code>warning: UART_CONSOLE … was assigned the value \'y\' but got the value \'n\'. Check these unsatisfied dependencies: SERIAL (=n), SERIAL_HAS_DRIVER (=n).</code>', '設定成功，console 被關掉'], cls: 'info' },
    ],
    caption: '兩個實驗的做法和第 2 節的 a.conf 一樣。第二個實驗裡，<code>UART_CONSOLE=y</code> 是板子 defconfig 指派的，它依賴的 <code>SERIAL</code> 被後面的片段關掉。',
  })
  .aside('<code>B1</code> 沒有設 <code>KCONFIG_WARNING_AS_ERROR</code>。設了它，<code>kconfig.cmake</code> 會多傳 <code>--warning-as-error</code>，連「值沒設進去」的 <code>warn()</code> 也會中止。<br>' +
     '<code>kconfig.py</code> 在真正寫檔之前，先對 <code>os.devnull</code> 呼叫一次 <code>write_config</code>，強迫每個符號都算一次值。原始碼註解說，目的是讓計算過程中產生的警告都先出現，有錯就一個輸出檔都不寫。',
     { kind: 'deep' })
  .conclude('指派到不存在的符號會進 kconf.warnings，kconfig.py 印出後以 Aborting due to Kconfig warnings 中止；值被依賴關掉只印警告，設定照樣完成。',
    { proof: '實驗 d.conf（<code>CONFIG_NO_SUCH_THING=y</code>）：<code>west build</code> 回傳 1，log 有 <code>error: Aborting due to Kconfig warnings</code>、<code>CMake Error at …/kconfig.cmake:488</code>；實驗 b.conf（<code>CONFIG_SERIAL=n</code>）：回傳 0，<code>.config</code> 有 <code># CONFIG_SERIAL is not set</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把結果寫成兩種格式', {
    goal: '合併後的組態寫成兩個檔案：給工具讀的 <code>.config</code>，和給 C 讀的 <code>autoconf.h</code>。',
    problem: '組態要被兩種讀者使用。CMake 和下次的 kconfig.py 要知道每個符號的值，包括「明確是 n」；C 程式則需要能在 <code>#if</code> 裡判斷的巨集。' +
      'C 的前處理器最方便的判斷是「這個巨集有沒有定義」，所以 <code>n</code> 最好的表示法是<b>根本不定義</b>。兩種讀者的需求不同，所以寫兩種格式。' })
  .code({
    file: KP, fn: 'def main():', end: 'print(kconf.write_autoconf(args.header_out))',
    from: '    # Write the merged configuration and the C header',
    focus: {
      cfg: { has: 'print(kconf.write_config(args.config_out))', refs: ['f-cfg'] },
      ac: { has: 'print(kconf.write_autoconf(args.header_out))', refs: ['f-cfg'] },
    },
  })
  .code({
    file: KL, fn: '    def _autoconf_contents(self, header):', end: '        return "".join(chunks)',
    from: '        for sym in self.unique_defined_syms:',
    skip: [['            # _write_to_conf is determined when the value is calculated. This', "            # (though it's likely to keep working)."]],
    focus: {
      skipn: { has: 'if not sym._write_to_conf:', refs: ['f-n'] },
      y: { has: 'if val == "y":', refs: ['f-y'] },
      str: { has: "add('#define {}{} \"{}\"\\n'", refs: ['f-s'] },
      num: { has: 'add("#define {}{} {}\\n"', refs: ['f-i'] },
    },
  })
  .p(`布林值 ${r('f-y', '<code>y</code>')} 寫成 <code>#define CONFIG_X 1</code>；<code>n</code> 什麼都不寫，所以 <code>#ifdef</code> 和 <code>IS_ENABLED()</code>（Zephyr 的巨集：符號有 <code>#define</code> 成 1 就得 1，否則得 0，可以寫在一般的 <code>if</code> 裡）都判斷得出來。` +
     `${r('f-s', '字串')}保留引號，${r('f-i', '整數和十六進位')}直接寫數字。看不見、也沒有值的符號（<code>_write_to_conf</code> 為假），兩個檔案都不寫。`)
  .fig({
    type: 'table', id: 'fmt',
    cols: ['符號', '<code>.config</code>（給工具）', '<code>autoconf.h</code>（給 C）'],
    rows: [
      { id: 'f-y', cells: ['UART_STELLARIS', '<code>CONFIG_UART_STELLARIS=y</code>', '<code>#define CONFIG_UART_STELLARIS 1</code>'], cls: 'hot' },
      { id: 'f-n', cells: ['UART_INTERRUPT_DRIVEN', '<code># CONFIG_UART_INTERRUPT_DRIVEN is not set</code>', '（沒有這一行）'], cls: 'dim' },
      { id: 'f-i', cells: ['MAIN_STACK_SIZE', '<code>CONFIG_MAIN_STACK_SIZE=1024</code>', '<code>#define CONFIG_MAIN_STACK_SIZE 1024</code>'] },
      { id: 'f-s', cells: ['BOOT_BANNER_STRING', '<code>CONFIG_BOOT_BANNER_STRING="Booting Zephyr OS build"</code>', '<code>#define CONFIG_BOOT_BANNER_STRING "Booting Zephyr OS build"</code>'] },
      { id: 'f-cfg', cells: ['（統計）', '284 行設值、422 行 <code>is not set</code>', '284 行 <code>#define</code>'], cls: 'meta' },
    ],
    caption: '<code>.config</code> 有值的行數和 <code>autoconf.h</code> 的 <code>#define</code> 一樣多；422 個 n 只出現在 <code>.config</code>。這些總數會隨你的 workspace 裝了哪些 module 而不同，「設值行數 = <code>#define</code> 數」這個關係不變。',
  })
  .conclude('kconfig.py 寫出 .config（每個有值的符號一行，n 寫成 is not set）和 autoconf.h（只寫非 n 的符號）；B1 是 284 個值、422 個 n、284 個 #define。',
    { proof: '<code>grep -c "^CONFIG_" build/zephyr/.config</code> → 284；<code>grep -c "is not set"</code> → 422；<code>grep -c "^#define CONFIG_" …/autoconf.h</code> → 284。fresh 設定的 log：<code>Configuration saved to \'…/zephyr/.config\'</code>、<code>Kconfig header saved to \'…/autoconf.h\'</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('讓 CMake 也拿到每個符號的值', {
    goal: 'CMake 裡出現變數 <code>CONFIG_UART_STELLARIS</code>，值是 <code>y</code>；它決定 <code>uart_stellaris.c</code> 要不要加進建置。',
    problem: '<code>autoconf.h</code> 只能影響「已經在編譯的 C 檔裡面」的內容。但「哪些 C 檔要編」是 CMake 決定的：<code>B1</code> 根本沒有 Ethernet 驅動的 <code>.o</code>。' +
      'CMake 不會讀 C 標頭檔，所以 <code>kconfig.cmake</code> 還要做一件事：<b>把 <code>.config</code> 讀回 CMake，變成一個個 CMake 變數</b>。' })
  .code({
    file: EXT, fn: 'function(import_kconfig prefix kconfig_fragment)', end: '  endwhile()',
    to: '    endif()', toNear: 2765,
    from: '  while(dot_config_content)',
    skip: [['    # Match content to first newline', '    set(dot_config_content "${CMAKE_MATCH_2}")'],
           ['      # Matched a normal value assignment, like: CONFIG_NET_BUF=y', '      # and we only match the first character. This is to align with Kconfiglib.'],
           ['    else()', '    # target property will be unset.', 2737],
           ['      if(DEFINED IMPORT_KCONFIG_TARGET)', '      else()', 2746, 2748],
           ['    # Otherwise, the variable/property will be set to the provided value.', '    else()', 2755, 2763]],
    focus: {
      eq: { has: 'if("${line}" MATCHES "^(${prefix}[^=]+)=([ymn]|.+$)")', refs: ['i-y'] },
      ns: { has: 'elseif("${line}" MATCHES "^# (${prefix}[^ ]+) is not set")', refs: ['i-n'] },
      un: { has: 'unset("${CONF_VARIABLE_NAME}" PARENT_SCOPE)', refs: ['i-n'] },
      set: { has: 'set("${CONF_VARIABLE_NAME}" "${CONF_VARIABLE_VALUE}" PARENT_SCOPE)', refs: ['i-y'] },
    },
  })
  .p(`<code>import_kconfig(CONFIG_ .config)</code> 一行一行讀：${r('i-y', '<code>CONFIG_X=值</code>')} 變成 CMake 變數 <code>CONFIG_X</code>；${r('i-n', '<code>is not set</code>')} 被當成 <code>n</code>，對應的變數被 <code>unset</code>。` +
     '於是各目錄的 <code>CMakeLists.txt</code> 就能這樣寫：')
  .code({
    file: SER, fn: 'zephyr_library_sources_ifdef(CONFIG_UART_STELLARIS uart_stellaris.c)', end: 'zephyr_library_sources_ifdef(CONFIG_UART_STELLARIS uart_stellaris.c)',
    focus: { st: { has: 'zephyr_library_sources_ifdef(CONFIG_UART_STELLARIS uart_stellaris.c)', refs: ['i-y'] } },
  })
  .fig({
    type: 'flow', id: 'imp',
    nodes: [
      { id: 'i-cfg', label: '.config', sub: '284 值 · 422 n', kind: 'mem', col: 0, row: 0 },
      { id: 'i-y', label: 'UART_STELLARIS', sub: 'CMake 變數 = y', kind: 'code', col: 1, row: 0 },
      { id: 'i-n', label: 'ETH_STELLARIS', sub: '沒有這個變數', kind: 'note', col: 1, row: 1 },
      { id: 'i-src', label: 'uart_stellaris.c', sub: '加進 drivers__serial', kind: 'ok', col: 2, row: 0 },
      { id: 'i-skip', label: 'eth_stellaris.c', sub: '不編', kind: 'bad', col: 2, row: 1 },
    ],
    edges: [
      { from: 'i-cfg', to: 'i-y', kind: 'data' },
      { from: 'i-cfg', to: 'i-n', kind: 'data', route: 'vh' },
      { from: 'i-y', to: 'i-src', kind: 'call' },
      { from: 'i-n', to: 'i-skip', kind: 'drop' },
    ],
    caption: '節點名稱省略了 CONFIG_ 前綴。<code>_ifdef</code> 成立的檔案加進建置，不成立的不編。<code>ETH_STELLARIS</code> 那條線只表示「查不到」：<code>.config</code> 裡沒有這一行；就算寫成 <code>is not set</code>，<code>import_kconfig</code> 也會把變數 <code>unset</code>，結果一樣。同一份 .config 決定兩件事：CMake 編哪些檔（這一節），C 檔裡編哪些行（autoconf.h，第 6 回）。',
  })
  .conclude('kconfig.cmake 用 import_kconfig 把 .config 讀成 CMake 變數；CONFIG_UART_STELLARIS=y 讓 zephyr_library_sources_ifdef 把 uart_stellaris.c 加進建置。',
    { proof: '<code>compile_commands.json</code> 有 <code>…/drivers/serial/uart_stellaris.c</code> 一筆，共 106 筆編譯單元；<code>grep eth_stellaris compile_commands.json</code> 沒有結果。<code>B1</code> 的 <code>.config</code> 沒有 <code>CONFIG_ETH_STELLARIS</code> 這一行：它在 <code>if ETH_DRIVER</code> 區塊裡，<code>ETH_DRIVER</code> 依賴 <code>NETWORKING</code>，而 <code>.config</code> 是 <code># CONFIG_NETWORKING is not set</code>',
      cite: [['zephyr/drivers/ethernet/Kconfig', 'depends on NETWORKING'], [KC, 'import_kconfig(${KCONFIG_NAMESPACE} ${DOTCONFIG})']] })

  .verify('<ol>' +
    '<li>片段清單：<code>build_info.yml</code> 的 <code>kconfig.files</code> 依序是 <code>qemu_cortex_m3_defconfig</code>、<code>prj.conf</code>。</li>' +
    '<li>合併：fresh 設定 log 印出 <code>Loaded configuration \'…/qemu_cortex_m3_defconfig\'</code> 接著 <code>Merged configuration \'…/prj.conf\'</code>；加 a.conf 的實驗中 <code>MAIN_STACK_SIZE</code> 被後面的片段改成 2048。</li>' +
    '<li>中止條件：未定義符號的實驗以 <code>error: Aborting due to Kconfig warnings</code> 失敗；依賴不滿足的實驗只有警告。</li>' +
    '<li>兩種輸出：<code>.config</code> 284 個值、422 個 <code>is not set</code>；<code>autoconf.h</code> 284 個 <code>#define</code>。</li>' +
    '<li>回到 CMake：<code>uart_stellaris.c</code> 在 <code>compile_commands.json</code> 裡，<code>eth_stellaris.c</code> 不在。</li></ol>')
  .next('這一回只看了「使用者寫了什麼」。可是 <code>B1</code> 的片段只指派了 4 個符號，<code>.config</code> 卻有 284 個值。<code>CONFIG_UART_STELLARIS=y</code> 沒有任何片段寫它，它是怎麼變成 y 的？下一回走進 5343 個 Kconfig 檔，看一個符號的值怎麼算出來，以及它怎麼讀到上一回的 <code>edt.pickle</code>。')
  .emit();
