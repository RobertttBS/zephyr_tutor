// 第 3 回：把樹上的每個值變成 C 巨集
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const GD = 'zephyr/scripts/dts/gen_defines.py';
const GE = 'zephyr/scripts/dts/gen_edt.py';
const EDT = 'zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py';
const DTH = 'zephyr/include/zephyr/devicetree.h';
const DRV = 'zephyr/drivers/serial/uart_stellaris.c';
const DC = 'zephyr/cmake/modules/dts.cmake';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>dts</code> 模組把晶片檔和板子檔疊成一棵 24 個節點的樹：UART0 是 <code>/soc/uart@4000c000</code>，<code>status</code> 是 okay，<code>reg</code> 已切成 addr <code>0x4000c000</code>、size <code>0x4c</code>，<code>current-speed</code> 是整數 115200，依賴序號 18。' +
    '整棵樹存在 <code>edt.pickle</code>，但它是 Python 物件，C 編譯器讀不到。')

  // ── 1 ────────────────────────────────────────────────
  .section('替每個節點取一個 C 認得的名字', {
    goal: '每個節點都有一個只含字母、數字、底線的名字，UART0 的是 <code>DT_N_S_soc_S_uart_4000c000</code>。',
    problem: 'C 程式唯一能在編譯期拿到「常數」的方法，是巨集和常數運算式。要給 UART0 的每個值一個巨集，先得有一個巨集名字。' +
      '節點路徑 <code>/soc/uart@4000c000</code> 含 <code>/</code> 和 <code>@</code>，不能放進 C 的識別字；而且名字必須<b>唯一</b>，兩個節點不能撞名。路徑本身在樹裡就是唯一的，所以猜得到：<b>把路徑裡的符號換成底線，當成名字</b>。' })
  .code({
    file: GD, fn: 'def node_z_path_id(node: edtlib.Node) -> str:', end: '    return "_".join(components)',
    skip: [['    # Return the node specific bit', '    # the node.']],
    focus: {
      n: { has: 'components = ["N"]', refs: ['i-n'] },
      s: { has: 'components.extend(f"S_{str2ident(component)}" for component in node.path.split("/")[1:])', refs: ['i-soc', 'i-uart'] },
    },
  })
  .code({
    file: GD, fn: 'def str2ident(s: str) -> str:', end: "    return re.sub('[-,.@/+%]', '_', s.lower())",
    focus: { re: { has: "return re.sub('[-,.@/+%]', '_', s.lower())", refs: ['i-uart'] } },
  })
  .p(`根節點叫 ${r('i-n', '<code>N</code>')}。路徑每多一層，就接一段 <code>S_</code> 加上那一層的名字，名字先經過 <code>str2ident</code>：轉小寫，<code>-</code>、<code>,</code>、<code>.</code>、<code>@</code>、<code>/</code>、<code>+</code>、<code>%</code> 都換成底線。` +
     `所以 ${r('i-soc', '<code>soc</code>')} 變成 <code>S_soc</code>，${r('i-uart', '<code>uart@4000c000</code>')} 變成 <code>S_uart_4000c000</code>。加上 <code>out_dt_define</code> 自動補的前綴 <code>DT_</code>，就是 UART0 的「節點識別字」。`,
     { cite: [GD, '    ret = f"DT_{macro}"'] })
  .fig({
    type: 'chain', id: 'id',
    items: [
      { id: 'i-path', fn: '/soc/uart@4000c000', file: '節點路徑', depth: 0 },
      { id: 'i-n', fn: 'N', file: '根節點', depth: 1 },
      { id: 'i-soc', fn: 'N_S_soc', file: '+ S_soc', depth: 2 },
      { id: 'i-uart', fn: 'N_S_soc_S_uart_4000c000', file: '+ S_uart_4000c000', depth: 3 },
      { id: 'i-dt', fn: 'DT_N_S_soc_S_uart_4000c000', file: 'out_dt_define 補 DT_', depth: 4, cls: 'hot', note: '後面所有巨集都以它開頭' },
    ],
    caption: '由上往下把路徑每一層拆開、把特殊字元換成底線，最後補上 DT_ 前綴，成為 UART0 所有巨集的共同開頭。',
  })
  .aside('這個轉換不是一對一的：<code>foo-bar</code> 和 <code>foo_bar</code> 會得到同一個名字。原始碼沒有檢查這種碰撞，本教材不推測它會怎麼處理。<code>B1</code> 的 24 個節點沒有這種情況。' +
     '<br><code>main()</code> 先對所有節點算好 <code>z_path_id</code>，才開始寫任何巨集。原始碼註解說原因：寫某個節點的巨集時，可能要引用它的子節點的名字。',
     { kind: 'deep' })
  .conclude('gen_defines.py 把節點路徑的每一層接成 N_S_…，非法字元換成底線，UART0 的節點識別字是 DT_N_S_soc_S_uart_4000c000。',
    { proof: '<code>devicetree_generated.h</code>：<code>#define DT_N_S_soc_S_uart_4000c000_PATH "/soc/uart@4000c000"</code>；以這個識別字開頭的 <code>#define</code> 共 135 行（<code>grep -c \'^#define DT_N_S_soc_S_uart_4000c000\'</code>）；連同別名和其他巨集的引用，這個識別字共出現在 157 行' })

  // ── 2 ────────────────────────────────────────────────
  .section('把每個值寫成一行定義', {
    goal: 'UART0 的位址、大小、中斷號、鮑率（每秒送幾個位元），各自是一個 <code>#define</code>，值就是那個數字。',
    problem: '有了名字，接著要決定「一個值」怎麼對應「一個巨集」。<code>reg</code> 可以有好幾段，每段有位址和大小；屬性有整數、字串、陣列。' +
      '規則必須機械化：<b>名字 = 節點識別字 + 這個值在節點裡的位置</b>，例如「第 0 段 reg 的位址」。這樣 C 那邊只要用同一套規則拼名字，就能找到值。' })
  .p('<code>main()</code> 依 <code>dep_ordinal</code> 的順序，對每個節點呼叫一串 <code>write_*</code>。看處理 <code>reg</code> 的那一個：')
  .code({
    file: GD, fn: 'def write_regs(node: edtlib.Node) -> None:', end: '    for macro, val in name_vals:', to: 'out_dt_define(macro, val)', toNear: 480,
    focus: {
      ad: { has: 'idx_macro = f"{path_id}_REG_IDX_{i}_VAL_ADDRESS"', refs: ['v-ad'] },
      adv: { has: 'idx_vals.append((idx_macro, f"{reg.addr} /* {hex(reg.addr)} */"))', refs: ['v-ad'] },
      sz: { has: 'idx_macro = f"{path_id}_REG_IDX_{i}_VAL_SIZE"', refs: ['v-sz'] },
    },
  })
  .p(`第 <code>i</code> 段 reg 的位址叫 ${r('v-ad', '<code>…_REG_IDX_&lt;i&gt;_VAL_ADDRESS</code>')}，值是上一回 edtlib 算好的 <code>reg.addr</code>，寫成十進位，後面附十六進位的註解；大小叫 ${r('v-sz', '<code>…_REG_IDX_&lt;i&gt;_VAL_SIZE</code>')}。` +
     `一般屬性由 <code>write_vanilla_props</code> 處理，名字是 <code>…_P_&lt;屬性名&gt;</code>，例如 ${r('v-cs', '<code>current-speed</code>')} 變成 <code>_P_current_speed</code>。它只走上一回的 <code>node.props</code>。節點有 binding 時，裡面是 binding 宣告過的屬性。節點沒有 binding 時，只有 <code>compatible</code>、<code>reg</code>、<code>status</code> 這類標準屬性，其他屬性不會產生巨集。例外是 <code>/cpus</code> 和 <code>/zephyr,user</code>（給應用程式放自訂屬性的節點）：<code>gen_edt.py</code> 要求工具直接從屬性的寫法推出 binding，所以裡面的每個屬性都有巨集。<code>B1</code> 的 <code>/cpus</code> 就有 <code>DT_N_S_cpus_P_timebase_frequency</code>。`,
     { cite: [[GD, '        macro = f"{node.z_path_id}_P_{prop_id}"'], [EDT, '_DEFAULT_PROP_TYPES: dict[str, str] = {'], [GE, 'infer_binding_for_paths=["/zephyr,user", "/cpus"],']] })
  .fig({
    type: 'table', id: 'vals',
    cols: ['值', '巨集名稱（省略 DT_N_S_soc_S_uart_4000c000 前綴）', '寫進 .h 的值'],
    rows: [
      { id: 'v-ad', cells: ['reg[0] 位址', '<code>_REG_IDX_0_VAL_ADDRESS</code>', '<code>1073790976 /* 0x4000c000 */</code>'], cls: 'hot' },
      { id: 'v-sz', cells: ['reg[0] 大小', '<code>_REG_IDX_0_VAL_SIZE</code>', '<code>76 /* 0x4c */</code>'] },
      { id: 'v-irq', cells: ['中斷號', '<code>_IRQ_IDX_0_VAL_irq</code>', '<code>5</code>'] },
      { id: 'v-pri', cells: ['中斷優先級', '<code>_IRQ_IDX_0_VAL_priority</code>', '<code>3</code>'] },
      { id: 'v-cs', cells: ['current-speed', '<code>_P_current_speed</code>', '<code>115200</code>'], cls: 'hot' },
      { id: 'v-st', cells: ['status', '<code>_STATUS_okay</code>', '<code>1</code>'], cls: 'meta' },
    ],
    caption: '每個值一行，名字可以從「節點 + 位置」推出來。status 也有字串版 _P_status，值是 "okay"，但 C 前處理器不能比較字串。所以判斷時用的是表中的 _STATUS_okay：這個巨集存在、值為 1，就代表 okay。',
  })
  .aside('中斷的兩個名字 <code>irq</code>、<code>priority</code> 來自上一回 NVIC binding 的 <code>interrupt-cells</code>，所以換一顆中斷控制器，巨集名稱裡的欄位名也會跟著換。<br>' +
     '<code>gen_defines.py</code> 也是先寫到 <code>devicetree_generated.h.new</code>，再用 <code>ONLY_IF_DIFFERENT</code> 蓋過去：沒變就不動修改時間，整個專案不必重編。',
     { kind: 'deep' })
  .conclude('write_regs 和 write_vanilla_props 依「節點識別字 + 位置」機械地命名；UART0 的位址是 _REG_IDX_0_VAL_ADDRESS = 1073790976，鮑率是 _P_current_speed = 115200。',
    { proof: '<code>devicetree_generated.h</code> 第 2466 行 <code>#define DT_N_S_soc_S_uart_4000c000_REG_IDX_0_VAL_ADDRESS 1073790976 /* 0x4000c000 */</code>、第 2511 行 <code>…_P_current_speed 115200</code>、第 2478 行 <code>…_IRQ_IDX_0_VAL_irq 5</code>',
      cite: [DC, 'file(COPY_FILE ${DEVICETREE_GENERATED_H}.new ${DEVICETREE_GENERATED_H} ONLY_IF_DIFFERENT)'] })

  // ── 3 ────────────────────────────────────────────────
  .section('讓驅動不必寫死路徑也找得到節點', {
    goal: '驅動用「第 0 個 ti,stellaris-uart」就能拿到 UART0，而且只為 status 為 okay 的節點建裝置。',
    problem: '驅動 <code>uart_stellaris.c</code> 是給所有用這顆 UART 的板子共用的。它不可能寫死 <code>DT_N_S_soc_S_uart_4000c000</code>：別的板子的位址不同，路徑也不同。' +
      '驅動只知道自己是 <code>ti,stellaris-uart</code> 的驅動。所以需要一個<b>別名</b>：「第 n 個 <code>ti,stellaris-uart</code> 節點」→ 真正的節點識別字。' })
  .code({
    file: GD, fn: 'def write_idents_and_existence(node: edtlib.Node) -> None:', end: '        out_dt_define(ident, f"DT_{node.z_path_id}", width=maxlen)',
    skip: [['    # Node label tokens', '    out_dt_define(f"{node.z_path_id}_EXISTS", 1)']],
    focus: {
      al: { has: 'idents = [f"N_ALIAS_{str2ident(alias)}" for alias in node.aliases]', refs: ['a-al'] },
      inst: { has: 'instance_no = node.edt.compat2nodes[compat].index(node)', refs: ['a-in'] },
      lbl: { has: 'idents.extend(f"N_NODELABEL_{str2ident(label)}" for label in node.labels)', refs: ['a-lb'] },
      def: { has: 'out_dt_define(ident, f"DT_{node.z_path_id}", width=maxlen)', refs: ['a-al', 'a-in', 'a-lb'] },
    },
  })
  .p(`每種別名都只是一行 <code>#define 別名 節點識別字</code>：板子 <code>aliases</code> 裡的 ${r('a-al', '<code>uart-0</code>')}、DTS 標籤 ${r('a-lb', '<code>uart0</code>')}、以及 ${r('a-in', '<b>instance 編號</b>')}。` +
     'instance 編號是節點在 <code>compat2nodes[compat]</code> 這個清單裡的位置。這個清單怎麼排，決定了「第 0 個」是誰：')
  .code({
    file: EDT, fn: '    def _init_luts(self) -> None:', end: '        for nodeset in self.scc_order:', to: 'self.compat2nodes[compat].extend(nodes)', toNear: 2999,
    from: '        for node in self.nodes:',
    skip: [['            for label in node.labels:', '                self.label2node[label] = node'],
           ['                if compat in self.compat2vendor:', "f\"has unknown vendor prefix '{vendor}'\")"]],
    focus: {
      ok: { has: 'self.compat2okay[compat].append(node)', refs: ['a-in'] },
      first: { has: 'for compat, nodes in self.compat2okay.items():', refs: ['a-in'] },
    },
  })
  .p('<b>okay 的節點先排</b>，不是 okay 的接在後面。所以 okay 的節點永遠拿到最小的編號。disabled 的節點也有 instance 編號，只是排在最後。驅動最後用 <code>DT_INST_FOREACH_STATUS_OKAY</code> 走過所有 okay 的 instance，這個巨集展開後只剩 <code>gen_defines.py</code> 算好的清單 <code>fn(0) fn(1) fn(2)</code>，只列 okay 的編號。',
     { cite: [DTH, '#define DT_INST_FOREACH_STATUS_OKAY(fn) \\'] })
  .fig({
    type: 'table', id: 'alias',
    cols: ['別名巨集', '指向', 'uart0 被 overlay 關掉後'],
    rows: [
      { id: 'a-in', cells: ['<code>DT_N_INST_0_ti_stellaris_uart</code>', '<code>DT_N_S_soc_S_uart_4000c000</code>', '<b>改指</b> <code>…_uart_4000d000</code>（UART1）'], cls: 'hot' },
      { id: 'a-in2', cells: ['<code>DT_N_INST_2_ti_stellaris_uart</code>', '<code>DT_N_S_soc_S_uart_4000e000</code>（UART2）', '<b>改指</b> <code>…_uart_4000c000</code>（被關掉的 UART0）'] },
      { id: 'a-lb', cells: ['<code>DT_N_NODELABEL_uart0</code>', '<code>DT_N_S_soc_S_uart_4000c000</code>', '不變'] },
      { id: 'a-al', cells: ['<code>DT_N_ALIAS_uart_0</code>', '<code>DT_N_S_soc_S_uart_4000c000</code>', '不變'] },
      { id: 'a-num', cells: ['<code>DT_FOREACH_OKAY_INST_ti_stellaris_uart(fn)</code>', '<code>fn(0) fn(1) fn(2)</code>', '<code>fn(0) fn(1)</code>'], cls: 'meta' },
    ],
    caption: '第三欄是另開一個 build 目錄做的實驗（只設定、不編譯；做法見第 4 回第 2 節，把參數換成 <code>-DEXTRA_DTC_OVERLAY_FILE=</code>）：加一個把 <code>&amp;uart0</code> 設成 <code>status = "disabled"</code> 的 overlay（疊在板子 <code>.dts</code> 後面的補丁檔）重跑設定。instance 編號依「okay 在前、disabled 在後」重排，所以會位移：UART0 被排到 2 號。<code>FOREACH</code> 只列 okay 的 0、1，驅動不會為 UART0 建裝置。標籤和 alias 跟著節點走，不會位移。',
  })
  .aside('實務原則：<code>DT_INST_*</code> 是給驅動用的，驅動要走過「所有同型號的裝置」。應用程式要指定某一個硬體時，應該用 <code>DT_NODELABEL</code>、<code>DT_ALIAS</code> 或 <code>DT_CHOSEN</code>。這三種別名跟著節點走，overlay 開關別的節點時不會位移。', { kind: 'note' })
  .conclude('gen_defines.py 為每個節點寫出 alias、標籤、instance 三種別名；instance 編號讓 okay 的節點排在前面、disabled 的排在後面，B1 的 DT_N_INST_0_ti_stellaris_uart 指向 UART0。',
    { proof: '<code>devicetree_generated.h</code> 第 2459–2461 行三個別名都 <code>#define</code> 成 <code>DT_N_S_soc_S_uart_4000c000</code>；第 3425 行 <code>DT_FOREACH_OKAY_INST_ti_stellaris_uart(fn) fn(0) fn(1) fn(2)</code>。overlay 實驗：<code>DT_N_INST_0_ti_stellaris_uart DT_N_S_soc_S_uart_4000d000</code>、<code>DT_N_INST_2_ti_stellaris_uart DT_N_S_soc_S_uart_4000c000</code>、<code>NUM_OKAY 2</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把巨集一層一層拼回數字', {
    goal: '驅動裡的 <code>DT_INST_REG_ADDR(0)</code> 被前處理器展開成 <code>1073790976U</code>。',
    problem: '驅動手上只有兩樣東西：自己的 compatible 和 instance 編號 0。產生出來的 <code>.h</code> 裡有一行 <code>…_REG_IDX_0_VAL_ADDRESS 1073790976</code>。' +
      '中間要靠<b>巨集拼接</b>：C 前處理器的 <code>##</code> 運算子可以把兩段文字黏成一個新的識別字，新識別字如果剛好是另一個巨集，就會被繼續展開。只要拼出來的名字和上一節的命名規則一致，就能找到值。' })
  .p('先用一個小例子看懂 <code>##</code> 的一條規則：<b>緊貼 <code>##</code> 的參數不會先展開</b>，直接以原文黏起來。要讓參數先展開，就要多包一層巨集：')
  .fig({
    type: 'table', id: 'cat',
    cols: ['寫法', '前處理器的結果', '原因'],
    rows: [
      { cells: ['<code>#define CAT(a, b) a ## b</code><br><code>#define ID foo</code>、<code>#define foo_bar 42</code>', '—', '準備'] },
      { cells: ['<code>CAT(ID, _bar)</code>', '<code>ID_bar</code>', '<code>ID</code> 緊貼 <code>##</code>，沒有先換成 <code>foo</code>'], cls: 'dim' },
      { cells: ['<code>#define XCAT(a, b) CAT(a, b)</code><br><code>XCAT(ID, _bar)</code>', '<code>42</code>', '<code>XCAT</code> 的參數沒貼 <code>##</code>，先展開成 <code>foo</code>；<code>CAT</code> 黏成 <code>foo_bar</code>，再展開成 <code>42</code>'], cls: 'hot' },
    ],
    caption: '用 arm-zephyr-eabi-gcc -E -P 實跑的結果。下面的 DT_REG_ADDR_BY_IDX 就是外層，DT_CAT4 就是內層。',
  })
  .p('驅動檔開頭先宣告自己是哪種裝置：<code>#define DT_DRV_COMPAT ti_stellaris_uart</code>（逗號已換成底線）。然後每個 instance 展開一次這個巨集（其中 <code>volatile</code> 告訴 C 編譯器「這個位址連著硬體暫存器，每次讀寫都必須真的發出指令，不得快取或省略」）：')
  .code({
    file: DRV, fn: '#define UART_STELLARIS_INIT(n)', end: 'DT_INST_FOREACH_STATUS_OKAY(UART_STELLARIS_INIT)',
    focus: {
      reg: { has: '.uart = (volatile struct _uart *)DT_INST_REG_ADDR(n),', refs: ['x-0', 'x-5'] },
      clk: { has: '.sys_clk_freq = DT_INST_PROP_BY_PHANDLE(n, clocks, clock_frequency),' },
      bd: { has: '.baud_rate = DT_INST_PROP(n, current_speed),' },
      each: { has: 'DT_INST_FOREACH_STATUS_OKAY(UART_STELLARIS_INIT)', refs: ['x-0'] },
    },
  })
  .p('<code>DT_INST_REG_ADDR(0)</code> 一路經過這些定義：')
  .code({
    file: DTH, fn: '#define DT_INST_REG_ADDR(inst) DT_INST_REG_ADDR_BY_IDX(inst, 0)', end: '#define DT_INST_REG_ADDR(inst) DT_INST_REG_ADDR_BY_IDX(inst, 0)',
    focus: { a: { has: '#define DT_INST_REG_ADDR(inst) DT_INST_REG_ADDR_BY_IDX(inst, 0)', refs: ['x-0'] } },
    title: 'devicetree.h（第 1 層）',
  })
  .code({
    file: DTH, fn: '#define DT_REG_ADDR_BY_IDX_RAW(node_id, idx) \\', end: 'DT_CAT4(node_id, _REG_IDX_, idx, _VAL_ADDRESS)',
    focus: { cat: { has: 'DT_CAT4(node_id, _REG_IDX_, idx, _VAL_ADDRESS)', refs: ['x-4'] } },
    title: 'devicetree.h（最後一層：拼名字）',
  })
  .fig({
    type: 'chain', id: 'exp',
    items: [
      { id: 'x-0', fn: 'DT_INST_REG_ADDR(0)', file: 'uart_stellaris.c', depth: 0 },
      { id: 'x-1', fn: 'DT_REG_ADDR_BY_IDX(DT_DRV_INST(0), 0)', file: 'devicetree.h', depth: 1 },
      { id: 'x-2', fn: 'DT_INST(0, ti_stellaris_uart) → DT_N_INST_0_ti_stellaris_uart', file: 'DT_DRV_COMPAT', depth: 2 },
      { id: 'x-3', fn: 'DT_N_S_soc_S_uart_4000c000', file: '上一節的 instance 別名', depth: 3 },
      { id: 'x-4', fn: 'DT_N_S_soc_S_uart_4000c000 ## _REG_IDX_ ## 0 ## _VAL_ADDRESS', file: 'DT_CAT4', depth: 4 },
      { id: 'x-5', fn: '1073790976U', file: 'DT_U32_C 補 U', depth: 5, cls: 'hot', note: '0x4000c000' },
    ],
    caption: '前處理器在進入編譯前就把這 6 層文字代換做完了；C 編譯器真正看到的只有最後一行的無號整數 1073790976U。',
  })
  .p(`${r('x-2', '<code>DT_INST(0, ti_stellaris_uart)</code>')} 拼出上一節的 instance 別名，它再展開成 ${r('x-3', '節點識別字')}；` +
     `${r('x-4', '<code>DT_CAT4</code>')} 把節點識別字、<code>_REG_IDX_</code>、<code>0</code>、<code>_VAL_ADDRESS</code> 黏成第 2 節的那個巨集名，前處理器再把它換成 ${r('x-5', '數字')}。整個過程只在前處理器裡發生，編譯器看到的只是一個整數常數。`,
     { cite: [DTH, '#define DT_INST(inst, compat) UTIL_CAT(DT_N_INST, DT_DASH(inst, compat))'] })
  .aside('<code>DT_U32_C(_v)</code> 在一般情況下是 <code>UINT32_C(_v)</code>，所以結果帶 <code>U</code> 後綴，型別是無號 32 位元。<code>DT_DASH(0, ti_stellaris_uart)</code> 在每個參數前面加一個底線，得到 <code>_0_ti_stellaris_uart</code>，再和 <code>DT_N_INST</code> 黏起來。' +
     '<br><code>devicetree.h</code> 另外有 <code>DT_CAT</code>、<code>DT_CAT3</code> 到 <code>DT_CAT8</code>，差別只在參數個數。',
     { kind: 'deep' })
  .conclude('DT_INST_REG_ADDR(0) 經過 instance 別名找到 UART0 的節點識別字，再用 DT_CAT4 拼出 _REG_IDX_0_VAL_ADDRESS，最後只剩 1073790976U。',
    { proof: '取 <code>compile_commands.json</code> 裡 <code>uart_stellaris.c</code> 的編譯指令，把 <code>-c</code> 換成 <code>-E -P</code>：<code>static const struct uart_stellaris_config uart_stellaris_dev_cfg_0 = { .uart = (volatile struct _uart *)1073790976U, .sys_clk_freq = 12000000, };</code>、<code>uart_stellaris_dev_data_0 = { .baud_rate = 115200, };</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('讓這些值在執行期不花任何成本', {
    goal: '執行期沒有任何程式去查 devicetree：UART0 的位址和時脈頻率已經是 flash 裡的常數。',
    problem: 'Linux 在開機時把 devicetree 的二進位檔交給核心，核心在執行期解析它、建一棵樹、再讓驅動查表。這需要解析器的程式碼、存樹的記憶體，以及開機時間。' +
      '<code>B1</code> 的 RAM 只有 64 KB。前一節已經看到，展開後的驅動原始碼裡只剩整數常數。所以猜得到：<b>編譯器會把這些常數直接寫進 flash 裡的 <code>const</code> 結構，執行期不需要任何查表</b>。' })
  .p('上一節的展開結果，<code>DT_INST_FOREACH_STATUS_OKAY</code> 為 3 個 okay 的 UART 各產生一份 <code>uart_stellaris_dev_cfg_&lt;n&gt;</code>，它們是 <code>static const</code>，連結器放在 flash 的 <code>rodata</code>（唯讀資料的區段）。直接讀 <code>zephyr.elf</code>：')
  .fig({
    type: 'memory', id: 'cfg', title: 'zephyr.elf 的 rodata，從 0x22b0 開始（每格 4 B；ARM 是小端序，低位元組在前，這裡已換回數值）',
    regions: [
      { id: 'c-2a', label: '0x4000e000', sub: 'cfg_2.uart', w: 4, cls: 'dim' },
      { id: 'c-2b', label: '12000000', sub: 'cfg_2.sys_clk_freq', w: 4, cls: 'dim' },
      { id: 'c-1a', label: '0x4000d000', sub: 'cfg_1.uart', w: 4, cls: 'dim' },
      { id: 'c-1b', label: '12000000', sub: 'cfg_1.sys_clk_freq', w: 4, cls: 'dim' },
      { id: 'c-0a', label: '0x4000c000', sub: 'cfg_0.uart', w: 4, cls: 'hot' },
      { id: 'c-0b', label: '12000000', sub: 'cfg_0.sys_clk_freq', w: 4, cls: 'data' },
    ],
    ptrs: [ { id: 'c-p0', label: 'uart_stellaris_dev_cfg_0 @0x22c0', at: 'c-0a' } ],
    spans: [ { id: 'c-flash', label: '全部在 flash（rodata 0x22ac 起）', from: 'c-2a', to: 'c-0b', side: 'bottom' } ],
    caption: '三份 config 各 8 B，緊緊排在一起。時脈 12000000 來自 <code>clocks = &lt;&amp;sysclk&gt;</code> 指到的 <code>/system-clock</code> 節點的 <code>clock-frequency</code>。',
  })
  .p(`驅動在執行期用的是 <code>dev-&gt;config-&gt;uart</code>：從 flash 的 ${r('c-0a', '<code>0x22c0</code> 讀出指標 <code>0x4000c000</code>')}（旁邊 ${r('c-0b', '<code>0x22c4</code> 是時脈 <code>12000000</code>')}），然後直接存取暫存器。整個 <code>zephyr.elf</code> 裡沒有 devicetree 解析器，也沒有 <code>edt.pickle</code> 的任何內容；留下來的 DTS 字串只有 3 個啟用裝置的名稱：<code>"uart@4000c000"</code>、<code>"uart@4000d000"</code>、<code>"uart@4000e000"</code>。它們是 <code>struct device</code> 的 <code>name</code> 欄位，給 <code>device_get_binding()</code> 用名字找裝置。`,
     { cite: ['zephyr/include/zephyr/device.h', 'DT_PROP_OR(node_id, label, DT_NODE_FULL_NAME(node_id))'] })
  .aside('鮑率 115200 不在 rodata：<code>uart_stellaris_dev_data_0</code> 不是 <code>const</code>，因為執行期可以改鮑率（<code>B1</code> 開了 <code>CONFIG_UART_USE_RUNTIME_CONFIGURE</code>）。它在 RAM 的 <code>datas</code> 區段 <code>0x20000024</code>，初值 <code>0x0001c200</code> 存在 flash，開機時被複製過去（Ch3 第 2 回）。',
     { kind: 'deep' })
  .conclude('DT_* 巨集在前處理階段就變成整數，UART0 的 config 是 flash 裡 0x22c0 的 8 個位元組 {0x4000c000, 12000000}；執行期不解析、不查表。',
    { proof: '<code>arm-zephyr-eabi-nm -S</code>：<code>000022c0 00000008 r uart_stellaris_dev_cfg_0</code>；<code>objdump -s -j rodata --start-address=0x22c0 --stop-address=0x22c8</code> → <code>00c00040 001bb700</code>（小端序：<code>0x4000c000</code>、<code>0x00b71b00</code>=12000000）' })

  .verify('<ol>' +
    '<li>名字：<code>#define DT_N_S_soc_S_uart_4000c000_PATH "/soc/uart@4000c000"</code>，UART0 的節點識別字由路徑機械地轉出。</li>' +
    '<li>值：<code>…_REG_IDX_0_VAL_ADDRESS 1073790976</code>、<code>…_IRQ_IDX_0_VAL_irq 5</code>、<code>…_P_current_speed 115200</code>，每個值一行 <code>#define</code>。</li>' +
    '<li>別名：<code>DT_N_INST_0_ti_stellaris_uart</code> → <code>DT_N_S_soc_S_uart_4000c000</code>；關掉 uart0 的 overlay 會讓它改指 UART1。</li>' +
    '<li>展開：<code>gcc -E</code> 後 <code>.uart = (volatile struct _uart *)1073790976U</code>，驅動拿到的是整數常數。</li>' +
    '<li>零執行期成本：<code>uart_stellaris_dev_cfg_0</code>（0x22c0，8 B）在 flash 裡已是 <code>{0x4000c000, 12000000}</code>。</li></ol>')
  .next('DTS 這條線走完了：UART0 從 <code>.dtsi</code> 變成 flash 裡的常數。可是 <code>uart_stellaris.c</code> 這個檔案本身為什麼會被編譯？決定它的是 <code>CONFIG_UART_STELLARIS=y</code>，那是 Kconfig 的工作。下一回進入 <code>kconfig</code> 模組，先看板子的 defconfig 和 <code>prj.conf</code> 怎麼合併成一份 <code>.config</code>。')
  .emit();
