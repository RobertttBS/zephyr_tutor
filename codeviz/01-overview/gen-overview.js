// overview：thread_a_sem 從 K_SEM_DEFINE 一路到 .map 位址，再到 thread_a 第一次 k_sem_take。所有步驟為 narr；數值是 B7 實測。
'use strict';
const path = require('path');
const { trace } = require('./project');
const LAYOUT = require('./layout');

const T = trace({
  kind: 'overview',
  title: 'Ch1 總覽：一個 semaphore 從巨集到位址',
  gist: '一行巨集先被編譯成帶初值的資料並貼上類別標籤，連結器把同類資料排在一起、給它一個執行位址和一個存放位址，開機時把初值搬過去，執行緒之後只拿位址來用。',
  lanes: ['編譯期', '連結期', '開機', '執行期'],
  variant: 'B7：qemu_cortex_m3 / samples/synchronization，Zephyr 4.5.99（commit f6d6c71e94a），C 檔的 #if 依 build-sync/zephyr/.config 灰化',
  scale: '不是玩具規模：方框上的值是 objdump、.map、nm 和 GDB 在 B7 上讀到的真實值，只列每一步改變的那幾格。',
  notes: [
    '數值來源：objdump -h app/libapp.a、build-sync/zephyr/zephyr.map、nm zephyr.elf；GDB 停在 z_arm_reset、main、z_impl_k_sem_take(&thread_a_sem)。',
    '跟著的物件是 thread_a_sem（K_SEM_DEFINE(thread_a_sem, 1, 1)）。thread_b_sem 走同一條路，只在排序那一步出現。',
    '不涵蓋：K_THREAD_DEFINE 與 z_init_static_threads（見 codestory 第 4 回）、拿不到時的等待路徑、使用者模式的 SVC 路徑。',
    '文字詳解見 codestory/01-overview/ 第 1～5 回。',
  ],
});

T.fn('main', { file: 'zephyr/samples/synchronization/src/main.c', name: 'samples/synchronization/src/main.c', start: 69, end: 100 })
 .fn('zsem', { file: 'zephyr/include/zephyr/kernel.h', name: 'Z_SEM_INITIALIZER', start: 4036, end: 4042 })
 .fn('ksem', { file: 'zephyr/include/zephyr/kernel.h', name: 'K_SEM_DEFINE', start: 4151, end: 4156 })
 .fn('tsi', { file: 'zephyr/include/zephyr/sys/iterable_sections.h', name: 'TYPE_SECTION_ITERABLE', start: 50, end: 52 })
 .fn('gcc', { file: 'zephyr/include/zephyr/toolchain/gcc.h', name: '___in_section', start: 219, end: 223 })
 .fn('lit_gc', { file: 'zephyr/include/zephyr/linker/iterable_sections.h', name: 'Z_LINK_ITERABLE_GC_ALLOWED', start: 35, end: 38 })
 .fn('lit_ram', { file: 'zephyr/include/zephyr/linker/iterable_sections.h', name: 'ITERABLE_SECTION_RAM_GC_ALLOWED', start: 149, end: 153 })
 .fn('xip', { file: 'zephyr/arch/common/xip.c', name: 'arch_data_copy()', start: 27 })
 .fn('sys', { file: 'build-sync/zephyr/include/generated/zephyr/syscalls/kernel.h', name: 'k_sem_take()（產生的包裝）', start: 1099 })
 .fn('take', { file: 'zephyr/kernel/sem.c', name: 'z_impl_k_sem_take()', start: 149 });

T.anchors({
  'main.def':   ['main', 71, 'K_SEM_DEFINE(thread_a_sem, 1, 1);'],
  'ksem.init':  ['zsem', 4039, '.count = (initial_count),'],
  'ksem.chk':   ['ksem', 4154, 'BUILD_ASSERT(((count_limit) != 0) &&'],
  'tsi.sec':    ['tsi', 52, '__in_section(_##secname, static, _CONCAT(section_postfix, _)) __used __noasan'],
  'gcc.sec':    ['gcc', 220, '__attribute__((section("." Z_STRINGIFY(a)'],
  'lit.sort':   ['lit_gc', 37, '*(SORT_BY_NAME(._##struct_type.static.*));'],
  'lit.grp':    ['lit_ram', 153, '} GROUP_DATA_LINK_IN(RAMABLE_REGION, ROMABLE_REGION)'],
  'xip.copy':   ['xip', 29, 'arch_early_memcpy(&__data_region_start, &__data_region_load_start,'],
  'main.use':   ['main', 82, 'hello_loop(__func__, &thread_a_sem, &thread_b_sem);'],
  'sys.call':   ['sys', 1109, 'return z_impl_k_sem_take(sem, timeout);'],
  'take.dec':   ['take', 162, 'sem->count--;'],
});

T.panel({ id: 'map', type: 'diagram', title: '一個 semaphore 經過的地方', layout: LAYOUT,
  legend: '方框上的值是 B7 實測。實線外框 = 這一步寫入。編譯期、連結期的虛線表示工具產生的輸出，不是 CPU 存取。' });

const v = {
  src: '', cc: '', ld: '', copy: '', task: '',
  'obj.b': '—', 'obj.a': '—', 'flash.a': '—', 'flash.b': '—', 'ram.a': '—', 'ram.b': '—', 'ram.end': '—',
  'sem.head': '—', 'sem.tail': '—', 'sem.count': '—', 'sem.limit': '—',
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

// ── 編譯期 ────────────────────────────────────────────
T.phase('① 編譯期：一行巨集變成帶標籤的資料');
set({ src: '(thread_a_sem, 1, 1)' });
st('main.def', 'sample 在檔案最外層寫了一行 <code>K_SEM_DEFINE(thread_a_sem, 1, 1)</code>：一個名叫 <code>thread_a_sem</code>、一開始可以拿一次、最多也只能累積一次的 semaphore。<code>main.c</code> 裡沒有任何一行呼叫 <code>k_sem_init</code>。', {
  short: '寫下巨集', simple: '程式只寫了一行「我要一個計數為 1 的號誌」，沒有任何初始化的呼叫。',
  focus: ['src'],
});
set({ cc: '展開中', 'sem.head': '&self', 'sem.tail': '&self', 'sem.count': '1', 'sem.limit': '1' });
st('ksem.init', '前處理器把巨集展開成一個<b>帶初值的全域變數</b>：<code>Z_SEM_INITIALIZER</code> 填 <code>count = 1</code>、<code>limit = 1</code>，<code>wait_q</code> 的 head 和 tail 都指向自己，代表空的等待佇列。右下方框顯示的是寫進 <code>.o</code> 的<b>初值樣板</b>，這時 RAM 裡還沒有它。', {
  short: '填初值', simple: '巨集變成一個普通的全域變數，初值在寫程式時就已經知道，直接寫進去。',
  active: ['c-read'], focus: ['sem'], hw: ['sem.head', 'sem.tail', 'sem.count', 'sem.limit'],
  deep: '<code>B7</code> 的等待佇列是雙向串列，<code>Z_WAIT_Q_INIT</code> 展開成 <code>SYS_DLIST_STATIC_INIT(&amp;(wait_q)-&gt;waitq)</code>，head、tail 都填這個串列自己的位址。這個位址是連結期常數，所以能當初值。',
  cite: ['zephyr/include/zephyr/kernel_structs.h', '#define Z_WAIT_Q_INIT(wait_q) { SYS_DLIST_STATIC_INIT(&(wait_q)->waitq) }'],
});
st('ksem.chk', '同一個巨集接著放一個 <code>BUILD_ASSERT</code>：上限不能是 0、初值不能大於上限、上限不能超過 <code>K_SEM_MAX_LIMIT</code>。(1, 1) 全部通過，所以這一行不產生任何程式碼。', {
  short: '編譯期檢查', simple: '因為沒有執行期的初始化函式來檢查參數，檢查改在編譯時做，寫錯就編不過。',
  focus: ['cc'],
  deep: '實測：用 <code>main.c</code> 的編譯參數編一個 <code>K_SEM_DEFINE(bad_sem, 2, 1);</code>，gcc 回報 <code>static assertion failed</code>。<code>B7</code> 的 GCC 支援 C11，<code>BUILD_ASSERT</code> 是 <code>_Static_assert</code>。',
  cite: ['zephyr/include/zephyr/toolchain/gcc.h', '#define BUILD_ASSERT(EXPR, MSG...) _Static_assert((EXPR), "" MSG)'],
});
set({ cc: 'section(...)', 'obj.a': '16 B', 'obj.b': '16 B' });
st('tsi.sec', '<code>STRUCT_SECTION_ITERABLE(k_sem, thread_a_sem)</code> 最後變成 <code>__in_section(_k_sem, static, thread_a_sem_)</code>：叫編譯器不要把它放進一般的 <code>.data</code>，而是放進一個名字標明型別的區段。', {
  short: '貼標籤', simple: '編譯器把這份資料放進一個名字寫著「我是號誌」的格子，而不是跟其他變數混在一起。',
  active: ['c-sec'], focus: ['obj.a'], hw: ['obj.a'],
});
st('gcc.sec', '<code>___in_section</code> 把三段用點接起來，<code>main.c.obj</code> 裡因此多了區段 <code>._k_sem.static.thread_a_sem_</code>（16 B）。thread_b_sem 也有自己的一個，而且在 .o 檔裡排在前面（第 18 個，thread_a 是第 19 個）。', {
  short: '.o 區段', simple: '編譯完，目的檔裡有兩個貼了號誌標籤的小格子，各 16 位元組。',
  focus: ['obj'],
  deep: '<code>objdump -h app/libapp.a</code>：<code>18 ._k_sem.static.thread_b_sem_ 00000010</code>、<code>19 ._k_sem.static.thread_a_sem_ 00000010</code>，對齊 <code>2**2</code>。',
});

// ── 連結期 ────────────────────────────────────────────
T.phase('② 連結期：排成陣列，給兩個位址');
set({ ld: '收集 ._k_sem.static.*', 'ram.a': '[0]', 'ram.b': '[1]', 'ram.end': 'end' });
st('lit.sort', 'linker script 的 <code>*(SORT_BY_NAME(._k_sem.static.*))</code> 抓出所有 .o 的 semaphore 區段，<b>按名字排序</b>後頭尾相接放在一起，前後放 <code>_k_sem_list_start</code> 和 <code>_k_sem_list_end</code>。thread_a 因此排到 thread_b 前面。', {
  lane: 1, short: '排成陣列', simple: '連結器把散在各處、標籤相同的格子收在一起，按名字排好，頭尾各插一面旗子。',
  active: ['l-read'], focus: ['ram'], hw: ['ram.a', 'ram.b', 'ram.end'],
  ask: 'thread_b_sem 在 .o 檔裡排在 thread_a_sem 前面。連結後誰在前？',
  answer: 'thread_a_sem 在前（<code>0x20000040</code>），因為規則是 <code>SORT_BY_NAME</code>：<code>thread_a_sem_</code> 的名字比 <code>thread_b_sem_</code> 小，跟 .o 裡的順序無關。',
  deep: '這一排沒有包 <code>KEEP</code>（巨集名字裡的 <code>GC_ALLOWED</code>），沒人引用的 semaphore 會被 <code>--gc-sections</code> 丟掉。<code>.map</code>：<code>k_sem_area 0x20000040 0x20</code>。',
});
set({ ld: '> RAM AT > FLASH', 'ram.a': '0 (復位)', 'ram.b': '0 (復位)', 'flash.a': '初值', 'flash.b': '初值' });
st('lit.grp', '<code>GROUP_DATA_LINK_IN(RAMABLE_REGION, ROMABLE_REGION)</code> 在 <code>B7</code> 展開成 <code>&gt; RAM AT &gt; FLASH</code>：執行時的位址（VMA）在 RAM 的 <code>0x20000040</code>，初值的存放位址（LMA）在 flash 的 <code>0x2e44</code>。連結器只決定位址，不會寫 RAM，所以復位時 RAM 這兩格還是 0。', {
  lane: 1, short: 'VMA / LMA', simple: '同一份資料拿到兩個位址：執行時用的在可以改寫的記憶體，初值則存在斷電不會消失的記憶體。',
  active: ['l-lma'], focus: ['flash.a', 'ram.a'], hw: ['flash.a', 'flash.b', 'ram.a', 'ram.b'],
  deep: '<code>B7</code> 有 <code>CONFIG_XIP=y</code>，所以走 <code>&gt; vregion AT &gt; lregion</code> 那一支。data 區 LMA 從 <code>0x2e04</code> 開始，<code>k_sem_area</code> 偏移 0x40，所以是 <code>0x2e44</code>。',
  cite: ['zephyr/include/zephyr/linker/linker-tool-gcc.h', '#define GROUP_DATA_LINK_IN(vregion, lregion) > vregion AT > lregion', 143],
  drill: { page: 'linker.html', short: 'VMA / LMA', label: '連結器怎麼算出兩個位址' },
});

// ── 開機 ────────────────────────────────────────────
T.phase('③ 開機：把初值搬進 RAM');
set({ ld: '', copy: '執行中', 'flash.a': '初值', 'ram.a': '已複製', 'ram.b': '已複製', 'sem.head': '20000040', 'sem.tail': '20000040', 'sem.count': '1', 'sem.limit': '1' });
st('xip.copy', '復位時，flash 的 <code>0x2e44</code> 已經是 <code>{0x20000040, 0x20000040, 1, 1}</code>，RAM 的 <code>0x20000040</code> 還是 0。<code>z_prep_c</code> 呼叫 <code>arch_data_copy</code>，把整段 data 區從 flash 複製到 RAM，<code>k_sem_area</code> 跟著被搬過去。<code>CONFIG_ARCH_HAS_NOCACHE_MEMORY_SUPPORT</code> 和 <code>CONFIG_USERSPACE</code> 不在 <code>.config</code> 裡，所以這些分支沒有反灰，但 <code>B7</code> 沒有編譯它們。', {
  lane: 2, short: '開機複製', simple: '開機時，一段通用的程式把所有初值從不會消失的記憶體整批搬到可以改寫的記憶體。',
  active: ['d-r', 'd-w'], focus: ['copy', 'flash.a', 'ram.a'], hw: ['ram.a', 'ram.b', 'sem.head', 'sem.tail', 'sem.count', 'sem.limit'],
  deep: 'GDB 停在 <code>z_arm_reset</code>：<code>x/4wx 0x2e44</code> → <code>0x20000040 0x20000040 0x1 0x1</code>，<code>x/4wx 0x20000040</code> → <code>0 0 0 0</code>。這段複製不分 semaphore 或其他變數，Ch3 第 2 回有完整說明。',
  cite: ['zephyr/arch/arm/core/cortex_m/prep_c.c', 'arch_data_copy();'],
});
// ── 執行期 ────────────────────────────────────────────
T.phase('④ 執行期：只使用，不配置');
set({ copy: '' });
st('main.use', '開機完成、thread_a 開始跑之後，它把 <code>&amp;thread_a_sem</code>（就是 <code>0x20000040</code>）當作自己的 <code>my_sem</code> 傳給 <code>hello_loop</code>。這時 RAM 裡的 semaphore 和 flash 那份一模一樣。', {
  lane: 3, short: '拿到位址', simple: '執行緒手上只有一個編譯時就知道的位址，指向已經準備好的號誌。',
  focus: ['task', 'sem'],
  deep: 'GDB 停在 <code>main</code>：<code>p thread_a_sem</code> → head、tail 都是 <code>0x20000040</code>，<code>count = 1</code>、<code>limit = 1</code>。thread_a 進 <code>hello_loop</code> 時 <code>my_sem</code>=<code>0x20000040</code>、current=<code>0x20000100</code>。',
});

set({ task: 'k_sem_take' });
st('sys.call', '<code>hello_loop</code> 呼叫 <code>k_sem_take(my_sem, K_FOREVER)</code>。<code>B7</code> 沒有使用者模式，產生的包裝只剩 <code>return z_impl_k_sem_take(sem, timeout);</code>，編譯成一條 <code>bl</code>。包裝裡的 <code>#ifdef CONFIG_USERSPACE</code> 分支沒有反灰，因為 <code>CONFIG_USERSPACE</code> 不在 <code>.config</code> 裡。', {
  lane: 3, short: '一次函式呼叫', simple: '執行緒呼叫核心服務，就跟呼叫一般函式一樣，沒有經過任何陷入。',
  focus: ['task'],
  deep: 'objdump：<code>hello_loop</code> 在 <code>0x100</code> 是 <code>bl 106c &lt;z_impl_k_sem_take&gt;</code>，整個函式沒有 <code>svc</code>。',
});
set({ 'sem.count': '0' });
st('take.dec', '<code>count</code> 是 1，大於 0，所以 <code>z_impl_k_sem_take</code> 直接把它減成 0、回傳 0。整條路上，從巨集到這一步，<b>沒有任何一站在配置記憶體</b>。', {
  lane: 3, short: 'count--', simple: '號誌還有一次可以拿，所以直接拿走；從頭到尾沒有任何地方要求新的記憶體。',
  active: ['t-take'], focus: ['sem.count'], hw: ['sem.count'],
  ask: '如果 K_SEM_DEFINE 寫成 (thread_a_sem, 0, 1)，這一步會怎樣？',
  answer: '<code>count</code> 是 0，<code>if (likely(sem-&gt;count &gt; 0U))</code> 不成立；timeout 是 <code>K_FOREVER</code>，thread_a 會被放進 <code>wait_q</code> 等待（就是 <code>head</code>/<code>tail</code> 那兩格），直到 thread_b 呼叫 <code>k_sem_give</code>。',
  deep: 'GDB：<code>break z_impl_k_sem_take if sem == &amp;thread_a_sem</code>，進入時 <code>count = 0x1</code>、current=<code>0x20000100</code>（thread_a）；<code>finish</code> 回傳 <code>0</code>，<code>count = 0x0</code>。',
});

T.emit(path.join(__dirname, 'overview.html'));
