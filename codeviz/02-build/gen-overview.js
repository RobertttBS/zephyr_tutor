// overview：UART0 從晶片 .dtsi、板子 .dts 一路變成 DT_* 巨集，再變成 flash 裡的常數。所有步驟為 narr；數值是 B1 實測。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch2 總覽：UART0 從 .dts 到 DT 巨集',
  gist: '晶片檔先宣告一個關著的 UART，板子檔把它打開；工具把兩個檔案拼起來、解析成一棵樹、照說明書標上型別，再把每個值寫成一行巨集，驅動編譯時把巨集展開成一個寫死在 flash 的位址。',
  lanes: ['前處理', '解析', '產生巨集', '編譯'],
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a），C 檔的 #if 依 build/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的值是 B1 的 zephyr.dts.pre、edt.pickle、devicetree_generated.h、nm/objdump 實測值，只列每一步改變的那幾格。',
  notes: [
    '數值來源：build/zephyr/zephyr.dts.pre、zephyr.dts、edt.pickle（用 .venv/bin/python 載入）、include/generated/zephyr/devicetree_generated.h；gcc -E 展開 uart_stellaris.c；objdump -s -j rodata。',
    '跟著的節點是 UART0（/soc/uart@4000c000，標籤 uart0）。UART1、UART2 走同一條路。',
    '不涵蓋：Kconfig 那一條線（DT_HAS_* 怎麼讀 edt.pickle，見 codestory 第 5 回）、binding 的 include 鏈細節、phandle（clocks）解析、gen_dts_cmake 給 CMake 的 dt_* 函式。',
    '文字詳解見 codestory/02-build/ 第 2、3 回。',
  ],
});

T.fn('board', { file: 'zephyr/boards/qemu/cortex_m3/qemu_cortex_m3.dts', name: 'qemu_cortex_m3.dts', start: 4, end: 32 })
 .fn('dtsi', { file: 'zephyr/dts/arm/ti/lm3s6965.dtsi', name: 'lm3s6965.dtsi：uart0', start: 62, end: 68 })
 .fn('pp', { file: 'zephyr/cmake/modules/extensions.cmake', name: 'zephyr_dt_preprocess()', start: 5712, end: 5766 })
 .fn('pdt', { file: 'zephyr/scripts/dts/python-devicetree/src/devicetree/dtlib.py', name: 'DT._parse_dt()', start: 1180, end: 1229 })
 .fn('pas', { file: 'zephyr/scripts/dts/python-devicetree/src/devicetree/dtlib.py', name: 'DT._parse_assignment()', start: 1335, end: 1388 })
 .fn('bind', { file: 'zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py', name: 'Node._init_binding()', start: 1684, end: 1723 })
 .fn('regs', { file: 'zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py', name: 'Node._init_regs()', start: 2233, end: 2267 })
 .fn('gedt', { file: 'zephyr/scripts/dts/gen_edt.py', name: 'gen_edt.py main()', start: 35, end: 65 })
 .fn('zid', { file: 'zephyr/scripts/dts/gen_defines.py', name: 'node_z_path_id()', start: 154, end: 170 })
 .fn('wreg', { file: 'zephyr/scripts/dts/gen_defines.py', name: 'write_regs()', start: 450, end: 507 })
 .fn('wid', { file: 'zephyr/scripts/dts/gen_defines.py', name: 'write_idents_and_existence()', start: 286, end: 311 })
 .fn('drv', { file: 'zephyr/drivers/serial/uart_stellaris.c', name: 'UART_STELLARIS_INIT()', start: 571, end: 588 })
 .fn('dth', { file: 'zephyr/include/zephyr/devicetree.h', name: 'DT_REG_ADDR_BY_IDX_RAW', start: 2834, end: 2835 });

T.anchors({
  'board.inc':  ['board', 6, '#include <ti/lm3s6965.dtsi>'],
  'dtsi.off':   ['dtsi', 67, 'status = "disabled";'],
  'board.ok':   ['board', 31, 'status = "okay";'],
  'pp.e':       ['pp', 5756, '-E   # Stop after preprocessing'],
  'pdt.ref':    ['pdt', 1207, 'node = self._ref2node(tok.val)'],
  'pas.clr':    ['pas', 1343, 'prop.value = b""'],
  'bind.hit':   ['bind', 1723, 'binding = self.edt._compat2binding[compat, None]'],
  'regs.addr':  ['regs', 2252, 'addr = _translate(to_num(raw_reg[:4*address_cells]), node)'],
  'gedt.pk':    ['gedt', 64, 'write_pickled_edt(edt, args.edt_pickle_out)'],
  'zid.ext':    ['zid', 167, 'components.extend(f"S_{str2ident(component)}" for component in node.path.split("/")[1:])'],
  'wreg.addr':  ['wreg', 465, 'idx_macro = f"{path_id}_REG_IDX_{i}_VAL_ADDRESS"'],
  'wid.inst':   ['wid', 294, 'instance_no = node.edt.compat2nodes[compat].index(node)'],
  'drv.reg':    ['drv', 575, '.uart = (volatile struct _uart *)DT_INST_REG_ADDR(n),'],
  'dth.cat':    ['dth', 2835, 'DT_CAT4(node_id, _REG_IDX_, idx, _VAL_ADDRESS)'],
});

T.panel({ id: 'map', type: 'diagram', title: 'UART0 經過的工具和檔案', layout: LAYOUT,
  legend: '左邊是設定階段執行的工具，右邊是 UART0 所在的檔案。方框上的值是 B1 實測；虛線是工具的輸入輸出，不是 CPU 存取。' });

const v = {
  cpp: '', dtlib: '', edtlib: '', gen: '', gcc: '',
  'dtsi.node': '—', 'dtsi.st': '—', 'board.ref': '—', 'board.st': '—',
  'pre.a': '—', 'pre.b': '—', 'yaml.cs': '—', 'yaml.par': '—',
  'node.st': '—', 'node.reg': '—', 'node.cs': '—', 'node.ord': '—',
  'hdr.inst': '—', 'hdr.addr': '—', 'hdr.cs': '—', 'hdr.ok': '—',
  'cfg.uart': '—', 'cfg.clk': '—',
};
const set = (o) => Object.assign(v, o);
function st(anchor, text, o) {
  const values = {};
  for (const [k, x] of Object.entries(v)) if (x !== '') values[k] = (o.hw || []).includes(k) ? [x, 'hw'] : x;
  T.step(anchor, text, {
    lane: o.lane || 0, exec: 'narr', short: o.short, simple: o.simple, deep: o.deep, cite: o.cite,
    ask: o.ask, answer: o.answer, drill: o.drill,
    P: { map: { active: o.active || [], focus: o.focus || [], values } },
  });
}

// ── 前處理 ────────────────────────────────────────────
T.phase('① 前處理：把晶片檔和板子檔拼成一個檔案');
set({ 'board.ref': '&uart0', 'board.st': '"okay"' });
st('board.inc', '設定階段的 <code>dts</code> 模組找到板子檔 <code>qemu_cortex_m3.dts</code>。它第一件事是 <code>#include &lt;ti/lm3s6965.dtsi&gt;</code>：晶片有哪些週邊，寫在晶片自己的檔案裡；板子只寫「我打開了哪些」。', {
  short: '板子檔', simple: '板子的描述只寫自己打開了什麼，晶片有哪些零件要去另一個檔案找。',
  focus: ['board'], active: ['p-inc'],
});
set({ 'dtsi.node': 'uart@4000c000', 'dtsi.st': '"disabled"' });
st('dtsi.off', '晶片檔宣告了節點 <code>uart0: uart@4000c000</code>：<code>reg = &lt;0x4000c000 0x4c&gt;</code>、<code>interrupts = &lt;5 3&gt;</code>，但 <code>status = "disabled"</code>。不是每塊板子都會接這個 UART，所以晶片檔預設把它關著。', {
  short: '晶片的預設', simple: '晶片的描述說：這裡有一個 UART，但預設是關著的。',
  focus: ['dtsi.node', 'dtsi.st'], hw: ['dtsi.st'],
});
st('board.ok', '板子檔用 <code>&amp;uart0 { … }</code> 回頭指向晶片檔的節點，加上 <code>current-speed = &lt;115200&gt;</code>，再寫 <code>status = "okay"</code>。這時兩個檔案說法相反，還沒有人決定誰贏。', {
  short: '板子打開它', simple: '板子的描述回頭指著同一個 UART，說「我要用它，鮑率 115200」。',
  focus: ['board.ref', 'board.st'], hw: ['board.st'],
});
set({ cpp: 'gcc -E', 'pre.a': 'disabled', 'pre.b': 'okay' });
st('pp.e', '<code>zephyr_dt_preprocess</code> 用 GCC 的 <code>-E</code>（只做前處理、不編譯）把 <code>#include</code> 和巨集全部展開，寫成一個 266 行的 <code>zephyr.dts.pre</code>。UART0 在裡面出現兩次：第 110 行是晶片段（disabled），第 214 行是板子段（okay）。', {
  short: '拼成一個檔案', simple: '先把兩個檔案和它們引用的標頭接成一個長檔案，兩種說法都還在裡面。',
  focus: ['cpp', 'pre'], active: ['p-out'], hw: ['pre.a', 'pre.b'],
  deep: '板子檔不是直接當輸入，而是用 <code>-include</code> 塞進一個空的 <code>empty_file.c</code>；<code>-x assembler-with-cpp</code> 讓 GCC 用組語規則處理，對 <code>#</code> 開頭的行比較寬容。<code>DT_FREQ_M(12)</code> 在 <code>.pre</code> 裡變成 <code>(((12) * 1000) * 1000)</code>，乘法留給 dtlib 算。',
  cite: ['zephyr/cmake/modules/extensions.cmake', 'list(APPEND source_opts -include ${file})'],
});

// ── 解析 ──────────────────────────────────────────────
T.phase('② 解析：疊成一棵樹，配上說明書');
set({ cpp: '', dtlib: '讀 &uart0', 'node.st': '"disabled"' });
st('pdt.ref', 'dtlib 一個 token 一個 token 讀 <code>.pre</code>。讀到第 214 行的 <code>&amp;uart0</code>，<code>_ref2node</code> 在已經建好的樹裡找出標籤是 <code>uart0</code> 的節點，然後用同一個 <code>_parse_node</code> 繼續讀大括號裡的屬性，就像它們本來寫在那個節點裡。', {
  lane: 1, short: '找回同一個節點', simple: '解析器讀到板子的補丁時，不是新建一個 UART，而是找回晶片檔建好的那一個。',
  focus: ['dtlib', 'node.st'], active: ['d-read'],
});
set({ dtlib: 'status ← okay', 'node.st': '"okay"' });
st('pas.clr', '屬性 <code>status</code> 已經存在，<code>_get_prop</code> 把它拿出來移到屬性清單最後；<code>_parse_assignment</code> 第一行就把舊值清成空的，再填 <code>"okay"</code>。同一個屬性永遠只有一份，最後寫的贏。', {
  lane: 1, short: '最後寫的贏', simple: '同一個屬性被寫兩次時，先清掉舊值再填新值，所以板子的說法蓋過了晶片的預設。',
  focus: ['node.st'], active: ['d-read'], hw: ['node.st'],
  ask: '晶片檔說 disabled，板子檔說 okay。誰贏？如果板子檔沒寫 status 呢？',
  answer: '板子檔贏，因為它在 <code>.pre</code> 裡排在後面（第 214 行對第 110 行），<code>_parse_assignment</code> 先清空舊值。板子沒寫的話，晶片的 <code>"disabled"</code> 留著。這個 UART 仍有 instance 巨集，但排在 okay 的節點後面；<code>DT_INST_FOREACH_STATUS_OKAY</code> 不會列到它，驅動也不會為它建裝置。',
});
set({ dtlib: '', edtlib: '查 binding', 'yaml.cs': 'type: int', 'yaml.par': 'default "none"', 'node.cs': '115200（int）' });
st('bind.hit', 'edtlib 用節點的 <code>compatible = "ti,stellaris-uart"</code> 去查「(compatible, bus) → binding」表。UART0 不在匯流排上，查 <code>(compat, None)</code>，找到 <code>ti,stellaris-uart.yaml</code>。binding 說 <code>current-speed</code> 是 <code>int</code>，沒寫的 <code>parity</code> 預設 <code>"none"</code>。', {
  lane: 1, short: '配說明書', simple: '工具拿 UART 的型號去找說明書，照說明書決定每個值是整數還是字串、沒寫的補什麼。',
  focus: ['edtlib', 'yaml', 'node.cs'], active: ['e-yaml', 'e-node'], hw: ['node.cs'],
  deep: '<code>ti,stellaris-uart.yaml</code> 本身只說 <code>reg</code>、<code>interrupts</code> 必填，其餘規則來自它 include 的 <code>uart-controller.yaml</code> 和 <code>base.yaml</code>。<code>_init_props</code> 只為 binding 宣告過的屬性建 <code>Property</code>，DTS 裡多寫了 binding 沒有的屬性就報錯。',
  cite: ['zephyr/dts/bindings/serial/ti,stellaris-uart.yaml', 'include: uart-controller.yaml'],
});
set({ edtlib: '切 reg', 'node.reg': '0x4000c000 / 0x4c' });
st('regs.addr', '<code>reg = &lt;0x4000c000 0x4c&gt;</code> 是 8 個位元組。怎麼切由<b>父節點</b> <code>/soc</code> 決定：<code>#address-cells = 1</code>、<code>#size-cells = 1</code>，所以前 4 個是位址、後 4 個是大小。<code>/soc</code> 的 <code>ranges;</code> 是空的，位址原樣對應。', {
  lane: 1, short: '切 reg', simple: '一串數字哪幾個是位址、哪幾個是大小，看的是上一層節點的規定。',
  focus: ['node.reg'], active: ['e-node'], hw: ['node.reg'],
  deep: '中斷同理：<code>/soc</code> 的 <code>interrupt-parent</code> 指向 NVIC，NVIC 的 binding 用 <code>interrupt-cells: [irq, priority]</code> 把 <code>&lt;5 3&gt;</code> 命名成 <code>irq=5</code>、<code>priority=3</code>。',
  cite: ['zephyr/dts/arm/armv7-m.dtsi', '#size-cells = <1>;'],
});
set({ edtlib: '寫 pickle', 'node.ord': '18' });
st('gedt.pk', '<code>gen_edt.py</code> 建好整個 EDT 物件之後（24 個節點，依賴圖排出 UART0 是第 18 號），寫出給人看的 <code>zephyr.dts</code>（每個屬性附上來源檔案與行號），再用 <code>pickle</code> 把整個物件存成 <code>edt.pickle</code>。之後產生 C 巨集和計算 Kconfig 都讀這個檔，不再重新解析。', {
  lane: 1, short: '存成 pickle', simple: '整棵樹解析一次就存起來，後面要用的人直接讀存好的結果。',
  focus: ['node'], hw: ['node.ord'],
  deep: '依賴圖的規則：子節點依賴父節點，用 phandle 引用別人（例如 <code>clocks = &lt;&amp;sysclk&gt;</code>）就依賴被引用者。UART0 直接依賴 6 <code>/soc</code>、7 NVIC、17 <code>/system-clock</code>，所以排在它們後面。',
  cite: ['zephyr/scripts/dts/python-devicetree/src/devicetree/edtlib.py', '            # A Node always depends on its parent.'],
});

// ── 產生巨集 ──────────────────────────────────────────
T.phase('③ 產生巨集：每個值寫成一行 #define');
set({ edtlib: '', gen: 'N_S_soc_S_uart_4000c000' });
st('zid.ext', '<code>gen_defines.py</code> 載入 <code>edt.pickle</code>，先替每個節點取一個 C 認得的名字：根是 <code>N</code>，每多一層接 <code>S_</code> 加名字，<code>-</code>、<code>,</code>、<code>.</code>、<code>@</code>、<code>/</code>、<code>+</code>、<code>%</code> 這 7 個字元換成底線。UART0 是 <code>DT_N_S_soc_S_uart_4000c000</code>。', {
  lane: 2, short: '取名字', simple: '把節點在樹上的路徑改寫成只有字母、數字、底線的名字，當成所有巨集的開頭。',
  focus: ['gen'], active: ['g-read'],
});
set({ gen: 'write_regs', 'hdr.addr': '1073790976', 'hdr.cs': '115200', 'hdr.ok': '1' });
st('wreg.addr', '<code>write_regs</code> 把第 0 段 reg 的位址寫成 <code>…_REG_IDX_0_VAL_ADDRESS 1073790976 /* 0x4000c000 */</code>；<code>write_vanilla_props</code> 把 <code>current-speed</code> 寫成 <code>…_P_current_speed 115200</code>；status 寫成「<code>…_STATUS_okay</code> 這個巨集存在、值為 1」。名字 = 節點名 + 值在節點裡的位置。', {
  lane: 2, short: '寫值', simple: '每個值寫成一行定義，名字由「哪個節點」加「哪個欄位」機械地拼出來。',
  focus: ['hdr.addr', 'hdr.cs', 'hdr.ok'], active: ['g-write'], hw: ['hdr.addr', 'hdr.cs', 'hdr.ok'],
});
set({ gen: 'write_idents', 'hdr.inst': '→ uart@4000c000' });
st('wid.inst', '驅動不知道路徑，只知道自己是 <code>ti,stellaris-uart</code>。所以 <code>write_idents_and_existence</code> 再寫別名：<code>DT_N_INST_0_ti_stellaris_uart</code> → UART0。instance 編號是節點在 <code>compat2nodes</code> 裡的位置，這張清單 okay 的節點排前面。', {
  lane: 2, short: '寫別名', simple: '再寫一個「這種 UART 的第 0 個」的別名，驅動用型號和編號就找得到節點。',
  focus: ['hdr.inst'], active: ['g-write'], hw: ['hdr.inst'],
  ask: '如果用 overlay 把 uart0 設成 disabled，DT_N_INST_0_ti_stellaris_uart 會指向誰？',
  answer: '指向 UART1（<code>DT_N_S_soc_S_uart_4000d000</code>）。instance 編號讓 okay 的節點排在前面：關掉 uart0 後，uart1、uart2 拿到 0、1，uart0 排到 2（<code>DT_N_INST_2_ti_stellaris_uart</code>）。scratchpad 實驗量到 <code>NUM_OKAY</code> 從 3 變 2，驅動只為 0、1 建裝置。',
});

// ── 編譯 ──────────────────────────────────────────────
T.phase('④ 編譯：巨集變成 flash 裡的常數');
set({ gen: '', gcc: 'DT_INST_REG_ADDR(0)' });
st('drv.reg', '<code>uart_stellaris.c</code> 開頭宣告 <code>DT_DRV_COMPAT ti_stellaris_uart</code>，然後對每個 okay 的 instance 展開 <code>UART_STELLARIS_INIT(n)</code>。instance 0 的 config 初值寫的是 <code>.uart = (volatile struct _uart *)DT_INST_REG_ADDR(0)</code>。', {
  lane: 3, short: '驅動的寫法', simple: '驅動只寫「我這種 UART 第 0 個的位址」，不寫任何具體數字。',
  focus: ['gcc'], active: ['c-read'],
});
set({ gcc: '1073790976U', 'cfg.uart': '0x4000c000', 'cfg.clk': '12000000' });
st('dth.cat', '前處理器一層層展開：<code>DT_INST(0, ti_stellaris_uart)</code> 拼出別名，別名換成節點名，<code>DT_CAT4</code> 再把節點名、<code>_REG_IDX_</code>、<code>0</code>、<code>_VAL_ADDRESS</code> 黏成上一階段寫好的巨集名，最後只剩 <code>1073790976U</code>。編譯器把它當成 <code>static const</code> 的初值，放進 flash 的 <code>0x22c0</code>。', {
  lane: 3, short: '拼回數字', simple: '巨集一層層拼出上一步寫好的那個名字，最後只剩一個數字，直接寫進唯讀記憶體。',
  focus: ['cfg'], active: ['c-read', 'c-cfg'], hw: ['cfg.uart', 'cfg.clk'],
  deep: '<code>gcc -E -P</code> 展開 <code>uart_stellaris.c</code> 的結果：<code>uart_stellaris_dev_cfg_0 = { .uart = (volatile struct _uart *)1073790976U, .sys_clk_freq = 12000000, }</code>。<code>objdump -s -j rodata</code> 在 <code>0x22c0</code> 讀到 <code>00c00040 001bb700</code>（小端序）。執行期 <code>uart_stellaris_poll_out</code> 從這裡讀出 <code>0x4000c000</code>，沒有任何查表。',
  cite: ['zephyr/include/zephyr/devicetree.h', '#define DT_INST(inst, compat) UTIL_CAT(DT_N_INST, DT_DASH(inst, compat))'],
});

T.emit(path.join(__dirname, 'overview.html'));
