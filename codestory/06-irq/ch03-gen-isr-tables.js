// 第 3 回：在 build 時把紀錄排成兩張表
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-isr/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const CM = 'zephyr/CMakeLists.txt';
const ACM = 'zephyr/arch/common/CMakeLists.txt';
const ISRT = 'zephyr/arch/common/isr_tables.c';
const GEN = 'zephyr/scripts/build/gen_isr_tables.py';
const PAR = 'zephyr/scripts/build/gen_isr_tables_parser_carrays.py';
const OUT = 'build-isr/zephyr/isr_tables.c';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>IRQ_CONNECT</code> 裡的 <code>Z_ISR_DECLARE</code> 在 <code>.intList</code> section 留下一筆 16 B 的 {irq, flags, func, param}。' +
          '<code>B8</code> 第一次連結的產物 <code>zephyr_pre0.elf</code> 裡有 8 B 表頭 {43, 0} 和 4 筆紀錄；最後的 <code>zephyr.elf</code> 裡沒有。這回把這些紀錄變成第 1 回看到的兩張表。')

  // ── 1 ────────────────────────────────────────────────
  .section('先連結一次，拿到每個 ISR 的位址', {
    goal: 'build 時先產生一個「草稿」ELF，從裡面讀出 .intList，再產生表格的 C 檔，最後才產生真正的 ELF。',
    problem: '表格裡要放 <code>isr4</code> 的位址，可是位址要等 linker 排完所有程式才知道。偏偏表格本身也是要被 linker 排進去的資料。' +
      '這是一個先有雞還是先有蛋的問題：沒有位址就寫不出表格，沒有表格就連結不出位址。' })
  .p('Zephyr 的解法寫在最上層的 <code>CMakeLists.txt</code> 開頭的註解裡：需要產生 ISR 表格時，就做多次連結。')
  .code({
    file: CM, fn: '# Zephyr build system will use a dynamic number of linking stages based on build', end: '# - ISR tables must be generated (CONFIG_GEN_ISR_TABLES=y)',
    focus: {
      pre0: { has: '# zephyr_pre0:  First linking stage', refs: ['f-pre0'] },
      isr:  { has: '# - ISR tables must be generated (CONFIG_GEN_ISR_TABLES=y)', refs: ['f-gen'] },
    },
  })
  .p(`實際把兩次連結串起來的是這一條 CMake 規則：第一次連結先把${r('f-obj', '所有 <code>.o</code>')} 和${r('f-ph', '佔位表函式庫 <code>libisr_tables.a</code>')} 連成 <code>zephyr_pre0.elf</code>，腳本讀出裡面的 <code>.intList</code> 寫成 <code>isr_tables.c</code>，最後再連成真正的 ${r('f-fin', '<code>zephyr.elf</code>')}。`)
  .code({
    file: CM, fn: '  add_custom_command(', near: 1507, end: '    )',
    focus: {
      out: { has: 'OUTPUT isr_tables.c isr_tables_vt.ld isr_tables_swi.ld', refs: ['f-c'] },
      py:  { has: '${ZEPHYR_BASE}/scripts/build/gen_isr_tables.py', refs: ['f-gen'] },
      in:  { has: '--kernel $<TARGET_FILE:${ZEPHYR_LINK_STAGE_EXECUTABLE}>', refs: ['f-pre0'] },
      sec: { has: '--intlist-section .intList', refs: ['f-pre0'] },
    },
  })
  .fig({
    type: 'flow', id: 'stages', title: 'B8 的兩次連結',
    nodes: [
      { id: 'f-ph', label: 'libisr_tables.a', sub: '佔位表（§2）', kind: 'mem', col: 1, row: 0 },
      { id: 'f-obj', label: '所有 .o', sub: '含 .intList 紀錄', kind: 'mem', col: 0, row: 1 },
      { id: 'f-pre0', label: 'zephyr_pre0.elf', sub: '第一次連結', kind: 'stack', col: 1, row: 1 },
      { id: 'f-gen', label: 'gen_isr_tables.py', sub: '讀 .intList（§3）', kind: 'code', col: 2, row: 1 },
      { id: 'f-c', label: 'isr_tables.c', sub: '真正的表（§4）', kind: 'mem', col: 2, row: 2 },
      { id: 'f-fin', label: 'zephyr.elf', sub: '最後一次連結', kind: 'ok', col: 1, row: 2 },
    ],
    edges: [
      { from: 'f-ph', to: 'f-pre0', kind: 'data' },
      { from: 'f-obj', to: 'f-pre0', kind: 'data' },
      { from: 'f-obj', to: 'f-fin', kind: 'data', route: 'vh' },
      { from: 'f-pre0', to: 'f-gen', kind: 'data' },
      { from: 'f-gen', to: 'f-c', kind: 'data' },
      { from: 'f-c', to: 'f-fin', kind: 'data' },
    ],
    caption: '第一次連結用佔位表把位置排好；腳本讀出紀錄寫成 C 檔；最後一次連結用這個 C 檔取代佔位表。',
  })
  .aside('最多可以有三次連結：<code>CONFIG_USERSPACE</code> 或 <code>CONFIG_DEVICE_DEPS</code> 開啟時會多一次 <code>zephyr_pre1</code>。<code>B8</code> 兩個都沒開，所以 <code>ZEPHYR_PREBUILT_EXECUTABLE</code> 是 <code>zephyr_pre0</code>，<code>build-isr/zephyr/</code> 裡只有 <code>zephyr_pre0.elf</code> 和 <code>zephyr.elf</code>。',
    { kind: 'deep', title: '進階（可跳過）：第三次連結' })
  .conclude('ISR 表格要等第一次連結知道位址後才產生；B8 先連結出 zephyr_pre0.elf，gen_isr_tables.py 讀它產生 isr_tables.c，再連結出 zephyr.elf。',
    { proof: '<code>ls build-isr/zephyr/*.elf</code> → <code>zephyr.elf zephyr_pre0.elf</code>；兩者和 <code>isr_tables.c</code> 的時間都是 18:27（同一次 build）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用一樣大小的佔位表，讓位址兩次都一樣', {
    goal: '第一次連結時，兩張表已經以正確的大小佔住位置；換成真正的表之後，所有位址都不變。',
    problem: '腳本讀到的是第一次連結的位址。如果最後一次連結時表格變大或變小，後面所有程式都會挪動，腳本寫進表格的 <code>isr4</code> 位址就錯了。' +
      '所以第一次連結也必須有兩張表，而且大小、所在 section 都和真正的一樣，只是內容先隨便填。' })
  .code({
    file: ISRT, fn: 'const uintptr_t __irq_vector_table _irq_vector_table[IRQ_TABLE_SIZE] = {', end: '};',
    focus: { vt: { has: '[0 ...(IRQ_TABLE_SIZE - 1)] = (uintptr_t)&IRQ_VECTOR_TABLE_DEFAULT_ISR,', refs: ['p-vt'] } },
    title: 'zephyr/arch/common/isr_tables.c（佔位用的向量表）',
  })
  .code({
    file: ISRT, fn: 'struct _isr_table_entry __sw_isr_table _sw_isr_table[IRQ_TABLE_SIZE] = {', end: '};',
    focus: { sw: { has: '[0 ...(IRQ_TABLE_SIZE - 1)] = {(const void *)0x42, &z_irq_spurious},', refs: ['p-sw'] } },
    title: 'zephyr/arch/common/isr_tables.c（佔位用的 software ISR 表）',
  })
  .p(`<code>[0 ... N]</code> 是 GCC 的「範圍初始化」語法：把第 0 到 N 格都填成同一個值。${r('p-vt', '向量表')}全部填 <code>_isr_wrapper</code>，${r('p-sw', 'software ISR 表')}全部填 {<code>0x42</code>, <code>z_irq_spurious</code>}。` +
     '大小都是 <code>IRQ_TABLE_SIZE</code>（43），section 屬性也和產生出來的版本相同。檔案開頭的註解說，填 <code>z_irq_spurious</code> 是為了讓它在第一次連結就不會被當成沒用的函式丟掉，兩次連結的符號才會一樣。',
     { cite: [ISRT, 'z_irq_spurious is used as a placeholder value to ensure that it is not'] })
  .p('這個檔案被編成一個普通的靜態函式庫 <code>libisr_tables.a</code>。兩個檔案定義同一個全域變數通常會連結失敗，這裡不會，因為 linker 對兩種輸入的規則不同：' +
     '直接給的 <code>.o</code> 檔一定全部收進來；<code>.a</code> 裡的 <code>.o</code> 只有在「還有符號沒人定義」時才去拿。' +
     '第一次連結沒有產生的 C 檔，兩張表沒人定義，linker 就從 <code>libisr_tables.a</code> 拿佔位版本；最後一次連結先放進產生的 <code>isr_tables.c.obj</code>，兩張表已經有定義，linker 就不再打開函式庫的佔位版本（下表的 <code>.map</code> 來源可以證實）。',
     { cite: [ACM, '# isr_tables is a normal CMake library and not a zephyr_library because it'] })
  .fig({
    type: 'table', id: 'same', title: '兩次連結的位址（B8，nm 與 .map）',
    cols: ['符號', 'zephyr_pre0.elf', 'zephyr.elf', '來源物件'],
    rows: [
      { id: 'p-vt', cells: ['<code>_irq_vector_table</code>', '<code>0x40</code>（0xac B）', '<code>0x40</code>（0xac B）', 'pre0：<code>libisr_tables.a(isr_tables.c.obj)</code>；final：<code>zephyr_final.dir/isr_tables.c.obj</code>'], cls: 'hot' },
      { id: 'p-sw', cells: ['<code>_sw_isr_table</code>', '<code>0x2000003c</code>（0x158 B）', '<code>0x2000003c</code>（0x158 B）', '同上'], cls: 'hot' },
      { cells: ['<code>isr4</code>', '<code>0x124</code>', '<code>0x124</code>', '<code>main.c</code>'] },
      { cells: ['<code>isr1</code>', '<code>0x218</code>', '<code>0x218</code>', '<code>main.c</code>'] },
      { cells: ['<code>_isr_wrapper</code>', '<code>0x10dc</code>', '<code>0x10dc</code>', '<code>isr_wrapper.c</code>'] },
    ],
    caption: '佔位表與正式表的陣列長度、型別與所在 section 完全相同，因此換表重連後所有函式與表格的位址一字不差。',
  })
  .conclude('arch/common/isr_tables.c 提供同樣大小的佔位表，只在第一次連結被用到；換成產生的表後，B8 兩張表和所有 ISR 的位址都沒有變。',
    { proof: '<code>nm zephyr_pre0.elf</code> 與 <code>nm zephyr.elf</code>：<code>_irq_vector_table</code> 0x40、<code>_sw_isr_table</code> 0x2000003c、<code>isr4</code> 0x124、<code>isr1</code> 0x218 完全相同；<code>.map</code> 的來源分別是 <code>libisr_tables.a</code> 和 <code>zephyr_final.dir/isr_tables.c.obj</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('把每筆紀錄放進它號碼的那一格', {
    goal: '腳本讀完 .intList 後，手上有兩個長度 43 的陣列：direct 的紀錄放進向量表陣列，一般的紀錄放進 software ISR 表陣列。',
    problem: '紀錄在 <code>.intList</code> 裡是照連結順序排的，不是照 IRQ 號碼。腳本要依每筆的 <code>flags</code> 決定放哪張表，依 <code>irq</code> 決定放第幾格；還有一個狀況：兩個驅動可能不小心登記了同一號。' })
  .p('<code>gen_isr_tables.py</code> 的 <code>main</code> 用 <code>elftools</code>（用來解析 ELF 區段與符號表的 Python 套件）打開 <code>zephyr_pre0.elf</code>、取出 <code>.intList</code> 的位元組，交給 parser；<code>B8</code> 沒開 <code>ISR_TABLES_LOCAL_DECLARATION</code>，所以用 <code>gen_isr_tables_parser_carrays.py</code>。parser 先把表頭和每 16 B 拆成 (irq, flags, func, param)，再跑這個迴圈：',
     { cite: [[GEN, 'return irq - offset'], [GEN, 'intlist_data = read_intList_sect(kernel, config.get_intlist_snames())'], [GEN, "parser_module = importlib.import_module('gen_isr_tables_parser_carrays')"], [PAR, 'intlist_entry_fmt = prefix + "iiII"']] })
  .code({
    file: PAR, fn: '        # Process intlist and write to the tables created', end: 'swt[table_index].append((param, func))',
    skip: [['if not vt:', '                    )'], ['if not 0 <= irq - offset < len(vt):', '                    )'],
           ['if not swt:', '                    )'], ['if not 0 <= table_index < len(swt):', '                    )'],
           ['lst = swt[table_index]', '                        )']],
    focus: {
      dir: { has: 'if self.__config.test_isr_direct(flags):', refs: ['a-41', 'a-42'] },
      par: { has: 'if param != 0:', refs: ['a-41'] },
      vt:  { has: 'vt[irq - offset] = func', refs: ['a-41', 'a-42'] },
      idx: { has: 'table_index = self.__config.get_swt_table_index(offset, irq)', refs: ['a-39'] },
      dup: { has: '+ "\\nHas IRQ_CONNECT or IRQ_DIRECT_CONNECT accidentally been invoked "', refs: ['a-39'] },
      app: { has: 'swt[table_index].append((param, func))', refs: ['a-39', 'a-40'] },
    },
  })
  .p(`${r('a-41', '<code>flags</code> 有 direct 位元')}的紀錄，函式位址直接放進向量表陣列 <code>vt</code> 的第 irq 格；direct ISR 不能有參數，有的話報錯。` +
     `其他紀錄算出 ${r('a-39', '<code>table_index</code>')}（<code>B8</code> 沒有多層中斷，就是 irq − offset = irq），把 (param, func) 加進 <code>swt</code> 那一格的串列。<code>B8</code> 沒開共享中斷（<code>CONFIG_SHARED_INTERRUPTS</code>），所以那一格已經有人時報錯，訊息直接問你是不是對同一號呼叫了兩次 <code>IRQ_CONNECT</code>。direct 那一支沒有這個檢查：兩筆 direct 紀錄同一號時，後面的會直接蓋掉前面的，不報錯。`)
  .fig({
    type: 'table', id: 'arr', title: 'B8 的 4 筆紀錄被放到哪裡',
    cols: ['.intList 紀錄 (irq, flags, func, param)', '放進', '那一格變成'],
    rows: [
      { id: 'a-39', cells: ['(39, 0, <code>0x125</code>, <code>0xca55e77e</code>)', '<code>swt[39]</code>', '[(<code>0xca55e77e</code>, <code>0x125</code>)]'], cls: 'hot' },
      { id: 'a-40', cells: ['(40, 0, <code>0x101</code>, <code>0xb01dface</code>)', '<code>swt[40]</code>', '[(<code>0xb01dface</code>, <code>0x101</code>)]'] },
      { id: 'a-41', cells: ['(41, 1, <code>0x1ed</code>, 0)', '<code>vt[41]</code>', '<code>0x1ed</code>'], cls: 'hot' },
      { id: 'a-42', cells: ['(42, 1, <code>0x219</code>, 0)', '<code>vt[42]</code>', '<code>0x219</code>'] },
      { cells: ['其他 39 個號碼', '—', '<code>vt</code> 是 <code>None</code>、<code>swt</code> 是空串列'], cls: 'dim' },
    ],
    caption: 'flags 的第 0 位（ISR_FLAG_DIRECT）決定去向：1 進硬體向量表陣列 vt，0 進軟體查表陣列 swt。',
  })
  .aside('腳本怎麼知道 <code>B8</code> 開了哪些 Kconfig？它讀 <code>zephyr_pre0.elf</code> 的符號表：Zephyr 把每個 <code>CONFIG_*</code> 都放成一個絕對位址符號，值就是設定值（字串設定只記成 1；<code>nm</code> 看到 <code>00000001 A CONFIG_GEN_SW_ISR_TABLE</code>）。<code>gen_isr_config</code> 的 <code>check_sym</code> 就是查這張符號表。',
    { kind: 'deep', title: '進階（可跳過）：腳本從哪裡讀 Kconfig' })
  .conclude('parser 依 flags 把 direct 紀錄放進 vt[irq]、一般紀錄放進 swt[irq]，swt 同一格重複登記會報錯；B8 得到 vt[41]、vt[42] 和 swt[39]、swt[40] 四格有內容。',
    { proof: '產生的 <code>isr_tables.c</code>：向量表最後兩格是 <code>493</code>、<code>537</code>（<code>0x1ed</code>、<code>0x219</code>）；<code>_sw_isr_table</code> 的 <code>/* 39 */</code>、<code>/* 40 */</code> 兩行是 <code>{0xca55e77e, 0x125}</code>、<code>{0xb01dface, 0x101}</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('把空格補上預設值，寫成一個 C 檔', {
    goal: '沒人登記的格子都有安全的預設值，兩個陣列被寫成可以編譯的 isr_tables.c。',
    problem: '<code>vt</code> 裡大多是 <code>None</code>、<code>swt</code> 裡大多是空串列，不能直接寫進 C。向量表的空格要指向誰？software ISR 表的空格又要放什麼？' })
  .code({
    file: PAR, fn: '    def __write_address_irq_vector_table(self, fp):', end: 'fp.write("};\\n")',
    focus: {
      def: { has: 'func = self.__config.vt_default_handler', refs: ['w-vt'] },
      num: { has: 'fp.write(f"\\t{func},\\n")', refs: ['w-num'] },
      nam: { has: 'fp.write(f"\\t((uintptr_t)&{func}),\\n")', refs: ['w-vt'] },
    },
  })
  .p(`向量表的空格用 ${r('w-vt', '<code>vt_default_handler</code>')}：有 software ISR 表時是 <code>_isr_wrapper</code>，否則是 <code>z_irq_spurious</code>。` +
     `注意它分兩種寫法：預設值是名字，寫成 <code>&amp;_isr_wrapper</code>；從 <code>.intList</code> 讀到的是數字，${r('w-num', '直接寫成數字')}。這就是第 1 回看到 <code>493</code>、<code>537</code> 的原因：腳本只知道位址，不知道名字。`,
     { cite: [GEN, 'self.__vt_default_handler = self.__vt_irq_handler'] })
  .code({
    file: PAR, fn: '    def write_isr_table_array(self, fp):', end: 'fp.write("};\\n")',
    skip: [['level2_offset = self.__config.get_irq_baseoffset(2)', 'level3_offset = self.__config.get_irq_baseoffset(3)'],
           ['else:', 'func = self.__config.swt_shared_handler'], ['if level2_offset is not None and i == level2_offset:', 'fp.write(f"\\t/* Level 3 interrupts start here']],
    focus: {
      cst: { has: 'if not self.__config.check_sym("CONFIG_DYNAMIC_INTERRUPTS"):', refs: ['w-const'] },
      emp: { has: 'func = self.__config.swt_spurious_handler', refs: ['w-sp'] },
      one: { has: 'param = f"{self.__swt[i][0][0]:#x}"', refs: ['w-39'] },
      row: { has: 'fp.write(f"\\t{{(const void *){param}, (ISR){func_as_string}}}, /* {i} */\\n")', refs: ['w-39', 'w-sp'] },
    },
  })
  .p(`software ISR 表的空格填 ${r('w-sp', '{0, <code>z_irq_spurious</code>}')}，只有一筆的格子填${r('w-39', '那一筆的參數和函式')}。` +
     `${r('w-const', '沒開 <code>CONFIG_DYNAMIC_INTERRUPTS</code> 時')}，陣列前面會加 <code>const</code>，放在 flash；<code>B8</code> 開了，所以沒有 <code>const</code>（第 1 回的進階說明過它因此放在 RAM）。`)
  .fig({
    type: 'struct', id: 'out', name: 'build-isr/zephyr/isr_tables.c 的結果',
    fields: [
      { id: 'w-vt', name: '_irq_vector_table[0..40]', val: '((uintptr_t)&_isr_wrapper)', note: '空格，用預設值' },
      { id: 'w-num', name: '_irq_vector_table[41], [42]', val: '493, 537', note: 'direct ISR 的位址，寫成十進位數字', cls: 'hot' },
      { id: 'w-sp', name: '_sw_isr_table[0..38], [41], [42]', val: '{(const void *)0x0, (ISR)z_irq_spurious}', cls: 'dim' },
      { id: 'w-39', name: '_sw_isr_table[39]', val: '{(const void *)0xca55e77e, (ISR)0x125}', cls: 'hot' },
      { id: 'w-const', name: '_sw_isr_table 的宣告', val: 'struct _isr_table_entry __sw_isr_table _sw_isr_table[43]', note: '沒有 const（DYNAMIC_INTERRUPTS=y）' },
    ],
    caption: '產出的 C 檔混合兩種寫法：預設入口寫符號名稱（&_isr_wrapper），登記過的 ISR 直接寫第一次連結算出的數字位址。',
  })
  .p('第 37、38 格在這個檔案裡也是 spurious；第 1 回的進階提過，它們是 dynamic 測試在執行時才填的。')
  .conclude('gen_isr_tables.py 把向量表空格填 _isr_wrapper、software ISR 表空格填 {0, z_irq_spurious}，登記過的格子直接寫位址數字，輸出 isr_tables.c 給最後一次連結。',
    { proof: '<code>build-isr/zephyr/isr_tables.c</code>：<code>_irq_vector_table[43]</code> 有 41 行 <code>((uintptr_t)&amp;_isr_wrapper)</code> 和 <code>493</code>、<code>537</code>；<code>_sw_isr_table[43]</code> 有 41 行 <code>z_irq_spurious</code>，第 39、40 格是數字' })

  .verify('把整條產生流程的每一站對起來：' +
    '<ol><li><code>zephyr_pre0.elf</code> 的 <code>.intList</code> 有 4 筆紀錄（第 2 回的 objdump）。</li>' +
    '<li>產生的 <code>isr_tables.c</code> 把它們放到第 39–42 格，其他格是預設值。</li>' +
    '<li>pre0 和 final 的表格與 ISR 位址相同，所以檔案裡的數字在最終 ELF 裡仍然正確。</li>' +
    '<li>執行時 GDB 讀到的表格，和檔案內容一致。</li></ol>',
    { fig: {
      type: 'table', id: 'vfy', title: '一筆紀錄的旅程：isr4（IRQ 39）',
      cols: ['站', '看到的值'],
      rows: [
        { cells: ['<code>.intList</code>（pre0，objdump）', '<code>27000000 00000000 25010000 7ee755ca</code>'] },
        { cells: ['<code>isr_tables.c</code>', '<code>{(const void *)0xca55e77e, (ISR)0x125}, /* 39 */</code>'] },
        { cells: ['<code>nm zephyr.elf</code>', '<code>00000124 T isr4</code>（+1 = <code>0x125</code>）'] },
        { cells: ['GDB <code>p/x _sw_isr_table[39]</code>（main）', '<code>{arg = 0xca55e77e, isr = 0x125}</code>'] },
      ],
    } })
  .next('表格就緒。下一回讓中斷真的發生：測試程式把 39 號設成 pending，CPU 跳到 <code>_isr_wrapper</code>。它怎麼從一個沒有參數的入口，知道自己是第 39 號、該呼叫 <code>isr4(0xca55e77e)</code>？')
  .emit();
