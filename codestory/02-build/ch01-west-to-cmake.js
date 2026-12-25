// 第 1 回：把一條 west build 拆成設定和建置兩步
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const BP = 'zephyr/scripts/west_commands/build.py';
const ZC = 'zephyr/scripts/west_commands/zcmake.py';
const HW = 'zephyr/samples/hello_world/CMakeLists.txt';
const ZCF = 'zephyr/share/zephyr-package/cmake/ZephyrConfig.cmake';
const ZD = 'zephyr/cmake/modules/zephyr_default.cmake';
const KC = 'zephyr/cmake/modules/kernel.cmake';
const KCF = 'zephyr/cmake/modules/kconfig.cmake';

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('把命令列參數翻成一條 cmake 指令', {
    goal: '<code>west build -b qemu_cortex_m3 zephyr/samples/hello_world -d build</code> 變成一條 CMake 看得懂的指令。',
    problem: 'Zephyr 的建置系統是 <b>CMake</b>：一個「產生建置系統」的工具，它讀 <code>CMakeLists.txt</code>，寫出給 Ninja（真正逐一呼叫編譯器的建置執行器，只重編有變動的檔案）用的 <code>build.ninja</code>，自己不編譯任何檔案。' +
      'CMake 不認識 <code>-b</code>、<code>-d</code> 這些 west 的參數，它要的是：建置目錄在哪（<code>-B</code>）、原始碼在哪（<code>-S</code>）、產生哪一種建置檔（<code>-G</code>），以及板子是哪一塊（Zephyr 自己定義的變數 <code>BOARD</code>）。' +
      '所以你可以猜：west 要做的第一件事，就是<b>把自己的參數一一翻成 CMake 的 <code>-B</code>、<code>-S</code>、<code>-G</code>、<code>-D</code></b>。' })
  .p('翻譯發生在 <code>build.py</code> 的 <code>_run_cmake</code>：')
  .code({
    file: BP, fn: 'def _run_cmake(self, board, origin):',
    end: 'run_cmake(final_cmake_args, dry_run=self.args.dry_run, env=cmake_env)',
    skip: [['if board is None and self.config.getboolean', "\"'west config build.board_warn false'\")"],
           ['if self.args.snippets:', '# self.args.sysbuild == False or config sysbuild False'],
           ['# Invoke CMake from the current working directory', '# west build -- -DOVERLAY_CONFIG=relative-path.conf'],
           ['properties = python_properties()', "final_cmake_args.extend([f'-DWEST_PYTHON_PROPERTIES"]],
    focus: {
      board: { has: "cmake_opts = [f'-DBOARD={board}']", refs: ['a-b'] },
      extra: { has: 'cmake_opts.extend(self.args.cmake_opts)', refs: ['a-x'] },
      src: { has: "cmake_opts.extend([f'-S{self.source_dir}'])", refs: ['a-s'] },
      bdir: { has: "f'-B{self.build_dir}',", refs: ['a-d'] },
      gen: { has: 'f\'-G{self.config.get("build.generator", default=DEFAULT_CMAKE_GENERATOR)}\',', refs: ['a-g'] },
      run: { has: 'run_cmake(final_cmake_args, dry_run=self.args.dry_run, env=cmake_env)' },
    },
  })
  .p(`逐行對回問題：${r('a-b', '<code>-b qemu_cortex_m3</code>')} 變成 <code>-DBOARD=qemu_cortex_m3</code>；` +
     `${r('a-s', '原始碼目錄')} 變成 <code>-S</code>；${r('a-d', '<code>-d build</code>')} 變成 <code>-B</code>；` +
     `${r('a-g', '<code>-G</code>')} 沒有人指定，就用預設的 <code>Ninja</code>。命令列上 <code>--</code> 後面的東西（<code>B1</code> 的 ${r('a-x', '<code>-DCMAKE_EXPORT_COMPILE_COMMANDS=ON</code>')}）原封不動接在後面。` +
     '最後 <code>run_cmake</code> 用 <code>shutil.which(\'cmake\')</code> 找到的 cmake 執行這串參數。',
     { cite: [ZC, "cmake = shutil.which('cmake')"] })
  .fig({
    type: 'table', id: 'args',
    cols: ['west 的參數', 'cmake 的參數', '誰處理它'],
    rows: [
      { id: 'a-b', cells: ['<code>-b qemu_cortex_m3</code>', '<code>-DBOARD=qemu_cortex_m3</code>', 'Zephyr 的 <code>boards</code> 模組（第 4 節）'] },
      { id: 'a-s', cells: ['<code>zephyr/samples/hello_world</code>', '<code>-S…/hello_world</code>', 'CMake：從這裡讀 <code>CMakeLists.txt</code>'] },
      { id: 'a-d', cells: ['<code>-d build</code>', '<code>-B…/build</code>', 'CMake：產物都寫在這裡'] },
      { id: 'a-g', cells: ['（沒寫）', '<code>-GNinja</code>', 'CMake：寫出 <code>build.ninja</code>'] },
      { id: 'a-x', cells: ['<code>-- -DCMAKE_EXPORT_COMPILE_COMMANDS=ON</code>', '原樣附加', 'CMake'], cls: 'dim' },
    ],
    caption: '另外 4 個 <code>-DWEST_*</code>（Python 路徑、Python 版本資訊、workspace 頂端、west 版本）是 west 自己加的，讓 CMake 用同一個 Python。',
  })
  .aside('<code>B1</code> 加的 <code>-DCMAKE_EXPORT_COMPILE_COMMANDS=ON</code> 其實是多餘的：Zephyr 的 <code>kernel.cmake</code> 會用 <code>FORCE</code> 把它設成 <code>TRUE</code>，原因寫在註解裡：<code>gen_app_partitions.py</code> 要靠 <code>compile_commands.json</code> 找 object 檔。' +
     '<br><code>origin</code> 是板子名稱的來源。板子名稱如果是從 <code>CMakeCache.txt</code> 讀回來的（第二次 build 沒寫 <code>-b</code>），west 就不再加 <code>-DBOARD</code>，因為 cache 裡已經有了。',
     { kind: 'deep' })
  .conclude('west 把 -b、-d、來源目錄和預設的 Ninja 翻成 -DBOARD、-B、-S、-G，加上 -- 之後的參數，組成一條 cmake 指令。',
    { proof: '<code>west -v build -n -p always -b qemu_cortex_m3 zephyr/samples/hello_world -d build -- -DCMAKE_EXPORT_COMPILE_COMMANDS=ON</code>（<code>-n</code> 只印不跑）→ <code>Dry run: cmake -DWEST_PYTHON=… -DWEST_TOPDIR=~/zephyrproject -DWEST_VERSION=1.5.0 -B~/zephyrproject/build -GNinja … -DBOARD=qemu_cortex_m3 -DCMAKE_EXPORT_COMPILE_COMMANDS=ON -S~/zephyrproject/zephyr/samples/hello_world</code>',
      cite: [KC, 'set(CMAKE_EXPORT_COMPILE_COMMANDS TRUE CACHE BOOL'] })

  // ── 2 ────────────────────────────────────────────────
  .section('只在需要時重跑設定，再執行建置', {
    goal: '除了加 <code>--cmake-only</code>（只設定、不建置），west 每次都執行建置；設定階段只在第一次、要求乾淨重建、指定要重跑（<code>--cmake-only</code>、<code>-c</code>）、或多給了 CMake 參數時才執行。',
    problem: '上一節的 cmake 指令只做「設定」：讀 <code>CMakeLists.txt</code>、跑 DTS 和 Kconfig 的腳本、寫出 <code>build.ninja</code>。<code>B1</code> 重跑一次設定要 3.8 秒。' +
      '改了一個 <code>.c</code> 檔，設定的結果不會變，沒必要重跑；可是 build 目錄還不存在、或你要求乾淨重建時，就一定要跑。' +
      '所以 west 需要一個開關 <code>run_cmake</code>：<b>先判斷要不要設定，再建置</b>。' })
  .code({
    file: BP, fn: 'def do_run(self, args, remainder):',
    end: 'self._run_build(args.target, args.domain)',
    from: 'if is_zephyr_build(self.build_dir):',
    skip: [['self.source_dir = self._find_source_dir()', 'self._resolve_test_item(board)']],
    focus: {
      chk: { has: 'if is_zephyr_build(self.build_dir):', refs: ['f-q'] },
      pri: { has: "if pristine == 'always':", refs: ['f-q'] },
      opt: { has: 'if (self.args.cmake or self.args.cmake_opts or', refs: ['f-q'] },
      fresh: { has: 'self.run_cmake = True', near: 260, refs: ['f-q'] },
      cm: { has: 'self._run_cmake(board, origin)', refs: ['f-cm'] },
      bd: { has: 'self._run_build(args.target, args.domain)', refs: ['f-bd'] },
    },
  })
  .p(`${r('f-q', '<code>is_zephyr_build</code>')} 看 build 目錄裡有沒有一份帶 <code>ZEPHYR_BASE</code> 的 <code>CMakeCache.txt</code>。沒有，就${r('f-q', '一定要設定')}。` +
     `有的話，只在 ${r('f-q', '<code>-p always</code>')}（先清空 build 目錄）、${r('f-q', '<code>--cmake-only</code> 或 <code>-c</code>')}（指定要重跑設定），或 ${r('f-q', '多給了 CMake 參數')}（<code>--</code> 後面的，或 <code>--shield</code> 這類選項）時才重跑設定。` +
     `<code>_run_cmake</code> 一開頭就檢查 <code>run_cmake</code>，是 <code>False</code> 就直接返回；${r('f-bd', '<code>_run_build</code>')} 則每次都執行，只有加了 <code>--cmake-only</code> 才會在設定完就返回。`,
     { cite: [['zephyr/scripts/west_commands/build_helpers.py', 'def is_zephyr_build(path):'], [KCF, '# Force CMAKE configure when the Kconfig sources or configuration files changes.']] })
  .code({
    file: ZC, fn: 'def run_build(build_directory, **kwargs):', end: "return run_cmake(['--build', build_directory] + extra_args, env=cmake_env, **kwargs)",
    skip: [['    try:', 'pass # Ignore']],
    focus: { doc: { has: ':param build_directory: runs "cmake --build build_directory"', refs: ['f-bd'] },
             run: { has: "return run_cmake(['--build', build_directory]", refs: ['f-bd'] } },
    note: '建置也透過 cmake：<code>cmake --build build</code> 再叫 Ninja 執行 <code>build.ninja</code>。',
  })
  .fig({
    type: 'flow', id: 'gate',
    nodes: [
      { id: 'f-q', label: '要重跑設定嗎？', sub: '第一次 · -p always · 多給參數', kind: 'note', col: 0, row: 0 },
      { id: 'f-cm', label: '_run_cmake', sub: 'cmake -B -S -G -D…', kind: 'code', col: 1, row: 0 },
      { id: 'f-bd', label: '_run_build', sub: 'cmake --build build', kind: 'ok', col: 1, row: 1 },
    ],
    edges: [
      { from: 'f-q', to: 'f-cm', kind: 'call', label: '是' },
      { from: 'f-cm', to: 'f-bd', kind: 'call' },
      { from: 'f-q', to: 'f-bd', kind: 'pass', label: '否', route: 'vh' },
    ],
    caption: '沒有加 <code>--cmake-only</code> 時，走哪條路最後都會到 <code>_run_build</code>。判斷那一格省略了 <code>--cmake-only</code> 和 <code>-c</code>：它們也會讓設定重跑。設定被 west 跳過時，Ninja 自己也會在 <code>CMakeLists.txt</code>、DTS 檔、Kconfig 檔或片段改過時先重跑 CMake。',
  })
  .aside('<code>B1</code> 的建置指令有 <code>-p always</code>，所以 build 目錄已經存在時，west 會先執行 <code>cmake -P zephyr/cmake/pristine.cmake</code> 把它清空，再走「第一次」那條路。乾淨重建的判斷還有 <code>build.pristine=auto</code> 這個設定：換了板子或來源目錄時自動清空，<code>B1</code> 沒用到。',
     { kind: 'deep' })
  .conclude('west 用 run_cmake 決定要不要重跑 CMake 設定，再執行 cmake --build（加 --cmake-only 才不建置）；build 目錄已存在時，B1 的 -p always 讓它依序跑 pristine、設定、建置三條指令。',
    { proof: 'build 目錄已存在時，同一條 dry-run 依序印出 3 行（第一次建置沒有 pristine 這一行）：<code>cmake -DBINARY_DIR=…/build -DSOURCE_DIR=…/hello_world -P …/pristine.cmake</code>、上一節的設定指令、<code>cmake --build ~/zephyrproject/build --</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓應用程式的 CMakeLists 找到 Zephyr', {
    goal: 'CMake 讀完 hello_world 的 <code>CMakeLists.txt</code> 第一段，就已經把 Zephyr 的整套設定流程載入進來。',
    problem: 'CMake 從 <code>-S</code> 指定的目錄讀 <code>CMakeLists.txt</code>，也就是 <code>samples/hello_world/CMakeLists.txt</code>。這個檔案是應用程式的，它不知道板子、DTS、Kconfig 在哪裡。' +
      '應用程式不可能每個都自己寫一遍這些流程。CMake 有一個標準的機制叫 <code>find_package</code>：去找一個叫 <code>&lt;名字&gt;Config.cmake</code> 的檔案並執行它。所以猜得到：<b>hello_world 只要一行 <code>find_package(Zephyr)</code>，剩下的交給 Zephyr 的 Config 檔</b>。' })
  .code({
    file: HW, fn: 'cmake_minimum_required(VERSION 3.28.0)', end: 'target_sources(app PRIVATE src/main.c)',
    focus: {
      fp: { has: 'find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})', refs: ['c-fp'] },
      pr: { has: 'project(hello_world)', refs: ['c-pr'] },
      ts: { has: 'target_sources(app PRIVATE src/main.c)', refs: ['c-ts'] },
    },
  })
  .p(`整個應用程式只有 4 行指令。${r('c-fp', '<code>find_package(Zephyr …)</code>')} 找到 <code>zephyr/share/zephyr-package/cmake/ZephyrConfig.cmake</code> 並執行它；` +
     `${r('c-ts', '<code>target_sources(app …)</code>')} 把 <code>main.c</code> 加進一個叫 <code>app</code> 的 library，這個 library 是 Zephyr 在 <code>find_package</code> 裡建好的。` +
     `所以<b>順序不能倒</b>：<code>find_package</code> 必須在 <code>target_sources</code> 之前。ZephyrConfig.cmake 在確定 <code>ZEPHYR_BASE</code> 之後，載入 <code>zephyr_default</code>：`)
  .code({
    file: ZCF, fn: 'if(NOT NO_BOILERPLATE)', end: 'include(zephyr_default NO_POLICY_SCOPE)',
    focus: { inc: { has: 'include(zephyr_default NO_POLICY_SCOPE)', refs: ['c-zd'] } },
  })
  .fig({
    type: 'chain', id: 'fp',
    items: [
      { id: 'c-hw', fn: 'samples/hello_world/CMakeLists.txt', depth: 0 },
      { id: 'c-fp', fn: 'find_package(Zephyr)', file: 'CMakeLists.txt', depth: 1 },
      { id: 'c-cfg', fn: 'ZephyrConfig.cmake', file: 'share/zephyr-package/cmake', depth: 2 },
      { id: 'c-zd', fn: 'include(zephyr_default)', file: 'cmake/modules', depth: 3, cls: 'hot', note: '下一節：按清單載入模組' },
      { id: 'c-pr', fn: 'project(hello_world)', file: 'CMakeLists.txt', depth: 1, cls: 'dim', note: 'find_package 結束後才執行' },
      { id: 'c-ts', fn: 'target_sources(app … main.c)', file: 'CMakeLists.txt', depth: 1 },
    ],
    caption: '由上往下是實際執行順序：find_package(Zephyr) 把整套 Zephyr 模組載完之後，才回到 hello_world 的最後兩行。',
  })
  .aside('<code>find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})</code> 的 <code>HINTS</code> 只是提示：環境變數 <code>ZEPHYR_BASE</code> 有設，就先去那裡找。用 west 建置時，west 會先設好這個環境變數，ZephyrConfig.cmake 就直接採用。所以 <code>B1</code> 第一次設定的 log 會印 <code>Loading Zephyr default modules (Zephyr base).</code>。環境變數和 CMake cache 裡都沒有這個值時，ZephyrConfig.cmake 才會看專案放在哪個目錄，自己推算。',
     { kind: 'deep' })
  .conclude('hello_world 的 CMakeLists 只寫了 find_package(Zephyr)；CMake 執行 ZephyrConfig.cmake，再 include zephyr_default，Zephyr 的流程從這裡開始。',
    { proof: '設定階段 log 第 3、6 行：<code>-- Application: ~/zephyrproject/zephyr/samples/hello_world</code>、<code>-- Zephyr version: 4.5.99 (~/zephyrproject/zephyr)</code>（這兩行都由 <code>zephyr_default</code> 和它載入的 <code>version</code> 模組印出）',
      cite: [[ZD, 'message(STATUS "Application: ${APPLICATION_SOURCE_DIR}")'], [ZCF, 'if((NOT DEFINED ZEPHYR_BASE) AND (DEFINED ENV_ZEPHYR_BASE))']] })

  // ── 4 ────────────────────────────────────────────────
  .section('按固定順序載入 Zephyr 的模組', {
    goal: '板子、DTS、Kconfig、架構、SoC（單晶片系統：CPU 和週邊做在同一顆晶片上）這些設定步驟，每次都用同一個順序執行，DTS 一定在 Kconfig 之前。',
    problem: '設定階段要做很多件事：認出板子、處理 DTS、處理 Kconfig、決定架構和 SoC。它們彼此有依賴：不知道板子，就找不到板子的 <code>.dts</code>；Kconfig 有些預設值要讀 DTS 的結果（第 5 回）。' +
      '如果每件事寫在不同地方、各自被 include，順序就很難保證。所以 <code>zephyr_default</code> 需要<b>一份有順序的清單，再用一個迴圈依序執行</b>。' })
  .code({
    file: ZD, fn: 'list(APPEND zephyr_cmake_modules python)', end: 'list(APPEND zephyr_cmake_modules soc)',
    skip: [['# Load Zephyr extensions', 'list(APPEND zephyr_cmake_modules zephyr_module)'],
           ['# Include board specific device-tree flags before parsing.', 'list(APPEND zephyr_cmake_modules "\\${pre_dt_board}")']],
    focus: {
      bd: { has: 'list(APPEND zephyr_cmake_modules boards)', refs: ['q-bd'] },
      dts: { has: 'list(APPEND zephyr_cmake_modules dts)', refs: ['q-dts'] },
      kc: { has: 'list(APPEND zephyr_cmake_modules kconfig)', refs: ['q-kc'] },
      why: { has: '# DTS should be close to kconfig because CONFIG_ variables from' },
    },
  })
  .p(`清單只是一個 CMake list：每一行 <code>list(APPEND …)</code> 在最後面加一個名字。${r('q-bd', '<code>boards</code>')} 排在前面，認出 <code>qemu_cortex_m3</code>；` +
     `${r('q-dts', '<code>dts</code>')} 緊接在 ${r('q-kc', '<code>kconfig</code>')} 之前，原始碼註解說原因是「Kconfig 和 DTS 的 <code>CONFIG_</code> 變數要同時可用」。接著看執行清單的迴圈：`)
  .code({
    file: ZD, fn: 'foreach(module IN LISTS zephyr_cmake_modules)', end: 'include(kernel)',
    skip: [['# Ensures any module of type', '# contains a variable, like'], ['list(REMOVE_ITEM SUB_COMPONENTS ${module})', 'endforeach()']],
    focus: {
      inc: { has: 'include(${module})', near: 115, refs: ['q-dts', 'q-kc'] },
      init: { has: 'cmake_language(CALL ${module}_init)', refs: ['q-dts'] },
      kern: { has: 'include(kernel)', refs: ['q-kern'] },
    },
  })
  .p('<code>include(${module})</code> 執行 <code>cmake/modules/&lt;名字&gt;.cmake</code>。如果模組定義了一個叫 <code>&lt;名字&gt;_init</code> 的函式，迴圈接著呼叫它：<code>dts.cmake</code> 就是把所有工作放在 <code>dts_init</code> 裡（第 2 回）。' +
     `清單跑完之後，${r('q-kern', '<code>include(kernel)</code>')} 才呼叫 <code>project(Zephyr-Kernel)</code>，這時 CMake 才去偵測 C 編譯器。`,
     { cite: [KC, 'project(Zephyr-Kernel VERSION ${PROJECT_VERSION})'] })
  .fig({
    type: 'queue', id: 'mods',
    slots: [
      { id: 'q-py', label: 'python …', cls: 'dim' },
      { id: 'q-bd', label: 'boards', cls: 'meta' },
      { id: 'q-hw', label: 'hwm_v2 …', cls: 'dim' },
      { id: 'q-dts', label: 'dts', cls: 'hot' },
      { id: 'q-kc', label: 'kconfig', cls: 'hot' },
      { id: 'q-arch', label: 'arch', cls: 'dim' },
      { id: 'q-soc', label: 'soc', cls: 'dim' },
      { id: 'q-kern', label: 'kernel', cls: 'ok' },
    ],
    ptrs: [ { id: 'q-p', label: 'foreach 依序 include', at: 3 } ],
    caption: '清單共 20 項（含 <code>pre_dt_board</code>），這裡只畫本章會用到的。本章第 2、3 回講 <code>dts</code>，第 4、5 回講 <code>kconfig</code>。',
  })
  .aside('迴圈裡的 <code>SUB_COMPONENTS</code> 是給只想要部分流程的人用的：<code>find_package(Zephyr COMPONENTS dts)</code> 只跑到 <code>dts</code> 就 <code>return()</code>。hello_world 沒指定，所以跑完整份清單。<br>' +
     '<code>string(CONFIGURE …)</code> 做兩次，是為了展開像 <code>${BOARD_DIR}/pre_dt_board.cmake</code> 這種本身帶變數的項目（原始碼註解有寫）。',
     { kind: 'deep' })
  .conclude('zephyr_default 用一份有順序的清單 include 每個模組並呼叫它的 _init；boards 先認板子，dts 先跑，kconfig 接著跑，最後 kernel 才偵測編譯器。',
    { proof: '<code>west build -d build --cmake-only</code> 的 log 順序：<code>-- Board: qemu_cortex_m3</code> → <code>-- Found BOARD.dts</code> → <code>-- Generated devicetree_generated.h</code> → <code>Parsing …/zephyr/Kconfig</code> → （全新 build 才有的）<code>-- The C compiler identification is GNU 14.3.0</code>' })

  .verify('<ol>' +
    '<li>dry-run 印出的設定指令含 <code>-B…/build</code>、<code>-GNinja</code>、<code>-DBOARD=qemu_cortex_m3</code>、<code>-S…/hello_world</code>，建置指令是 <code>cmake --build …/build</code>：命令列已拆成兩步。</li>' +
    '<li><code>build/CMakeCache.txt</code>：<code>BOARD:STRING=qemu_cortex_m3</code>、<code>CMAKE_GENERATOR:INTERNAL=Ninja</code>、<code>APPLICATION_SOURCE_DIR:PATH=…/samples/hello_world</code>：設定階段把這次的選擇存進 cache，下次不帶 <code>-b</code> 也找得回來。</li>' +
    '<li><code>build/build_info.yml</code> 記下原始命令 <code>west build -p always -b qemu_cortex_m3 zephyr/samples/hello_world -d build -- -DCMAKE_EXPORT_COMPILE_COMMANDS=ON</code>，以及 DTS 檔 <code>qemu_cortex_m3.dts</code>、Kconfig 片段 <code>qemu_cortex_m3_defconfig</code> 和 <code>prj.conf</code>：下兩回和第 4 回會用到這三個檔案。</li>' +
    '<li>設定階段 log 中，<code>Generated devicetree_generated.h</code> 在 <code>Parsing …/Kconfig</code> 之前：DTS 模組先於 Kconfig 模組執行。</li>' +
    '<li>重跑一次 <code>--cmake-only</code>（一定會重跑設定，第 2 節）再建置，<code>zephyr.elf</code>、<code>.config</code>、<code>autoconf.h</code>、<code>devicetree_generated.h</code> 的 shasum 都沒變（<code>shasum -c</code> 4 個 OK）：設定階段的產物是可重現的。</li>' +
    '</ol>')
  .next('設定階段的第一個主角是 <code>dts</code> 模組。它手上有板子的 <code>qemu_cortex_m3.dts</code>，但 UART0 的位址寫在另一個檔案 <code>lm3s6965.dtsi</code> 裡，而且那裡寫的是 <code>status = "disabled"</code>。下一回，我們把這兩個檔案疊成一棵樹，看 UART0 怎麼被打開。')
  .emit();
