// 第 5 回：決定每一個 Kconfig 符號的值
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const KR = 'zephyr/Kconfig';
const KZ = 'zephyr/Kconfig.zephyr';
const KDTS = 'zephyr/dts/Kconfig';
const SER = 'zephyr/drivers/serial/Kconfig';
const STL = 'zephyr/drivers/serial/Kconfig.stellaris';
const KL = 'zephyr/scripts/kconfig/kconfiglib.py';
const KP = 'zephyr/scripts/kconfig/kconfig.py';
const KF = 'zephyr/scripts/kconfig/kconfigfunctions.py';
const GK = 'zephyr/scripts/dts/gen_driver_kconfig_dts.py';
const KC = 'zephyr/cmake/modules/kconfig.cmake';
const AK = 'zephyr/arch/Kconfig';
const LM = 'zephyr/soc/ti/lm3s6965/Kconfig.defconfig';
const CON = 'zephyr/drivers/console/Kconfig';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，<code>kconfig.py</code> 把 <code>qemu_cortex_m3_defconfig</code> 和 <code>prj.conf</code> 疊起來，寫出 <code>.config</code>（284 個值、422 個 n）和 <code>autoconf.h</code>，CMake 再用 <code>import_kconfig</code> 拿到 <code>CONFIG_UART_STELLARIS=y</code>，把 <code>uart_stellaris.c</code> 加進建置。' +
    '可是 <code>B1</code> 的片段只指派了 4 個符號（<code>CONSOLE</code>、<code>UART_CONSOLE</code>、<code>SERIAL</code>、<code>SCHED_MULTIQ</code>），其餘 280 個值是怎麼來的？')

  // ── 1 ────────────────────────────────────────────────
  .section('把散在各目錄的定義接成一棵樹', {
    goal: 'kconfiglib 從一個根檔出發，讀進 5343 個 Kconfig 檔，其中包括 <code>drivers/serial/Kconfig.stellaris</code>。',
    problem: '每個符號的定義（型別、預設值、依賴）寫在它所屬程式碼旁邊的 <code>Kconfig</code> 檔裡：序列埠驅動的寫在 <code>drivers/serial/</code>，核心的寫在 <code>kernel/</code>。這樣驅動作者只改自己的目錄。' +
      '但 kconfiglib 需要看到<b>所有</b>符號，才能算出彼此依賴的值。所以要有一個根檔，用類似 <code>#include</code> 的指令一層一層把其他檔案接進來。' })
  .p('根檔就是 <code>kconfig.py</code> 的第一個參數 <code>zephyr/Kconfig</code>，它只有一行有用的內容：')
  .code({
    file: KR, fn: 'mainmenu "Zephyr Kernel Configuration"', end: 'source "Kconfig.zephyr"',
    focus: { src: { has: 'source "Kconfig.zephyr"', refs: ['k-z'] } },
  })
  .code({
    file: KZ, fn: 'source "Kconfig.constants"', end: 'source "subsys/Kconfig"',
    skip: [['# Include Kconfig.defconfig files first so that they can override defaults and', 'endmenu']],
    focus: {
      dts: { has: 'source "dts/Kconfig"', refs: ['k-dts'] },
      why: { has: '# This should be sourced early since the autogen Kconfig.dts options', refs: ['k-dts'] },
      drv: { has: 'source "drivers/Kconfig"', refs: ['k-drv'] },
    },
  })
  .p(`<code>source "路徑"</code> 是 Kconfig 語言的指令：把另一個 Kconfig 檔的內容接在這裡，路徑相對於 Zephyr 根目錄；<code>rsource</code> 則相對於目前這個檔案。` +
     `${r('k-dts', '<code>dts/Kconfig</code>')} 排在很前面，它再 <code>osource</code>（檔案不存在也不報錯）build 目錄裡產生的 <code>Kconfig.dts</code>，這個檔案第 4 節再看。` +
     `${r('k-drv', '<code>drivers/Kconfig</code>')} 接進 <code>drivers/serial/Kconfig</code>，後者在 <code>if SERIAL</code> 區塊裡用 <code>rsource "Kconfig.stellaris"</code> 接進我們的主角。`,
     { cite: [[KDTS, 'osource "$(KCONFIG_BINARY_DIR)/Kconfig.dts"'], [SER, 'rsource "Kconfig.stellaris"']] })
  .fig({
    type: 'chain', id: 'tree',
    items: [
      { id: 'k-root', fn: 'zephyr/Kconfig', file: 'kconfig.py 的第一個參數', depth: 0 },
      { id: 'k-z', fn: 'Kconfig.zephyr', file: 'source', depth: 1 },
      { id: 'k-dts', fn: 'dts/Kconfig → build/Kconfig/Kconfig.dts', file: 'source → osource', depth: 2, note: '4160 個 DT_HAS_*（第 4 節）' },
      { id: 'k-drv', fn: 'drivers/Kconfig', file: 'source', depth: 2 },
      { id: 'k-ser', fn: 'drivers/serial/Kconfig', file: 'source', depth: 3, note: 'menuconfig SERIAL · if SERIAL' },
      { id: 'k-stl', fn: 'drivers/serial/Kconfig.stellaris', file: 'rsource', depth: 4, cls: 'hot', note: 'config UART_STELLARIS' },
    ],
    caption: '縮排代表 source 載入層次；被包在 if SERIAL 底下的 Kconfig.stellaris 會自動繼承 SERIAL 這個依賴條件。',
  })
  .aside('Kconfig 檔的位置在樹裡有意義：被接在 <code>if SERIAL … endif</code> 之間的所有符號，都自動多一個依賴 <code>SERIAL</code>（第 2 節會看到這個效果）。<br>' +
     '<code>Kconfig.zephyr</code> 註解提到，各層的 <code>Kconfig.defconfig</code>（板子、SoC）要先被接進來，因為同一個符號可以在多處定義，kconfiglib 採用「第一個條件成立的 <code>default</code>」。<code>B1</code> 的 <code>CONFIG_NUM_IRQS=43</code> 就是 <code>soc/ti/lm3s6965/Kconfig.defconfig</code> 先定的預設值。',
     { kind: 'deep' })
  .conclude('kconfiglib 從 zephyr/Kconfig 出發，沿著 source、rsource、osource 讀進整棵樹；B1 一共解析 5343 個 Kconfig 檔，Kconfig.stellaris 在 if SERIAL 底下。',
    { proof: '<code>build/zephyr/kconfig/sources.txt</code>（<code>kconfig.py</code> 寫出、已去重的檔案清單）共 5343 行，含 <code>…/build/Kconfig/Kconfig.dts</code>、<code>…/zephyr/Kconfig</code>、<code>…/drivers/serial/Kconfig.stellaris</code>；設定 log 第一行 <code>Parsing ~/zephyrproject/zephyr/Kconfig</code>',
      cite: [LM, 'default 43'] })

  // ── 2 ────────────────────────────────────────────────
  .section('讓沒人指派的符號自己算出值', {
    goal: '沒有任何片段寫 <code>CONFIG_UART_STELLARIS</code>，它仍然算出 <code>y</code>。',
    problem: '使用者只寫想改的符號。其餘符號必須有規則自己決定值，而且要合理：Stellaris 的 UART 驅動，應該在「板子上真的有這種 UART、而且序列埠子系統有開」時才開，其他板子不能開。' +
      '所以一個符號的定義要包含兩樣東西：<b>預設值</b>，以及<b>依賴條件</b>；依賴不滿足時，不管預設值是什麼都必須是 n。' })
  .code({
    file: STL, fn: 'config UART_STELLARIS', end: 'select SERIAL_SUPPORT_INTERRUPT',
    focus: {
      pr: { has: 'bool "Stellaris serial driver"', refs: ['d-vis'] },
      df: { has: 'default y', refs: ['d-def'] },
      dep: { has: 'depends on DT_HAS_TI_STELLARIS_UART_ENABLED', refs: ['d-dep'] },
    },
  })
  .p(`<code>bool "…"</code> 表示型別是布林，而且有一段提示文字，所以使用者看得到、可以改它。${r('d-def', '<code>default y</code>')} 是預設值，${r('d-dep', '<code>depends on</code>')} 是依賴。` +
     '別忘了它被接在 <code>if SERIAL</code> 裡面。kconfiglib 在讀完整棵樹之後，會把每個符號的依賴（含外層 <code>if</code> 的條件）<b>AND 進它的每一個 <code>default</code> 條件</b>：')
  .code({
    file: KL, fn: '    def _propagate_deps(self, node, visible_if):', end: '                                   for target, cond, loc in cur.selects]',
    from: '                # Propagate dependencies to defaults',
    skip: [['                # Propagate dependencies to ranges', '                                  for low, high, cond, loc in cur.ranges]']],
    focus: {
      df: { has: 'cur.defaults = [(default, self._make_and(cond, dep), loc)', refs: ['d-def', 'd-dep'] },
      sel: { has: 'cur.selects = [(target, self._make_and(cond, dep), loc)', refs: ['d-dep'] },
    },
  })
  .p('所以 <code>UART_STELLARIS</code> 的預設值實際上是「<code>y</code>，條件 <code>DT_HAS_TI_STELLARIS_UART_ENABLED &amp;&amp; SERIAL</code>」。算值時：')
  .code({
    file: KL, fn: '    def tri_value(self):', near: 4475, end: '# Weak reverse dependencies are only considered if our', to: 'break', toNear: 4519,
    from: '        vis = self.visibility',
    focus: {
      vis: { has: 'vis = self.visibility', refs: ['d-vis'] },
      user: { has: 'if vis and self.user_value is not None:', refs: ['d-vis'] },
      loop: { has: 'for default, cond, loc in self.defaults:', refs: ['d-def'] },
      min: { has: 'val = min(expr_value(default), dep_val)', refs: ['d-res'] },
    },
  })
  .p(`先看${r('d-vis', '使用者能不能改、有沒有改')}：看得到又有使用者值，就用使用者值（但不超過可見度）。<code>UART_STELLARIS</code> 沒人指派，就走預設值：依序找第一個${r('d-def', '條件成立')}的 <code>default</code>，值取「預設值」和「條件值」中較小的（kconfiglib 源自 Linux，把 <code>n</code> 關閉、<code>m</code> 獨立模組、<code>y</code> 編入映像這三態存成整數 <code>0</code>、<code>1</code>、<code>2</code>；Zephyr 一般只用 <code>n</code> 和 <code>y</code>，但沿用這套 <code>min</code>、<code>max</code> 比大小運算）。` +
     `<code>B1</code> 的 <code>SERIAL=y</code>、<code>DT_HAS_TI_STELLARIS_UART_ENABLED=y</code>，條件是 y，所以 ${r('d-res', '<code>UART_STELLARIS</code> = min(y, y) = y')}。`)
  .fig({
    type: 'table', id: 'calc',
    cols: ['步驟', 'UART_STELLARIS', '說明'],
    rows: [
      { id: 'd-vis', cells: ['使用者值？', '沒有', '2 個片段都沒提到它'], cls: 'dim' },
      { id: 'd-dep', cells: ['依賴（含 <code>if SERIAL</code>）', '<code>DT_HAS_…_UART_ENABLED</code>=y <code>&amp;&amp;</code> <code>SERIAL</code>=y → y', 'SERIAL 來自板子 defconfig；DT_HAS 來自 DTS（第 4 節）'] },
      { id: 'd-def', cells: ['第一個成立的 default', '<code>default y</code> if y', '條件已含依賴'] },
      { id: 'd-res', cells: ['結果', '<b>y</b>', '<code>.config-trace.json</code>：<code>default</code>，<code>Kconfig.stellaris:5</code>'], cls: 'hot' },
    ],
    caption: 'kconfiglib 由上往下依序求值：沒有使用者指派時，取第一個條件（含外層 if 與 depends on）成立的 default。',
  })
  .aside('「可見度」是提示文字的條件值，同樣 AND 了依賴。依賴不成立時可見度是 n，這時就算使用者寫了 <code>=y</code> 也會被 <code>min(user_value, vis)</code> 壓成 n，這正是上一回 <code>UART_CONSOLE</code> 實驗「assigned y but got n」的原因。<br>' +
     '<code>tri_value</code> 的結果會被快取在 <code>_cached_tri_val</code>，某個符號的值改變時，kconfiglib 會把依賴它的符號的快取清掉（<code>_rec_invalidate</code>）。',
     { kind: 'deep' })
  .conclude('UART_STELLARIS 沒有使用者值，kconfiglib 取第一個條件成立的 default；外層 if SERIAL 和 depends on 已 AND 進條件，兩者都是 y，所以結果是 y。',
    { proof: '<code>build/zephyr/.config-trace.json</code> 中 <code>[\'CONFIG_UART_STELLARIS\', \'y\', \'bool\', \'y\', \'default\', [\'…/drivers/serial/Kconfig.stellaris\', 5]]</code>（欄位：名稱、可見、型別、值、來源種類、來源位置）' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓一個驅動把它提供的能力標示出來', {
    goal: '<code>UART_STELLARIS</code> 一開，<code>SERIAL_HAS_DRIVER</code> 就跟著變成 y；它是 <code>UART_CONSOLE</code> 能成立的前提。',
    problem: '<code>UART_CONSOLE</code>（把 console 輸出送到 UART）需要「至少有一個序列埠驅動」。可是 console 的 Kconfig 不可能列出所有 UART 驅動的名字，新增一個驅動就得改一次 console。' +
      '反過來比較合理：<b>由驅動宣告「我提供了序列埠驅動」</b>，console 只依賴這個宣告。<code>SERIAL_HAS_DRIVER</code> 就是這個宣告，它沒有提示文字，使用者不能直接設，只能被別人拉起來。' })
  .code({
    file: SER, fn: 'config SERIAL_HAS_DRIVER', end: '	  by other drivers which are dependent on serial.'.trim(),
    focus: { b: { has: 'config SERIAL_HAS_DRIVER', refs: ['s-has'] } },
  })
  .p('沒有提示文字的符號也不能在片段裡指派：在 <code>prj.conf</code> 硬寫 <code>CONFIG_SERIAL_HAS_DRIVER=y</code>，<code>kconfig.py</code> 的 <code>check_no_promptless_assign</code> 會中止設定（第 4 回第 3 節）。',
     { cite: ['zephyr/scripts/kconfig/kconfig.py', 'is assigned in a configuration file, but is not directly'] })
  .p(`<code>SERIAL_HAS_DRIVER</code> 只寫了 <code>bool</code>，沒有提示文字，也沒有 <code>default</code>。讓它變成 y 的是上一節 <code>UART_STELLARIS</code> 裡的 <code>select SERIAL_HAS_DRIVER</code>。kconfiglib 把每個 <code>select</code> 記到被選符號的 <code>rev_dep</code>（反向依賴）：`)
  .code({
    file: KL, fn: '    def _add_props_to_sym(self, node):', end: '                self._make_and(sym, cond))',
    from: '        # Modify the reverse dependencies of the selected symbol',
    focus: { rev: { has: 'target.rev_dep = self._make_or(', refs: ['s-has'] } },
  })
  .code({
    file: KL, fn: '    def tri_value(self):', near: 4475, end: 'self._origin = _T_SELECT, None # expanded later',
    from: '            # Reverse (select-related) dependencies take precedence',
    focus: {
      max: { has: 'val = max(dep_val, val)', near: 4534, refs: ['s-has'] },
      warn: { has: 'self._warn_select_unsatisfied_deps()' },
    },
  })
  .p(`${r('s-has', '<code>rev_dep</code>')} 是所有「誰 select 了我、在什麼條件下」的 OR。算值時它<b>優先於預設值</b>：結果取兩者較大的。` +
     `所以 ${r('s-has', '<code>SERIAL_HAS_DRIVER</code>')} = max(<code>UART_STELLARIS &amp;&amp; DT_HAS… &amp;&amp; SERIAL</code>, n) = y。接著 console 的條件就成立了：`)
  .code({
    file: CON, fn: 'config UART_CONSOLE', near: 42, end: 'select CONSOLE_HAS_DRIVER',
    focus: { dep: { has: 'depends on SERIAL && SERIAL_HAS_DRIVER', refs: ['s-con'] } },
  })
  .fig({
    type: 'flow', id: 'sel',
    nodes: [
      { id: 's-ser', label: 'SERIAL', sub: 'y（defconfig）', kind: 'note', col: 0, row: 0 },
      { id: 's-dts', label: 'DT_HAS_…_UART', sub: 'y（DTS）', kind: 'note', col: 0, row: 1 },
      { id: 's-stl', label: 'UART_STELLARIS', sub: 'default y', kind: 'code', col: 1, row: 0 },
      { id: 's-has', label: 'SERIAL_HAS_DRIVER', sub: 'rev_dep 成立 → y', kind: 'mem', col: 2, row: 0 },
      { id: 's-con', label: 'UART_CONSOLE', sub: 'y（defconfig）', kind: 'ok', col: 2, row: 1 },
    ],
    edges: [
      { from: 's-ser', to: 's-stl', kind: 'data' },
      { from: 's-dts', to: 's-stl', kind: 'data', route: 'hv' },
      { from: 's-stl', to: 's-has', kind: 'call', label: 'select' },
      { from: 's-has', to: 's-con', kind: 'data' },
    ],
    caption: 'UART_CONSOLE 依賴 SERIAL 和 SERIAL_HAS_DRIVER（SERIAL 那條線省略未畫）。上一回的實驗把 SERIAL 關掉，整條鏈都斷了，UART_CONSOLE 雖然被指派 y，結果仍是 n。',
  })
  .p('到這裡可以整理了：決定一個 bool 符號值的力量一共有五種。先用一個<b>三層心智模型</b>記住它們的角色：' +
     '第一層是<b>天花板</b>（<code>depends on</code>）：不成立時，使用者的 <code>=y</code> 和 <code>default y</code> 都沒用，結果是 <code>n</code>。使用者值還要多過一道門：符號要<b>有提示文字</b>才看得見（可見度 <code>vis</code> 不為 0），片段才能設它。這道門<b>只擋使用者值</b>：沒有提示文字的符號 <code>vis</code> 永遠是 0，但 <code>default</code> 仍然有效，第 4 節的 <code>DT_HAS_*</code> 就是這樣變成 y 的；' +
     '第二層是<b>基本盤</b>（使用者指派優先，沒指派才看第一個條件成立的 <code>default</code>）；' +
     '第三層是<b>別人往上拉</b>（<code>imply</code> 是尊重天花板的建議，<code>select</code> 則是無視天花板直接拉成 <code>y</code>，但 Zephyr 發現依賴沒成立時會中止設定）。<code>tri_value</code> 實際套用的順序如下表：',
     { cite: [[KL, 'self.kconfig._warn(msg)', 5081], [KP, 'err("Aborting due to Kconfig warnings")']] })
  .fig({
    type: 'table', id: 'prio',
    title: 'Kconfig 求值順序（n=0、m=1、y=2）',
    cols: ['順序', '力量', '怎麼併進 val', '受 depends on 壓制？'],
    rows: [
      { cells: ['0', '可見度 <code>vis</code>（只管使用者值的上限）', '提示文字的條件 <code>&amp;&amp;</code> <code>depends on</code>；不直接給值，也不影響 2、3、4', '是：<code>vis</code> 包含 depends on'], cls: 'meta' },
      { cells: ['1', '使用者值（片段裡的 <code>CONFIG_X=…</code>）', '只有 <code>vis</code> &gt; 0 才採用：<code>min(user_value, vis)</code>。採用了就跳過 2、3', '是：<code>vis</code>=0 時整個不看'] },
      { cells: ['2', '第一個條件成立的 <code>default</code>', '<code>min(default, cond)</code>', '是：depends on 已 AND 進 cond'] },
      { cells: ['3', '<code>imply</code>（<code>weak_rev_dep</code>，弱建議）', '<code>depends on</code> 成立才用：<code>max(imply, val)</code>', '是'] },
      { cells: ['4', '<code>select</code>（<code>rev_dep</code>，強制拉起）', '最後套、一定套：<code>max(rev_dep, val)</code>', '<b>否</b>：值照樣是 y，但 kconfiglib 會記一個警告，<code>kconfig.py</code> 看到就中止設定（第 4 回第 3 節）'], cls: 'hot' },
    ],
    caption: '兩個例子對照：上一回關掉 <code>SERIAL</code> 後，<code>UART_CONSOLE</code> 的 <code>vis</code> 變成 0，defconfig 的 <code>y</code> 在第 1 步就不被採用，第 2 步的條件也不成立，結果是 n。<code>SERIAL_HAS_DRIVER</code> 則在第 4 步被 <code>select</code> 拉成 y，不看自己的 depends on。最後 bool 符號若算出 m，會升成 y。',
  })
  .fig({
    type: 'table', id: 'three',
    title: '3 個 vis 都是 0 的符號，結果不一樣',
    cols: ['符號', '可見度 <code>vis</code>', '<code>depends on</code>', '<code>default</code>', '<code>select</code>', '結果'],
    rows: [
      { cells: ['<code>UART_CONSOLE</code>（關掉 <code>SERIAL</code> 的實驗）', '0：有提示文字，但依賴不成立', '不成立', '沒有', '沒有成立的', '<b>n</b>：defconfig 的 y 不被採用'], cls: 'bad' },
      { cells: ['<code>DT_HAS_TI_STELLARIS_UART_ENABLED</code>', '0：沒有提示文字', '沒有寫', 'y', '沒有', '<b>y</b>：靠 <code>default</code>'], cls: 'ok' },
      { cells: ['<code>SERIAL_HAS_DRIVER</code>', '0：沒有提示文字', '成立（<code>SERIAL</code>=y）', '沒有', '<code>UART_STELLARIS</code> 拉它', '<b>y</b>：靠 <code>select</code>'], cls: 'ok' },
    ],
    caption: '<code>vis</code> 是 0 只代表「片段設不了它」，不代表結果是 n。要看 <code>default</code> 和 <code>select</code> 有沒有給值。',
  })
  .aside('<code>select</code> 會無視被選符號自己的 <code>depends on</code>：rev_dep 成立就是 y。依賴沒滿足時，kconfiglib 仍把值算成 y，同時在 <code>kconf.warnings</code> 記一個警告（<code>_warn_select_unsatisfied_deps</code>）；<code>kconfig.py</code> 因此以 <code>Aborting due to Kconfig warnings</code> 中止，不會寫出 <code>.config</code>。用一個只有 3 個符號的 Kconfig 檔跑 <code>kconfig.py</code>，結果就是這樣。所以寫 <code>select</code> 的人，要自己保證被選符號的依賴成立。<code>SERIAL_HAS_DRIVER</code> 自己的依賴只有外層的 <code>if SERIAL</code>，<code>B1</code> 滿足，所以沒有警告。<br>' +
     '另有弱反向依賴 <code>imply</code>：它把預設值拉成 y，但使用者可以手動關掉，而且不會無視被選符號的 <code>depends on</code>。驗收裡的 <code>imply</code> 3 就是這種。',
     { kind: 'deep' })
  .conclude('select 把 UART_STELLARIS 記進 SERIAL_HAS_DRIVER 的 rev_dep，rev_dep 優先於 default，所以 SERIAL_HAS_DRIVER 被拉成 y；UART_CONSOLE 的兩個依賴因此都成立。',
    { proof: '<code>.config-trace.json</code>：<code>[\'CONFIG_SERIAL_HAS_DRIVER\', \'n\', \'bool\', \'y\', \'select\', [\'UART_STELLARIS &amp;&amp; DT_HAS_TI_STELLARIS_UART_ENABLED &amp;&amp; SERIAL\']]</code>（可見欄是 n：沒有提示文字；條件字串證明 depends on 和 if SERIAL 都已 AND 進 select）' })

  // ── 4 ────────────────────────────────────────────────
  .section('讓 Kconfig 讀得到 devicetree', {
    goal: '<code>DT_HAS_TI_STELLARIS_UART_ENABLED</code> 的值由第 2 回的 <code>edt.pickle</code> 決定；<code>SRAM_SIZE</code> 的 64 也是。',
    problem: '第 2 節的依賴 <code>DT_HAS_TI_STELLARIS_UART_ENABLED</code> 不是人寫的設定，它描述的是「這塊板子的 DTS 裡有沒有 okay 的 <code>ti,stellaris-uart</code> 節點」。' +
      '這個答案在 <code>edt.pickle</code> 裡。Kconfig 檔是靜態文字，要讓它問 DTS 問題，需要兩樣東西：<b>一份替每種 compatible 產生的 Kconfig 檔，以及一個能在 Kconfig 裡呼叫、會去讀 pickle 的函式</b>。這也是第 1 回 <code>dts</code> 模組必須排在 <code>kconfig</code> 前面的原因。' })
  .p('第一樣是 <code>dts.cmake</code> 呼叫的 <code>gen_driver_kconfig_dts.py</code>：替 <code>dts/bindings</code> 裡的每一個 compatible 套這個樣板，寫成 <code>build/Kconfig/Kconfig.dts</code>：')
  .code({
    file: GK, fn: 'KCONFIG_TEMPLATE = """', end: '\\tdef_bool $(dt_compat_enabled,$(DT_COMPAT_{COMPAT}))"""',
    focus: {
      v: { has: 'DT_COMPAT_{COMPAT} := {compat}', refs: ['t-gen'] },
      fn: { has: '\\tdef_bool $(dt_compat_enabled,$(DT_COMPAT_{COMPAT}))"""', refs: ['t-gen', 't-fn'] },
    },
  })
  .p(`<code>def_bool 值</code> 是「沒有提示文字的 bool，預設值是這個」的簡寫。<code>$(函式,參數)</code> 是 Kconfig 的前處理函式呼叫，在解析 Kconfig 檔時就展開成一個字串。` +
     `Zephyr 在 <code>kconfigfunctions.py</code> 裡用 Python 實作這些函式；這個模組一被載入就去讀 ${r('t-pk', '<code>EDT_PICKLE</code>')} 這個環境變數指的檔案：`)
  .code({
    file: KF, fn: 'if not doc_mode:', end: '        edtlib = None',
    focus: {
      env: { has: 'EDT_PICKLE = os.environ.get("EDT_PICKLE")', refs: ['t-pk'] },
      ld: { has: 'edt = pickle.load(f)', refs: ['t-pk'] },
    },
  })
  .code({
    file: KF, fn: 'def dt_compat_enabled(kconf, _, compat):', end: '    return "y" if compat in edt.compat2okay else "n"',
    focus: { ok: { has: 'return "y" if compat in edt.compat2okay else "n"', refs: ['t-fn'] } },
  })
  .p(`${r('t-fn', '<code>dt_compat_enabled</code>')} 查的正是第 3 回 instance 編號用的那張 <code>compat2okay</code>：有 okay 的節點就回傳 <code>"y"</code>。<code>kconfig.cmake</code> 啟動 <code>kconfig.py</code> 時，把 <code>EDT_PICKLE=…/edt.pickle</code> 放在環境變數裡傳過去。` +
     `同一套機制也讓 <code>SRAM_SIZE</code> 的預設值寫成 <code>$(dt_chosen_reg_size_int,$(DT_CHOSEN_Z_SRAM),0,K)</code>：讀 <code>/chosen</code> 的 <code>zephyr,sram</code> 指到的節點，取 reg 的大小，以 KB 為單位。`,
     { cite: [[KC, 'EDT_PICKLE=${EDT_PICKLE}'], [AK, 'default $(dt_chosen_reg_size_int,$(DT_CHOSEN_Z_SRAM),0,K)']] })
  .fig({
    type: 'flow', id: 'dtk',
    nodes: [
      { id: 't-pk', label: 'edt.pickle', sub: '第 2 回', kind: 'mem', col: 0, row: 0 },
      { id: 't-gen', label: 'Kconfig.dts', sub: '4160 個 DT_HAS_*', kind: 'mem', col: 0, row: 1 },
      { id: 't-fn', label: 'dt_compat_enabled', sub: 'compat2okay 查表', kind: 'code', col: 1, row: 0 },
      { id: 't-has', label: 'DT_HAS_…_UART_ENABLED', sub: 'y · 11 個是 y', kind: 'ok', col: 2, row: 0 },
    ],
    edges: [
      { from: 't-pk', to: 't-fn', kind: 'data' },
      { from: 't-gen', to: 't-fn', kind: 'call', route: 'hv' },
      { from: 't-fn', to: 't-has', kind: 'data' },
    ],
    caption: 'Kconfig.dts 提供 4160 個符號的定義，值則要靠函式去讀 pickle。SRAM_SIZE 走的是同一條路，只是換成 dt_chosen_reg_size_int 這個函式。',
  })
  .aside('overlay 實驗（第 3 回關掉 uart0 的那個）在 Kconfig 這邊的效果：<code>DT_HAS_TI_STELLARIS_UART_ENABLED</code> 仍是 y（uart1、uart2 還是 okay），所以 <code>UART_STELLARIS</code> 仍是 y；但 <code>soc/ti/lm3s6965/Kconfig.defconfig</code> 裡依賴 <code>$(dt_nodelabel_enabled,uart0)</code> 的 <code>UART_STELLARIS_PORT_0</code> 從 <code>.config</code> 裡消失了。' +
     '<br><code>SRAM_SIZE</code> 的說明文字標了 DEPRECATED，建議改從 devicetree 的 <code>zephyr,sram</code> 拿；Kconfig 符號仍然存在，所以 <code>B1</code> 的 <code>.config</code> 有 <code>CONFIG_SRAM_SIZE=64</code>。',
     { kind: 'deep' })
  .conclude('gen_driver_kconfig_dts.py 為 4160 種 compatible 各寫一個 DT_HAS_* 符號，值由 dt_compat_enabled 查 edt.pickle 的 compat2okay 決定；B1 有 11 個是 y，其中包括 TI_STELLARIS_UART。',
    { proof: '<code>grep -c "^config DT_HAS" build/Kconfig/Kconfig.dts</code> → 4160；<code>grep -c "^CONFIG_DT_HAS.*=y" .config</code> → 11；trace：<code>[\'CONFIG_DT_HAS_TI_STELLARIS_UART_ENABLED\', \'n\', \'bool\', \'y\', \'default\', [\'…/build/Kconfig/Kconfig.dts\', 18393]]</code>、<code>[\'CONFIG_SRAM_SIZE\', \'y\', \'int\', \'64\', \'default\', [\'…/zephyr/arch/Kconfig\', 326]]</code>' })

  .verify('讀 <code>build/zephyr/.config-trace.json</code>（706 筆，每筆記錄值和它的來源）：<ol>' +
    '<li>來源分布：<code>assign</code> 4、<code>default</code> 210、<code>select</code> 66、<code>imply</code> 3、<code>unset</code> 423。284 個有值的符號裡只有 4 個是片段指派的。前 4 項加起來是 283，比 284 少 1：<code>CONFIG_COMPILER_OPT</code> 是空字串，<code>.config</code> 寫成 <code>=""</code>，trace 卻記成 <code>unset</code>；所以 <code>unset</code> 也比 422 個 <code>is not set</code> 多 1。<br>這是全新設定（<code>west build -p always</code>）的分布。第 1 回重跑過 <code>--cmake-only</code> 的 build 目錄，<code>kconfig.cmake</code> 改讀 <code>.config</code> 自己（第 4 回第 2 節的進階說明）。<code>.config</code> 裡有提示文字的符號大多因此算成指派，寫 <code>is not set</code> 的也算，<code>assign</code> 會變成 506。<br>這些總數會隨你的 workspace 裝了哪些 module 而不同；要對的是關係，例如 trace 的筆數 = 設值行數 + <code>is not set</code> 行數。</li>' +
    '<li><code>UART_STELLARIS</code>：<code>default</code>，<code>Kconfig.stellaris:5</code>。沒人指派，靠預設值和依賴算出 y。</li>' +
    '<li><code>SERIAL_HAS_DRIVER</code>：<code>select</code>，條件 <code>UART_STELLARIS &amp;&amp; DT_HAS_TI_STELLARIS_UART_ENABLED &amp;&amp; SERIAL</code>。被驅動拉起來。</li>' +
    '<li><code>DT_HAS_TI_STELLARIS_UART_ENABLED</code>：<code>default</code>，<code>build/Kconfig/Kconfig.dts:18393</code>；<code>SRAM_SIZE</code>=64：<code>default</code>，<code>arch/Kconfig:326</code>。值來自 devicetree。</li>' +
    '<li><code>sources.txt</code> 5343 個檔案：整棵 Kconfig 樹都被讀過，<code>Kconfig.stellaris</code> 在其中。</li></ol>')
  .next('兩份產物都齊了：<code>devicetree_generated.h</code> 說 UART0 在 <code>0x4000c000</code>，<code>autoconf.h</code> 說 <code>CONFIG_UART_CONSOLE=1</code>。最後一回是大完結：看它們怎麼被塞進每一條編譯指令，在 hello_world 的 <code>printk</code> 裡會合，最後變成一條寫到 <code>0x4000c000</code> 的指令。')
  .emit();
