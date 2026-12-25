// intro：一個硬體描述節點會經過哪些工具、住在哪些檔案（概念頁，無原始碼錨點）。
'use strict';
const path = require('path');
const { trace, stepOf } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'intro',
  title: 'Ch2 入門：一個硬體描述經過誰、變成什麼',
  gist: '硬體描述不是在執行時才讀，而是在建置時由幾個工具依序拼起來、解析、配上說明書、寫成巨集，最後被編譯器變成程式裡的一個數字。',
  variant: 'B1：qemu_cortex_m3 / samples/hello_world，Zephyr 4.5.99（commit f6d6c71e94a）',
  scale: '概念頁：方框上的值只用來說明角色，實際數值見總覽頁。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'overview.html', label: '去總覽' },
});

T.panel({ id: 'map', type: 'diagram', title: 'UART0 的參與者', layout: LAYOUT })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });

const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, {
    exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } },
  });
}

st('右上兩個方框是兩個 <b>DTS</b> 檔：左邊是晶片 LM3S6965 的描述，右邊是 qemu_cortex_m3 這塊板子的描述。DTS 是描述硬體的文字，一棵由節點組成的樹，它不是程式，不會被執行。', {
  short: '兩個描述檔', simple: '硬體長什麼樣子寫在文字檔裡：晶片一份，板子一份。',
  focus: ['dtsi', 'board'], add: { 'DTS（devicetree）': '描述硬體的文字格式，一棵由節點和屬性組成的樹', '節點': '樹上的一個硬體，例如 UART0', 'UART': '序列埠：一次送一個字元的週邊，printk 的字就從它出去', '.dtsi': '被別人 include 的 DTS，通常描述晶片' },
});
st('晶片檔宣告 UART0 存在，但把它關著；板子檔回頭指向同一個 UART0，把它打開。左上的 <b>C 前處理器</b>把兩個檔案拼成一個 <code>zephyr.dts.pre</code>。', {
  short: '拼起來', simple: '晶片說「有，但關著」，板子說「打開」，兩份先被接成一份。',
  focus: ['cpp', 'pre'], active: ['p-rd', 'p-out'], add: { 'C 前處理器': '處理 #include 和巨集的工具，這裡借來處理 DTS' },
});
st('<b>dtlib</b> 讀這份檔案，建成一棵樹。同一個節點被寫兩次時，它找回原來那個節點，後寫的屬性蓋過先寫的。', {
  short: '解析', simple: '解析器把文字變成樹，同一個 UART 被提到兩次也只有一個節點。',
  focus: ['dtlib', 'node.st'], active: ['d-read'], add: { dtlib: '只看語法的 DTS 解析器' },
});
st('<b>edtlib</b> 拿每個節點的 <code>compatible</code>（型號字串）去找 <b>binding</b>：一份 YAML 說明書，規定這種裝置有哪些屬性、各是什麼型別、沒寫時預設多少。結果存成 <code>edt.pickle</code>。', {
  short: '配說明書', simple: '另一個工具拿型號找說明書，照說明書把每個值標上型別，然後把整棵樹存起來。',
  focus: ['edtlib', 'yaml', 'node'], active: ['e-yaml', 'e-node'], add: { compatible: '節點的型號字串，例如 ti,stellaris-uart', binding: '某種型號的 YAML 說明書', 'edt.pickle': '解析好的整棵樹，存成 Python 物件檔' },
});
st('<b>gen_defines.py</b> 讀 <code>edt.pickle</code>，把每個值寫成一行 C 巨集 <code>#define DT_…</code>，放進 <code>devicetree_generated.h</code>。名字由節點路徑和欄位機械地拼出來。', {
  short: '寫成巨集', simple: '再一個工具把樹上的每個值寫成一行 C 的定義。',
  focus: ['gen', 'hdr'], active: ['g-read', 'g-write'], add: { 'DT_* 巨集': 'devicetree_generated.h 裡的定義，例如某個節點的位址' },
});
st('最後，編譯驅動 <code>uart_stellaris.c</code> 時，驅動寫的 <code>DT_INST_REG_ADDR(0)</code> 被展開成一個數字，成為 flash 裡一個唯讀結構的初值。執行時沒有人再讀 DTS。', {
  short: '變成常數', simple: '編譯驅動時，巨集變成一個數字，直接寫在唯讀記憶體裡；執行時不用再查。',
  focus: ['gcc', 'cfg'], active: ['c-read', 'c-cfg'], add: { 'instance': '同一種型號的第幾個節點（okay 排前、disabled 排後），驅動用它找節點' },
});
st('先猜猜看：UART0 的 status 在晶片檔是 disabled，在板子檔是 okay。最後是哪一個？', {
  short: '問題 1', simple: '兩個檔案說法相反時，誰說了算？',
  focus: ['dtsi.st', 'board.st', 'node.st'],
  ask: '晶片檔說 disabled、板子檔說 okay。最後 UART0 是開還是關？',
  answer: '開（okay）。板子檔 include 晶片檔，所以拼起來後板子的 <code>&amp;uart0</code> 排在後面；dtlib 對同一個屬性是「清掉舊值、填新值」，後寫的贏。',
});
st('再猜一個：程式跑起來之後，驅動要知道 UART0 的位址，會去讀 edt.pickle 或 DTS 嗎？', {
  short: '問題 2', simple: '程式執行時，硬體描述還在嗎？',
  focus: ['cfg', 'node'],
  ask: '執行期驅動要 UART0 的位址，會去讀 edt.pickle 或 DTS 嗎？',
  answer: '不會。<code>edt.pickle</code> 只活在建置的設定階段；位址在編譯期已經由巨集展開成 <code>0x4000c000</code>，連結後存在 flash 的 <code>uart_stellaris_dev_cfg_0</code>（<code>0x22c0</code>）。執行期只讀這個常數。',
  link: { href: stepOf(path.join(__dirname, 'overview.html'), '板子檔'), label: '去總覽：跟著 UART0 走一遍' },
});

T.emit(path.join(__dirname, 'intro.html'));
