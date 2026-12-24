// 第 1 回：空間夠，卻要不到
const { P, F, r, strip } = require('./common.js');

const H = ['h', 6, 1, '管理資料'];
const g = (id, label, chunks, note) => ({ name: label, note, regions: strip(id, chunks) });

P.chapter({ series: __dirname + '/series.json', n: 1 })
  // ── 1 ────────────────────────────────────────────────
  .section('借一塊記憶體，用完還回去', {
    goal: '知道「動態配置」在做什麼，以及一個 heap 能借出多少。',
    problem: '寫程式時不一定知道需要多少記憶體，例如收到的封包有長有短。如果每種情況都先宣告一個最大的陣列，RAM 很快就不夠。我們希望有一塊公用的記憶體，誰需要就借，用完就還。' })
  .p('這種「公用的一塊記憶體，加上借和還的規則」叫做 <b>heap</b>（堆積）。借叫做 allocate（配置），還叫做 free（釋放）。本回的範例把一個 256 B 的陣列 <code>heap_mem</code> 交給 Zephyr 的 <code>sys_heap</code> 管理，先借四塊 40 B，再還掉其中兩塊：')
  .code({
    file: F.app, fn: 'void lab_fragment(void)', from: 'sys_heap_init(', to: 'printk("fragment:',
    skip: [['lab_step(0);', 'lab_step(0);'], ['lab_step(1);', 'lab_step(1);'], ['lab_step(2);', 'lab_step(2);'], ['lab_step(3);', 'lab_step(3);'], ['lab_step(4);', 'lab_step(4);']],
    focus: {
      i: { has: 'sys_heap_init(&lab_sys_heap, heap_mem, sizeof(heap_mem));', state: 'm:剛初始化' },
      a: { has: 'pd = sys_heap_alloc(&lab_sys_heap, 40);', state: 'm:借了四塊' },
      f: { has: 'sys_heap_free(&lab_sys_heap, pc);', state: 'm:還掉AC' },
      e: { has: 'pe = sys_heap_alloc(&lab_sys_heap, 60);', state: 'm:還掉AC' },
    },
  })
  .p('<code>sys_heap_alloc</code> 回傳一個指標，指向借給你的那段位元組；借不到就回傳 <code>NULL</code>（值是 0）。<code>sys_heap_free</code> 只收這個指標，不必告訴它大小。')
  .fig({
    type: 'memory', id: 'm', title: 'heap_mem 的 256 B（單位：8 B；c 後面是起點編號）',
    states: [
      g('s0', '剛初始化', [H, ['big', 25, 0, '空']], '還沒借出任何東西。空的 25 單位中，使用者最多拿到 196 B。'),
      g('s1', '借了四塊', [H, ['a', 6, 1, 'A'], ['b', 6, 1, 'B'], ['c', 6, 1, 'C'], ['d', 6, 1, 'D'], ['t', 1, 0, '空']], '借出四塊。每塊佔 6 單位（48 B），其中 44 B 可以用。'),
      g('s2', '還掉AC', [H, ['a', 6, 0, '空'], ['b', 6, 1, 'B'], ['c', 6, 0, '空'], ['d', 6, 1, 'D'], ['t', 1, 0, '空']], '還掉 A 和 C。空的有三段：44 B、44 B、4 B。'),
    ],
    caption: '寬度是示意。最左邊 48 B 是 sys_heap 自己的管理資料，第 3 回打開它。',
  })
  .conclude('heap 讓程式在執行中借還記憶體；256 B 的陣列扣掉管理資料後，可以借出 196 B。',
    { proof: 'GDB：<code>sys_heap_init</code> 之後 <code>free_bytes=196</code>（<code>verify/ch09-frag.gdb</code>，step 0）' })

  // ── 2 ────────────────────────────────────────────────
  .section('看到空間夠，卻借不到', {
    goal: '親眼看到一次「總量夠、但要不到」。',
    problem: '現在 A 和 C 已經還回去。heap 裡空著的可用空間是 44 + 44 + 4 = 92 B。接著要借 60 B，92 比 60 大，應該沒問題吧？' })
  .p('範例印出的結果是：')
  .fig({
    type: 'table', id: 'out', title: 'apps/heap 的序列埠輸出（fragment: 那一行）',
    cols: ['名稱', '位址', '相對 heap_mem 開頭'],
    rows: [
      { id: 'o-a', cells: ['<code>a</code>', '<code>0x20000284</code>', '52'] },
      { id: 'o-b', cells: ['<code>b</code>', '<code>0x200002b4</code>', '100'] },
      { id: 'o-c', cells: ['<code>c</code>', '<code>0x200002e4</code>', '148'] },
      { id: 'o-d', cells: ['<code>d</code>', '<code>0x20000314</code>', '196'] },
      { id: 'o-e', cells: ['<code>alloc60</code>', '<code>0</code>（NULL）', '借不到'], cls: 'bad' },
    ],
    caption: '相鄰兩塊相差 48 B：40 B 加上 sys_heap 記帳用的位元組，再湊成 8 的倍數。',
  })
  .p('借出的記憶體必須是<b>一段連續的位址</b>。程式拿到指標 <code>p</code> 之後，會直接用 <code>p[0]</code> 到 <code>p[59]</code>，配置器沒有機會把它拆成兩段。三個空洞最大的只有 44 B，放不下 60 B。')
  .p('這個現象叫做<b>記憶體碎片</b>（fragmentation）：空間沒有少，只是被切成一小段一小段，夾在使用中的區塊之間。')
  .conclude('借出的記憶體必須連續；空著的 92 B 分成 44、44、4 三段，所以借 60 B 失敗。',
    { proof: '序列埠 <code>alloc60=0</code>；GDB 在失敗前 <code>free_bytes=92</code>（step 4）' })

  // ── 3 ────────────────────────────────────────────────
  .section('確認不能靠搬動資料解決', {
    goal: '知道為什麼配置器不能把使用中的區塊往前擠。',
    problem: '最直覺的解法是把 B 和 D 往左搬，讓空間集中在右邊，就像整理書架。配置器為什麼不這樣做？' })
  .p('因為借出去的是<b>位址</b>。<code>pb</code> 這個變數裡存的是 <code>0x200002b4</code>；程式可能把它抄到別的變數、結構欄位，或交給硬體。配置器不知道這些副本在哪裡，資料一搬，舊指標全部指向錯的地方。')
  .fig({
    type: 'flow', id: 'move', title: '如果把 B 往左搬',
    nodes: [
      { id: 'n-pb', label: '程式手上的 pb', sub: '0x200002b4', kind: 'code', col: 0, row: 0 },
      { id: 'n-old', label: '原本的位置', sub: '資料已經搬走', kind: 'bad', col: 1, row: 0 },
      { id: 'n-new', label: '新的位置', sub: '資料在這裡', kind: 'mem', col: 1, row: 1 },
    ],
    edges: [
      { from: 'n-pb', to: 'n-old', kind: 'data', label: '還指著舊位址' },
      { from: 'n-old', to: 'n-new', kind: 'redirect', label: '搬走' },
    ],
    caption: '沒有人會去改 pb。下一次透過 pb 讀寫，碰到的是別的東西。',
  })
  .p('有些系統靠一個叫 <b>MMU</b>（記憶體管理單元）的硬體，讓程式看到的位址和實體位址分開，可以換背後的位置。本章用的 Cortex-M3 沒有 MMU，程式看到的就是實體位址。所以我們只能從兩個方向下手：')
  .fig({
    type: 'table', id: 'plan', title: '對付碎片的兩條路',
    cols: ['做法', '代價', '哪一回'],
    rows: [
      { id: 'p-slab', cells: ['只借固定大小的區塊，任何一個洞都剛好放得下下一個要求', '大小不能選，小資料會浪費', '第 2 回（<code>k_mem_slab</code>）'] },
      { id: 'p-heap', cells: ['大小自由，但歸還時立刻和相鄰的空區塊合併', '要記帳，仍然可能有碎片', '第 3～6 回（<code>sys_heap</code>、<code>k_heap</code>）'] },
    ],
  })
  .aside('Zephyr 的舊版本有一種叫 <code>k_mem_pool</code> 的夥伴系統（buddy system），現在的 <code>k_heap</code> 不是它：本章第 4、5 回會看到，<code>sys_heap</code> 用的是依大小分組的串列，區塊可以切成任意個 8 B。', { kind: 'deep', title: '進階（可跳過）：和「夥伴系統」的關係' })
  .conclude('配置器不能搬動已借出的區塊，因為它改不到程式手上的指標；只能限制大小，或在歸還時合併。',
    { proof: 'GDB：歸還中間的 B 之後，三塊相鄰空間併成一塊（<code>free_bytes=144</code>），同樣借 60 B 回傳 <code>a</code> 原本的位址（step 6、7）' })

  .verify('<p>跑一次 <code>apps/heap</code>，<code>fragment:</code> 和 <code>merge:</code> 兩行就是本回的完成狀態：</p><ol><li><code>alloc60=0</code>：空著 92 B，借 60 B 失敗。</li><li><code>merge: alloc60=0x20000284</code>：再還掉中間的 B，同一個要求成功，而且拿到 A 原本的位置。</li></ol>')
  .next('先看第一條路：如果每一塊都一樣大，借和還可以簡單到什麼程度？下一回看 <code>k_mem_slab</code>。')
  .emit();
