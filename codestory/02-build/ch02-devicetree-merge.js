// 第 2 回：把板子的 DTS 疊成一棵有型別的樹
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const DC = 'zephyr/cmake/modules/dts.cmake';
const EXT = 'zephyr/cmake/modules/extensions.cmake';
const BDTS = 'zephyr/boards/qemu/cortex_m3/qemu_cortex_m3.dts';
const SOC = 'zephyr/dts/arm/ti/lm3s6965.dtsi';
const V7M = 'zephyr/dts/arm/armv7-m.dtsi';
const DTL = 'zephyr/scripts/dts/python-devicetree/src/devicetree/dtlib.py';
const EDT = 'zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py';
const YU = 'zephyr/dts/bindings/serial/ti,stellaris-uart.yaml';
const YC = 'zephyr/dts/bindings/serial/uart-controller.yaml';
const NV = 'zephyr/dts/bindings/interrupt-controller/arm,v7m-nvic.yaml';
const GE = 'zephyr/scripts/dts/gen_edt.py';

// 驗收用的完整指令（已對 B1 的 edt.pickle 執行過）
const PEEK = `cd ~/zephyrproject
PYTHONPATH=zephyr/scripts/dts/python-devicetree/src .venv/bin/python -c "
import pickle
edt = pickle.load(open('build/zephyr/edt.pickle', 'rb'))
n = edt.get_node('/soc/uart@4000c000')
print(n.status, n.labels, n.compats, n.binding_path)
print([(hex(r.addr), hex(r.size)) for r in n.regs], n.interrupts[0].data)
print({k: (n.props[k].type, n.props[k].val) for k in ('current-speed', 'parity')})
print(n.dep_ordinal, len(edt.nodes))"`;

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，west 把命令列翻成一條 <code>cmake -B build -GNinja -DBOARD=qemu_cortex_m3 -S hello_world</code>；hello_world 的 <code>find_package(Zephyr)</code> 依一份固定清單 include 模組，<code>dts</code> 排在 <code>kconfig</code> 前面。' +
    '這一回進入 <code>dts</code> 模組。它的輸入是板子的 <code>qemu_cortex_m3.dts</code>，輸出是兩個檔案：<code>zephyr.dts</code> 和 <code>edt.pickle</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('把板子和晶片的描述拼成一個檔案', {
    goal: '板子的 <code>.dts</code>、晶片的 <code>.dtsi</code> 和它們引用的標頭檔，被展開成一個沒有 <code>#include</code> 的檔案 <code>zephyr.dts.pre</code>。',
    problem: '<b>Devicetree（DTS）</b>是一種描述硬體的文字格式：一棵由節點組成的樹，每個節點有屬性，例如「UART0 在位址 <code>0x4000c000</code>、用第 5 號中斷」。它不是程式，不會被執行，只被工具讀。' +
      '（<b>UART</b>（序列埠）是晶片上一次送一個字元的週邊，<code>printk</code> 的字就從它出去。<code>0x4000c000</code> 後面不是記憶體，是 UART0 的暫存器：CPU 把字元寫進去，硬體就把它送出去。）' +
      '同一顆晶片 LM3S6965 可以裝在很多塊板子上，所以晶片有哪些週邊寫在晶片自己的 <code>lm3s6965.dtsi</code>（<code>.dtsi</code> 的 i 是 include，角色像 C 的 <code>.h</code>；板子的 <code>.dts</code> 像 <code>.c</code>），板子只寫「我打開了哪些、接了什麼」。' +
      '板子檔用 <code>#include</code> 引用晶片檔，晶片檔還用 <code>DT_FREQ_M(12)</code> 這種巨集。DTS 解析器不懂 <code>#include</code> 和巨集，所以猜得到：<b>先用 C 前處理器把所有東西展開成一個檔案</b>。' })
  .p('先看板子檔的開頭和它對 UART0 寫了什麼：')
  .code({
    file: BDTS, fn: '/dts-v1/;', end: '&uart1 {', to: '};', toNear: 32,
    skip: [['/ {', '};', 8, 27]],
    focus: {
      inc: { has: '#include <ti/lm3s6965.dtsi>', refs: ['p-soc'] },
      ref: { has: '&uart0 {', refs: ['p-brd'] },
      ok: { has: 'status = "okay";', near: 31, refs: ['p-brd'] },
    },
  })
  .p(`${r('p-soc', '<code>#include &lt;ti/lm3s6965.dtsi&gt;</code>')} 把晶片檔整份拉進來。${r('p-brd', '<code>&amp;uart0 { … }</code>')} 是說「找到標籤叫 <code>uart0</code> 的節點，補上這些屬性」。這裡的 <code>&amp;</code> 不是 C 的取址運算子，而是「引用這個標籤」。這個節點本身定義在晶片檔裡（下一節）。` +
     '<code>dts.cmake</code> 在 <code>BOARD_DIRECTORIES</code> 裡找 <code>&lt;板子名稱&gt;.dts</code>，找到 <code>qemu_cortex_m3.dts</code>，交給下面這個函式展開：',
     { cite: [DC, 'set(DTS_SOURCE ${dir}/${shortened_board_string}.dts)'] })
  .code({
    file: EXT, fn: 'function(zephyr_dt_preprocess)', end: 'execute_process(COMMAND ${preprocess_cmd} RESULT_VARIABLE ret)',
    from: 'set(include_opts)',
    skip: [['set(deps_opts)', '# reporting.']],
    focus: {
      isys: { has: 'list(APPEND include_opts -isystem ${dir})', refs: ['p-soc'] },
      incf: { has: 'list(APPEND source_opts -include ${file})', refs: ['p-brd'] },
      asm: { has: '-x assembler-with-cpp' },
      dts: { has: '-D__DTS__' },
      e: { has: '-E   # Stop after preprocessing', refs: ['p-out'] },
    },
  })
  .p('<code>-E</code> 讓 GCC 只做前處理、不編譯。板子檔不是直接當輸入，而是用 <code>-include</code> 塞進一個空的 <code>empty_file.c</code>；' +
     '<code>-isystem</code> 給出 17 個搜尋目錄（數目隨 module 而不同；其中 <code>zephyr/dts/arm</code> 讓 <code>&lt;ti/lm3s6965.dtsi&gt;</code> 找得到）。<code>-x assembler-with-cpp</code> 叫 GCC 用組語的規則處理，它對 <code>#</code> 開頭的行比較寬容。結果寫到 <code>build/zephyr/zephyr.dts.pre</code>。')
  .fig({
    type: 'memory', id: 'pre', title: 'build/zephyr/zephyr.dts.pre（266 行，由上往下）',
    regions: [
      { id: 'p-v7', label: 'armv7-m.dtsi', sub: 'soc · nvic · systick', w: 4, cls: 'info' },
      { id: 'p-soc', label: 'lm3s6965.dtsi', sub: 'uart0 … status="disabled"', w: 9, cls: 'meta' },
      { id: 'p-root', label: '板子的 / { }', sub: 'chosen · aliases', w: 3, cls: 'data' },
      { id: 'p-brd', label: '&uart0 { }', sub: 'status="okay"', w: 3, cls: 'hot' },
      { id: 'p-rest', label: '&uart1 … &gpio6', w: 4, cls: 'dim' },
    ],
    ptrs: [ { id: 'p-l110', label: '第 110 行 uart0:', at: 'p-soc' }, { id: 'p-l214', label: '第 214 行 &uart0', at: 'p-brd' } ],
    spans: [ { id: 'p-out', label: '一個檔案，沒有 #include', from: 'p-v7', to: 'p-rest', side: 'bottom' } ],
    caption: '寬度只是示意。注意 UART0 出現兩次：先在晶片段被宣告成 disabled，後面才被板子段改成 okay。誰贏，下一節決定。',
  })
  .aside('前處理器只展開巨集，不做算術：<code>lm3s6965.dtsi</code> 的 <code>timebase-frequency = &lt;DT_FREQ_M(12)&gt;</code> 在 <code>.pre</code> 第 58 行變成 <code>&lt;(((12) * 1000) * 1000)&gt;</code>。括號裡的乘法由 DTS 解析器 <code>dtlib</code> 的運算式求值函式算出 12000000。' +
     '<br><code>.pre</code> 檔裡保留了 <code># 1 "…/lm3s6965.dtsi" 1 3 4</code> 這種 linemarker，原始碼註解說是故意的：讓 <code>dtlib</code> 報錯時能指出原始的檔名和行號。下一節的 <code>zephyr.dts</code> 每行註解的來源也是靠它。',
     { kind: 'deep' })
  .conclude('C 前處理器把 qemu_cortex_m3.dts、lm3s6965.dtsi、armv7-m.dtsi 和 freq.h 展開成一個 266 行的 zephyr.dts.pre；UART0 在裡面出現兩次，第一次是 disabled。',
    { proof: '<code>grep -n "uart0" build/zephyr/zephyr.dts.pre</code> → <code>110:  uart0: uart@4000c000 {</code>、<code>214:&amp;uart0 {</code>；第 115 行 <code>status = "disabled";</code>、第 216 行 <code>status = "okay";</code>',
      cite: [SOC, 'uart0: uart@4000c000 {'] })

  // ── 2 ────────────────────────────────────────────────
  .section('讓板子的設定蓋過晶片的預設', {
    goal: '解析完之後，UART0 節點只有一個 <code>status</code>，值是 <code>"okay"</code>。',
    problem: '<code>.pre</code> 檔裡，<code>uart0</code> 節點先被定義一次（<code>status = "disabled"</code>），後面又被 <code>&amp;uart0</code> 補一次（<code>status = "okay"</code>）。' +
      '解析器如果把它當成兩個節點，或同一個屬性存兩份，後面的工具就不知道聽誰的。規則必須是：<b><code>&amp;標籤</code> 找到已有的節點，同名屬性後寫的覆蓋先寫的</b>。' })
  .p('解析器是 <code>dtlib.py</code>，它一個 token 一個 token 讀 <code>.pre</code> 檔。最上層的迴圈遇到 <code>&amp;uart0</code> 時：')
  .code({
    file: DTL, fn: '    def _parse_dt(self):', end: '                    _append_no_dup(node.labels, label)',
    from: "elif tok.id in (_T.LABEL, _T.REF):",
    skip: [['if tok.id == _T.LABEL:', 'label = None']],
    focus: {
      ref: { has: 'node = self._ref2node(tok.val)', refs: ['n-node'] },
      pn: { has: 'self._parse_node(node)', near: 1210, refs: ['n-node'] },
    },
  })
  .p(`<code>_ref2node('uart0')</code> 走遍目前的樹，找出 <code>labels</code> 裡有 <code>uart0</code> 的節點，也就是晶片檔建好的 ${r('n-node', '<code>/soc/uart@4000c000</code>')}。` +
     '然後用<b>同一個</b> <code>_parse_node</code> 繼續讀大括號裡的內容，就像這些屬性本來就寫在那個節點裡一樣。讀到屬性時：',
     { cite: [DTL, '        for node in self.node_iter():', 1865] })
  .code({
    file: DTL, fn: "    def _get_prop(self, name: str) -> 'Property':", end: '        return prop',
    focus: {
      pop: { has: 'prop = self.props.pop(name, None)', refs: ['n-st'] },
      put: { has: 'self.props[name] = prop', refs: ['n-st'], state: 'props:板子蓋過後' },
    },
  })
  .code({
    file: DTL, fn: '    def _parse_assignment(self, prop):', end: 'prop._signed_cell_offsets = set()',
    focus: { clr: { has: 'prop.value = b""', refs: ['n-st'], state: 'props:板子蓋過後' } },
  })
  .p(`<code>_get_prop</code> 拿出已存在的 ${r('n-st', '<code>status</code>')}，把它<b>移到屬性清單最後面</b>；<code>_parse_assignment</code> 第一件事就是把舊值清成空的，再填新值 <code>"okay"</code>。所以同一個屬性永遠只有一份，最後寫的贏。` +
     '<code>current-speed</code>（鮑率：每秒送幾個位元）原本不存在，<code>_get_prop</code> 就新建一個放在最後。')
  .fig({
    type: 'memory', id: 'props', title: 'uart0 節點的屬性清單（dtlib 的 node.props，依序）',
    states: [
      { name: '板子蓋過前', note: '讀完晶片段（.pre 第 110–116 行）', regions: [
        { id: 'n-c', label: 'compatible', w: 3, cls: 'meta' }, { id: 'n-r', label: 'reg', w: 2, cls: 'meta' },
        { id: 'n-k', label: 'clocks', w: 2, cls: 'meta' }, { id: 'n-i', label: 'interrupts', w: 3, cls: 'meta' },
        { id: 'n-st', label: 'status', sub: '"disabled"', w: 3, cls: 'bad' } ],
        spans: [ { id: 'n-node', label: '/soc/uart@4000c000', from: 'n-c', to: 'n-st', side: 'bottom' } ] },
      { name: '板子蓋過後', note: '讀完 &uart0（.pre 第 214–217 行）：status 被移到最後並改值，current-speed 是新加的', regions: [
        { id: 'n-c', label: 'compatible', w: 3, cls: 'meta' }, { id: 'n-r', label: 'reg', w: 2, cls: 'meta' },
        { id: 'n-k', label: 'clocks', w: 2, cls: 'meta' }, { id: 'n-i', label: 'interrupts', w: 3, cls: 'meta' },
        { id: 'n-cs', label: 'current-speed', sub: '115200', w: 3, cls: 'data' },
        { id: 'n-st', label: 'status', sub: '"okay"', w: 3, cls: 'hot' } ],
        spans: [ { id: 'n-node', label: '/soc/uart@4000c000', from: 'n-c', to: 'n-st', side: 'bottom' } ] },
    ],
    caption: '切換「板子蓋過前」「板子蓋過後」兩個按鈕：同名屬性 status 不會存兩份，而是被移到清單尾巴、清掉舊值再寫進 "okay"。',
  })
  .aside('「找到已有的節點」同樣適用於直接寫路徑的情況：板子檔裡寫 <code>/ { chosen { … }; };</code>，<code>_parse_node</code> 先用 <code>node.nodes.get(名字)</code> 看子節點是否已存在，存在就接著往裡面寫，所以晶片檔和板子檔的 <code>/</code> 是同一個根節點。<code>/delete-node/</code>、<code>/delete-property/</code> 是另外兩種覆蓋方式，<code>B1</code> 沒用到。',
     { kind: 'deep' })
  .conclude('dtlib 用 &uart0 找回晶片檔建好的節點，同名屬性清掉舊值再寫新值；UART0 最後只有一個 status = "okay"，排在屬性清單最後。',
    { proof: '<code>edt.get_node(\'/soc/uart@4000c000\')._node.props</code> 的鍵依序是 <code>[\'compatible\', \'reg\', \'clocks\', \'interrupts\', \'current-speed\', \'status\']</code>；<code>zephyr.dts</code> 第 105 行 <code>status = "okay"; /* in zephyr/boards/qemu/cortex_m3/qemu_cortex_m3.dts:31 */</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('替每個節點找到它的說明書', {
    goal: 'UART0 的每個屬性都有型別：<code>current-speed</code> 是整數、<code>reg</code> 是陣列，沒寫的 <code>parity</code> 有預設值 <code>"none"</code>。',
    problem: 'dtlib 只看語法。對它來說 <code>current-speed = &lt;115200&gt;</code> 只是 4 個位元組，它不知道這是整數、是不是必填、有沒有預設值；寫錯成 <code>current-sped</code> 它也不會發現。' +
      '這些規則屬於「這種裝置」，不屬於某一塊板子。Zephyr 把它們寫在 <b>binding</b>：一個 YAML 檔（用縮排表示層次的純文字設定格式），用 <code>compatible</code> 字串對應到裝置種類。所以需要第二層 <code>edtlib</code>：<b>用每個節點的 <code>compatible</code> 去找 binding，照 binding 解讀屬性</b>。' })
  .p('UART0 的 <code>compatible</code> 是 <code>"ti,stellaris-uart"</code>。對應的 binding 很短，大部分規則來自它 include 的 <code>uart-controller.yaml</code>：')
  .code({
    file: YU, fn: 'description: TI Stellaris UART', end: '    required: true',
    note: '檔案最後兩行同樣規定 <code>interrupts</code> 必填。',
    focus: {
      cp: { has: 'compatible: "ti,stellaris-uart"', refs: ['b-y'] },
      inc: { has: 'include: uart-controller.yaml', refs: ['b-cs', 'b-par'] },
      reg: { has: '  reg:', refs: ['b-reg'] },
    },
  })
  .code({
    file: YC, fn: 'properties:', end: '    default: "none"',
    skip: [['    description: |', '      - "space"']],
    focus: {
      cs: { has: '    type: int', near: 12, refs: ['b-cs'] },
      par: { has: '    default: "none"', refs: ['b-par'] },
    },
  })
  .p('<code>edtlib</code> 先掃過 <code>dts/bindings</code> 底下所有 YAML，建一張「(<code>compatible</code>, bus) → binding」的表。之後每個節點依 <code>compatible</code> 的順序去查表：')
  .code({
    file: EDT, fn: '    def _init_binding(self) -> None:', end: '                        binding = self.edt._compat2binding[compat, None]',
    skip: [['# When matching, respect the order', '                ]']],
    focus: {
      loop: { has: 'for compat in self.compats:', refs: ['b-y'] },
      any: { has: 'binding = self.edt._compat2binding[compat, None]', refs: ['b-y'] },
    },
  })
  .p(`UART0 不在任何匯流排上，所以查 <code>(compat, None)</code>，找到 ${r('b-y', '<code>ti,stellaris-uart.yaml</code>')}。` +
     `接著 <code>_init_props</code> <b>只為 binding 列出的屬性</b>建 <code>Property</code>：${r('b-cs', '<code>current-speed</code>')} 照 <code>type: int</code> 變成整數 115200；` +
     `板子沒寫的 ${r('b-par', '<code>parity</code>')} 填 binding 的預設值 <code>"none"</code>；DTS 裡多寫了 binding 沒有的屬性，就報錯。`,
     { cite: [EDT, 'self._check_undeclared_props()'] })
  .fig({
    type: 'table', id: 'bind',
    cols: ['屬性', '寫在哪', 'binding 規則（來源）', 'edt 裡的值'],
    rows: [
      { id: 'b-y', cells: ['<code>compatible</code>', 'lm3s6965.dtsi', '查表的鑰匙 → ti,stellaris-uart.yaml', '<code>string-array ["ti,stellaris-uart"]</code>'], cls: 'meta' },
      { id: 'b-reg', cells: ['<code>reg</code>', 'lm3s6965.dtsi', 'required（ti,stellaris-uart.yaml）', '<code>array [1073790976, 76]</code>'] },
      { id: 'b-cs', cells: ['<code>current-speed</code>', 'qemu_cortex_m3.dts', '<code>type: int</code>（uart-controller.yaml）', '<code>int 115200</code>'], cls: 'hot' },
      { id: 'b-par', cells: ['<code>parity</code>', '（沒寫）', '<code>default: "none"</code>（uart-controller.yaml）', '<code>string "none"</code>'], cls: 'info' },
      { id: 'b-st', cells: ['<code>status</code>', 'qemu_cortex_m3.dts', '<code>type: string</code>（base.yaml）', '<code>string "okay"</code>'] },
    ],
    caption: '同一個節點的值來自三個地方：晶片檔、板子檔、binding 的預設值。edtlib 把它們合成一份有型別的屬性表。',
  })
  .aside('binding 的 include 是一條鏈：<code>ti,stellaris-uart.yaml</code> → <code>uart-controller.yaml</code> → <code>base.yaml</code>（<code>reg</code>、<code>interrupts</code>、<code>status</code> 這些共用屬性）→ <code>pm.yaml</code>。這條鏈上的檔案都會被寫進 <code>build/zephyr/dts_bindings_used.txt</code>，CMake 用它判斷 binding 改了要不要重跑設定。' +
     '<br>為了加速，<code>_init_compat2binding</code> 會先用正規表示式看 YAML 的內容有沒有出現這棵樹用到的任何 <code>compatible</code>，沒有就連 YAML 都不解析。<code>B1</code> 的樹只用到 14 種 <code>compatible</code>。',
     { kind: 'deep' })
  .conclude('edtlib 用 compatible 找到 ti,stellaris-uart.yaml，只為 binding 宣告的屬性建型別化的值；current-speed 是 int 115200，沒寫的 parity 補成 "none"。',
    { proof: '用 <code>.venv/bin/python</code> 載入 <code>build/zephyr/edt.pickle</code>，<code>n</code> 是 UART0 的節點（完整指令在本回驗收）：<code>n.binding_path</code> → <code>…/dts/bindings/serial/ti,stellaris-uart.yaml</code>；<code>n.props[\'current-speed\']</code> → <code>(\'int\', 115200)</code>；<code>n.props[\'parity\']</code> → <code>(\'string\', \'none\')</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把 reg 和 interrupts 拆成有名字的欄位', {
    goal: 'UART0 的 <code>reg</code> 被拆成「位址 <code>0x4000c000</code>、大小 <code>0x4c</code>」，<code>interrupts</code> 被拆成「<code>irq</code>=5、<code>priority</code>=3」。',
    problem: '<code>reg = &lt;0x4000c000 0x4c&gt;</code> 在 dtlib 眼中是 8 個位元組。哪幾個是位址、哪幾個是大小，<b>不寫在 UART0 自己身上</b>：DTS 把一個 32 位元整數格子稱為一個 <b>cell</b>。DTS 的規矩是由父節點的 <code>#address-cells</code> 和 <code>#size-cells</code> 說「位址用幾個 cell、大小用幾個 cell」。' +
      '<code>interrupts = &lt;5 3&gt;</code> 也一樣：兩個數字各代表什麼，由中斷控制器的 binding 決定。所以 edtlib 要<b>往上找父節點、往旁邊找中斷控制器</b>，才能把數字切開。' })
  .code({
    file: EDT, fn: '    def _init_regs(self) -> None:', end: '            self.regs.append(Register(self, None, addr, size))',
    skip: [['            # Size zero is ok for PCI devices', '                     "instead)")']],
    focus: {
      ac: { has: 'address_cells = _address_cells(node)', refs: ['r-soc'] },
      sc: { has: 'size_cells = _size_cells(node)', refs: ['r-soc'] },
      sl: { has: 'for raw_reg in _slice(node, "reg", 4*(address_cells + size_cells),', refs: ['r-a', 'r-s'] },
      ad: { has: 'addr = _translate(to_num(raw_reg[:4*address_cells]), node)', refs: ['r-a'] },
      sz: { has: 'size = to_num(raw_reg[4*address_cells:])', refs: ['r-s'] },
    },
  })
  .p(`<code>_address_cells(node)</code> 讀的是<b>父節點</b>的 <code>#address-cells</code>。UART0 的父節點是 ${r('r-soc', '<code>/soc</code>')}，它的兩個值都是 1，寫在 <code>armv7-m.dtsi</code>：`)
  .code({
    file: V7M, fn: 'soc {', skip: [['systick: timer', '};', 13, 24]],
    focus: {
      ac: { has: '#address-cells = <1>;', near: 9, refs: ['r-soc'] },
      sc: { has: '#size-cells = <1>;', refs: ['r-soc'] },
      ip: { has: 'interrupt-parent = <&nvic>;', refs: ['r-irq'] },
    },
  })
  .p(`所以每 4×(1+1)=8 個位元組切一段：前 4 個是 ${r('r-a', '位址')}，後 4 個是 ${r('r-s', '大小')}。<code>_translate</code> 再看父節點的 <code>ranges</code>，<code>/soc</code> 寫的是空的 <code>ranges;</code>，代表位址原樣對應，<code>0x4000c000</code> 不變。` +
     `中斷也一樣：<code>/soc</code> 的 <code>interrupt-parent</code> 指向 NVIC（Cortex-M 內建的中斷控制器），NVIC 的 binding 用 <code>interrupt-cells</code> 把兩格命名為 ${r('r-irq', '<code>irq</code> 和 <code>priority</code>')}。`,
     { cite: [NV, 'interrupt-cells:'] })
  .fig({
    type: 'memory', id: 'reg', title: 'UART0 的 reg 和 interrupts 原始位元組（big-endian：高位元組在前，DTS 的存法）',
    regions: [
      { id: 'r-a', label: '0x4000c000', sub: 'addr', w: 4, cls: 'data' },
      { id: 'r-s', label: '0x0000004c', sub: 'size', w: 4, cls: 'meta' },
      { id: 'r-gap', label: '', w: 1, cls: 'free' },
      { id: 'r-irq', label: '5 | 3', sub: 'irq | priority', w: 4, cls: 'hot' },
    ],
    spans: [
      { id: 'r-soc', label: '/soc：#address-cells=1、#size-cells=1 → 8 B 一段', from: 'r-a', to: 'r-s', side: 'bottom' },
    ],
    caption: '切法完全由父節點和中斷控制器決定。同一個 <code>&lt;0x4000c000 0x4c&gt;</code> 放在 <code>#address-cells=2</code>、<code>#size-cells=0</code> 的父節點下，就會被解讀成一個 64 位元位址、沒有大小。',
  })
  .conclude('edtlib 依 /soc 的 #address-cells=1、#size-cells=1 把 reg 切成 addr=0x4000c000、size=0x4c，再依 NVIC binding 把 interrupts 命名成 irq=5、priority=3。',
    { proof: '同一個 pickle：<code>[(hex(r.addr), hex(r.size)) for r in n.regs]</code> → <code>[(\'0x4000c000\', \'0x4c\')]</code>；<code>n.interrupts[0].data</code> → <code>{\'irq\': 5, \'priority\': 3}</code>，controller 是 <code>/soc/interrupt-controller@e000e100</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('把整棵樹存起來給後面的步驟用', {
    goal: '解析好的樹存成兩個檔案：給人看的 <code>zephyr.dts</code>，和給程式讀的 <code>edt.pickle</code>。',
    problem: '後面至少有三個步驟要用這棵樹：產生 C 巨集（第 3 回）、算 Kconfig 的預設值（第 5 回）、讓 CMake 的 <code>dt_*</code> 函式查屬性。它們都是另外啟動的 Python 或 CMake 程序。' +
      '每個程序重新解析一次 DTS 和幾十個 YAML，既慢又可能不一致。所以要<b>解析一次，把結果整個存到檔案</b>，其他程序直接載入。' })
  .code({
    file: GE, fn: 'def main():', end: '    write_pickled_edt(edt, args.edt_pickle_out)',
    skip: [['    vendor_prefixes = {}', 'vendor_prefixes.update(edtlib.load_vendor_prefixes_txt(prefixes_file))'],
           ['            workspace_dir=args.workspace_dir,', '            warn_bus_mismatch=args.warn_bus_mismatch,']],
    focus: {
      edt: { has: 'edt = edtlib.EDT(', refs: ['o-edt'] },
      dts: { has: 'print(edt.dts_source, file=f)', refs: ['o-dts'] },
      pk: { has: 'write_pickled_edt(edt, args.edt_pickle_out)', refs: ['o-pk'] },
    },
  })
  .p(`${r('o-edt', '<code>edtlib.EDT(…)</code>')} 一口氣做完第 2、3、4 節的所有事：dtlib 解析、binding 配對、屬性型別、<code>reg</code> 和中斷，再加上一張依賴圖（子節點依賴父節點、用 <b>phandle</b> 跨節點引用別人的依賴被引用者；phandle 是 DTS 裡指向另一個節點的參考編號，例如 <code>clocks = &lt;&amp;sysclk&gt;</code>），依它替每個節點排一個序號 <code>dep_ordinal</code>。` +
     `然後 ${r('o-dts', '<code>zephyr.dts</code>')} 寫出合併後的樹，每個屬性後面附上「來自哪個檔案第幾行」；${r('o-pk', '<code>edt.pickle</code>')} 用 Python 內建的 <b>pickle</b>（把記憶體裡的 Python 物件原封不動存成二進位檔、下次直接載回的機制）把整個 EDT 物件存起來。`,
     { cite: [EDT, '            # A Node always depends on its parent.'] })
  .fig({
    type: 'flow', id: 'out',
    nodes: [
      { id: 'o-pre', label: 'zephyr.dts.pre', sub: '266 行 · 4980 B', kind: 'mem', col: 0, row: 0 },
      { id: 'o-edt', label: 'edtlib.EDT', sub: 'dtlib + binding', kind: 'code', col: 1, row: 0 },
      { id: 'o-dts', label: 'zephyr.dts', sub: '給人看 · 12712 B', kind: 'mem', col: 2, row: 0 },
      { id: 'o-pk', label: 'edt.pickle', sub: '給程式讀 · 711005 B', kind: 'mem', col: 2, row: 1 },
      { id: 'o-gd', label: 'gen_defines.py', sub: '第 3 回', kind: 'code', col: 1, row: 2 },
      { id: 'o-kc', label: 'kconfigfunctions.py', sub: '第 5 回', kind: 'code', col: 2, row: 2 },
    ],
    edges: [
      { from: 'o-pre', to: 'o-edt', kind: 'data' },
      { from: 'o-edt', to: 'o-dts', kind: 'data' },
      { from: 'o-edt', to: 'o-pk', kind: 'data', route: 'vh' },
      { from: 'o-pk', to: 'o-gd', kind: 'data' },
      { from: 'o-pk', to: 'o-kc', kind: 'data' },
    ],
    caption: 'zephyr.dts 主要給人除錯時看（原始碼註解：as a debugging aid）。電腦裡有裝 dtc 這個 DTS 檢查工具時，CMake 也會讓它讀 zephyr.dts，但只為了印出警告和錯誤。圖下方的兩個步驟讀的都是 edt.pickle。',
  })
  .aside('<code>dts.cmake</code> 先寫到 <code>zephyr.dts.new</code>、<code>edt.pickle.new</code>，再用 <code>file(COPY_FILE … ONLY_IF_DIFFERENT)</code> 覆蓋正式檔。內容沒變時檔案的修改時間也不變，依賴它的建置步驟就不會重跑。第 1 回重跑 <code>--cmake-only</code> 之後 4 個產物 shasum 都沒變，原因之一就是這個。',
     { kind: 'deep' })
  .conclude('gen_edt.py 建好 EDT 之後寫出 zephyr.dts（附來源行號）和 edt.pickle；UART0 在依賴順序裡排第 18 號。之後產生 C 巨集和計算 Kconfig，都從 edt.pickle 讀這棵樹。',
    { proof: '設定階段 log：<code>-- Generated zephyr.dts: …/build/zephyr/zephyr.dts</code>、<code>-- Generated pickled edt: …/build/zephyr/edt.pickle</code>；pickle 裡 <code>len(edt.nodes)</code> → 24、<code>n.dep_ordinal</code> → 18',
      cite: [[DC, 'file(COPY_FILE ${EDT_PICKLE}.new ${EDT_PICKLE} ONLY_IF_DIFFERENT)'], [DC, '# This is just to generate warnings and errors; we discard the output.']] })

  .verify('<p>用 Python 載入 <code>edt.pickle</code>，把 UART0 的節點取出來叫做 <code>n</code>：</p>' +
    '<div class="code"><pre style="padding:8px 14px">' + PEEK + '</pre></div>' +
    '<p>印出來的值依序對應這 5 項：</p><ol>' +
    '<li><code>n.status</code> → <code>okay</code>：板子檔的 <code>&amp;uart0</code> 蓋過了晶片檔的 <code>disabled</code>。</li>' +
    '<li><code>n.labels</code> → <code>[\'uart0\']</code>；<code>n.compats</code> → <code>[\'ti,stellaris-uart\']</code>；<code>n.binding_path</code> 結尾 <code>serial/ti,stellaris-uart.yaml</code>：節點找到了 binding。</li>' +
    '<li><code>n.regs</code> → addr <code>0x4000c000</code>、size <code>0x4c</code>；<code>n.interrupts[0].data</code> → <code>{\'irq\': 5, \'priority\': 3}</code>：數字已拆成有名字的欄位。</li>' +
    '<li><code>n.props[\'current-speed\']</code> → <code>int 115200</code>；<code>n.props[\'parity\']</code> → <code>string none</code>：屬性有型別，缺的有預設值。</li>' +
    '<li><code>n.dep_ordinal</code> → <code>18</code>；整棵樹 24 個節點：結果已存進 <code>edt.pickle</code>，不必重新解析就讀得到。</li></ol>')
  .next('現在 UART0 的一切都在 <code>edt.pickle</code> 裡，但那是 Python 物件，C 編譯器讀不懂。驅動 <code>uart_stellaris.c</code> 要的是一個能寫進 <code>static const</code> 初值的數字 <code>0x4000c000</code>。下一回，<code>gen_defines.py</code> 把這棵樹的每個值寫成 <code>#define</code>。')
  .emit();
