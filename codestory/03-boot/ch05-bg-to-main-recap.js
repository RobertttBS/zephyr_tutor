// 第 5 回：從 bg_thread_main 進入 main() 與開機全景大完結
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const INIT = 'zephyr/kernel/init.c';
const MAL = 'zephyr/lib/libc/common/source/stdlib/malloc.c';
const BB = 'zephyr/lib/os/boot_banner.c';
const MAIN = 'zephyr/samples/hello_world/src/main.c';
const SCH = 'zephyr/kernel/sched.c';

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，<code>prepare_multithreading</code> 建立了 main 和 idle 兩個執行緒，' +
          '<code>arch_switch_to_main_thread</code> 把 PSP 設成 main 的堆疊、BASEPRI 歸 0 打開中斷，再跳進 <code>z_thread_entry(bg_thread_main)</code>。' +
          '從這裡開始，CPU 跑的是一個真正的執行緒。')

  // ── 1 ────────────────────────────────────────────────
  .section('跑完 POST_KERNEL 初始化', {
    goal: '在 main 執行緒裡跑完 POST_KERNEL 等級。',
    problem: '有些初始化要等核心完整（可排程、可用核心服務）才能做。' })
  .p('<code>bg_thread_main</code> 的註解說：它跑完剩下的初始化，然後呼叫應用程式的 <code>main()</code>。先看前半段：')
  .code({
    file: INIT, fn: 'static void bg_thread_main(void *unused1, void *unused2, void *unused3)',
    from: 'z_sys_post_kernel = true;',
    to: 'board_late_init_hook();',
    focus: {
      flag: { has: 'z_sys_post_kernel = true;', refs: ['b-flag'] },
      post: { has: 'STRUCT_SECTION_FOREACH(k_kernel_init_post_entry, entry) {', refs: ['b-hook'] },
      lvl:  { has: 'z_sys_init_run_level(INIT_LEVEL_POST_KERNEL);', refs: ['b-post'] },
    },
  })
  .p('一行一行看：')
  .p(`第一，${r('b-flag', '<code>z_sys_post_kernel = true</code>')}。這個旗標告訴其他程式：核心已經進入 POST_KERNEL 階段，可以使用核心服務了。`)
  .p(`第二，${r('b-hook', '<code>k_kernel_init_post_entry</code>')} 是核心子系統的後置初始化。註解說：它們在 POST_KERNEL 裝置初始化之前跑，讓那些驅動可以使用它們，例如送工作給系統 work queue。` +
     '<code>B1</code> 沒有連進任何登記在此區段的子系統：這個區段的起點和終點是同一個位址，迴圈一次都不跑（前後未列在 <code>.config</code> 的條件編譯在 <code>B1</code> 也都沒開）。',
     { cite: [INIT, '* drivers initialized there may use them (e.g. submit to the system'] })
  .p(`第三，${r('b-post', '<code>z_sys_init_run_level(INIT_LEVEL_POST_KERNEL)</code>')}，就是第 3 回那個 for 迴圈。<code>B1</code> 在這一級只有一個項目：<code>malloc_prepare</code>。`)
  .fig({
    type: 'table', id: 'post', title: 'bg_thread_main 前半段，在 B1 實際做了什麼',
    cols: ['步驟', 'B1 的結果', '證據'],
    rows: [
      { id: 'b-flag', cells: ['<code>z_sys_post_kernel = true</code>', 'false → true', 'GDB：在 <code>bg_thread_main</code> 開頭是 false，在 <code>main</code> 是 true'] },
      { id: 'b-hook', cells: ['<code>k_kernel_init_post_entry</code>', '空', 'nm：<code>_k_kernel_init_post_entry_list_start</code> 和 <code>_k_kernel_init_post_entry_list_end</code> 位址相同'], cls: 'dim' },
      { id: 'b-post', cells: ['POST_KERNEL', '1 項：<code>malloc_prepare</code>（P_35）', 'map：<code>.z_init_POST_KERNEL_P_35_SUB_0_</code>'], cls: 'hot' },
      { id: 'b-late', cells: ['<code>soc_late_init_hook</code>、<code>board_late_init_hook</code>', '空巨集', '<code>B1</code> 沒開對應的 Kconfig'], cls: 'dim' },
    ],
    caption: '進到 bg_thread_main 代表排程與核心服務已經就緒；B1 在 POST_KERNEL 等級只執行一項 malloc_prepare。',
  })
  .p('為什麼 POST_KERNEL 要等到 main 執行緒裡才跑？Zephyr 的驅動文件說得很清楚：PRE_KERNEL_1 和 PRE_KERNEL_2 的裝置不能使用任何核心服務，' +
     '而且它們<b>在中斷堆疊上執行</b>；POST_KERNEL 給需要核心服務的裝置用，在核心 main 執行緒的 context 裡執行。' +
     '「在中斷堆疊上執行」正是第 1、2 回 GDB 看到的：PSP 指在 <code>z_interrupt_stacks</code> 裡。',
     { cite: [['zephyr/doc/kernel/drivers/index.rst', 'interrupt stack.', 453], ['zephyr/doc/kernel/drivers/index.rst', 'Init functions at this level run in context of the kernel main task.']] })
  .conclude('bg_thread_main 先設定 z_sys_post_kernel、跑 post-init hooks（B1 為空），再跑 POST_KERNEL 等級；B1 在這一級只有 malloc_prepare。',
    { proof: '<code>z_sys_post_kernel</code> 在 <code>bg_thread_main</code> 開頭是 false，在 <code>main</code> 是 true；<code>zephyr.map</code> 的 POST_KERNEL 只有 <code>.z_init_POST_KERNEL_P_35_SUB_0_</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('準備 malloc 要用的 heap', {
    goal: '讓 malloc 有一塊可用的記憶體。',
    problem: 'B1 沒有預先配置固定大小的 heap，要決定這塊記憶體從哪裡來。' })
  .p('<code>B1</code> 的 <code>CONFIG_COMMON_LIBC_MALLOC_ARENA_SIZE=-1</code>，意思是不預先配置固定大小的陣列，而是把 RAM 裡沒用到的部分當成 heap。' +
     '在這個設定下，heap 的起點是 linker 符號 <code>_end</code>（已用 RAM 的結尾）往上對齊：',
     { cite: [[MAL, '#   define USED_RAM_END_ADDR   POINTER_TO_UINT(&_end)'], [MAL, 'ROUND_UP(USED_RAM_END_ADDR, HEAP_ALIGN)']] })
  .code({
    file: MAL, fn: 'static int malloc_prepare(void)', title: 'malloc_prepare（節錄）',
    from: '#ifdef ALLOCATE_HEAP_AT_STARTUP',
    skip: [['heap_size = k_mem_free_get();', '}', null, 202],
           ['/* Align size to power of two */', '}', null, 220],
           ['#if Z_MALLOC_PARTITION_EXISTS && !defined(HEAP_STATIC)', '#endif', null, 235]],
    focus: {
      base: { has: 'heap_base = UINT_TO_POINTER(HEAP_BASE);', refs: ['h-heap'] },
      size: { has: 'heap_size = HEAP_SIZE;', refs: ['h-heap'] },
      init: { has: 'sys_heap_init(&z_malloc_heap, heap_base, heap_size);', refs: ['h-heap'] },
      end:  { has: 'z_malloc_heap_end = POINTER_TO_UINT(heap_base) + heap_size;', refs: ['h-end'] },
    },
  })
  .p(`<code>B1</code> 沒有 MMU 也沒有 MPU，前兩個條件都不成立，所以走 <code>#else</code>：取 <code>HEAP_BASE</code> 和 <code>HEAP_SIZE</code>。然後 ${r('h-heap', '<code>sys_heap_init</code>')} 把這段記憶體初始化成一個 <code>sys_heap</code>。` +
     `最後記下 ${r('h-end', 'heap 的結尾')}。大小如果小於最小值，會印警告並跳過，<code>B1</code> 不會走到那裡。<code>sys_heap</code> 本身怎麼切記憶體，是 Ch9 的主題。`,
     { cite: [MAL, '# if defined(CONFIG_MMU) && CONFIG_COMMON_LIBC_MALLOC_ARENA_SIZE < 0'] })
  .fig({
    type: 'memory', id: 'heap', title: 'B1 的整塊 SRAM（64 KB，寬度示意）',
    regions: [
      { id: 'h-data', label: '.data + .bss', sub: '從 RAM 開頭起', w: 3, cls: 'meta' },
      { id: 'h-stk', label: '三塊堆疊', sub: '共 3328 B', w: 4, cls: 'info' },
      { id: 'h-heap', label: 'malloc heap', sub: '_end 起 · 約 60 KB', w: 14, cls: 'hot' },
    ],
    ptrs: [ { id: 'h-end', label: 'z_malloc_heap_end', at: 'h-heap:end' } ],
    caption: 'heap 從 z_main_stack 的頂端之後開始，一直到 SRAM 結尾。sram0 的大小在 lm3s6965.dtsi 是 64 KB。',
  })
  .aside('在 <code>bg_thread_main</code> 讀 <code>p/x z_malloc_heap_end</code> → <code>0x0</code>；在 <code>main</code> 再讀 → <code>0x20010000</code>，' +
     '<code>p/x z_malloc_heap.heap</code> → <code>0x20001058</code>。<code>0x20001058</code> 正好是第 1 回向量表第 0 格的值，也就是 <code>z_main_stack</code> 的頂端。',
     { kind: 'note', title: 'GDB 實測' })
  .conclude('malloc_prepare 把 _end 到 SRAM 結尾之間約 60 KB 初始化成 sys_heap，給 malloc 使用。',
    { proof: '在 <code>main</code> 讀 <code>p/x z_malloc_heap_end</code> → <code>0x20010000</code>、<code>p/x z_malloc_heap.heap</code> → <code>0x20001058</code>（在 <code>bg_thread_main</code> 時 heap_end 是 <code>0x0</code>）；SRAM 從 <code>0x20000000</code> 開始，三塊堆疊從 <code>0x20000358</code> 開始' })

  // ── 3 ────────────────────────────────────────────────
  .section('跑 APPLICATION 等級', {
    goal: '跑完最後一個初始化等級，並確認 hello_world 前印出的 banner 從哪來。',
    problem: '使用者的 main() 之前，還有最後一級要跑。' })
  .p('跑完 POST_KERNEL，<code>bg_thread_main</code> 接著跑 APPLICATION 等級，然後啟動靜態執行緒：')
  .code({
    file: INIT, fn: 'static void bg_thread_main(void *unused1, void *unused2, void *unused3)',
    from: '/* Final init level before app starts */',
    to: 'z_init_static_threads();',
    focus: {
      app: { has: 'z_sys_init_run_level(INIT_LEVEL_APPLICATION);', refs: ['a-bb'] },
      st:  { has: 'z_init_static_threads();', refs: ['a-st'] },
    },
  })
  .p(`APPLICATION 等級在 <code>B1</code> 只有一個項目，${r('a-bb', '<code>boot_banner</code>')}：`)
  .code({
    file: BB, fn: 'static int boot_banner(void)',
    skip: [['#if defined(CONFIG_BOOT_DELAY) && (CONFIG_BOOT_DELAY > 0)', '#endif /* defined(CONFIG_BOOT_DELAY) && (CONFIG_BOOT_DELAY > 0) */'],
           ['#if defined(CONFIG_BOOT_CLEAR_SCREEN)', '#endif /* CONFIG_BOOT_CLEAR_SCREEN */']],
    focus: { pr: { has: 'printk("*** " CONFIG_BOOT_BANNER_STRING " " BANNER_VERSION BANNER_POSTFIX " ***\\n");', refs: ['a-bb'] } },
  })
  .p('它只是一行 <code>printk</code>。<code>CONFIG_BOOT_BANNER_STRING</code> 是 <code>"Booting Zephyr OS build"</code>，後面接版本字串。<code>CONFIG_BOOT_DELAY=0</code>，所以不會延遲。' +
     '檔案最後一行是 <code>SYS_INIT(boot_banner, APPLICATION, 0)</code>：<b>開機 banner 是一個普通的 SYS_INIT 項目</b>，跟第 3 回的機制完全一樣。',
     { cite: [BB, 'SYS_INIT(boot_banner, APPLICATION, 0);'] })
  .p(`接著 ${r('a-st', '<code>z_init_static_threads</code>')} 走訪 <code>_static_thread_data</code> 區段，啟動用 <code>K_THREAD_DEFINE</code> 宣告的靜態執行緒。` +
     'hello_world 沒有宣告任何靜態執行緒，<code>__static_thread_data_list_start</code> 和 <code>__static_thread_data_list_end</code> 是同一個位址，所以什麼都不做。',
     { cite: [INIT, 'STRUCT_SECTION_FOREACH(_static_thread_data, thread_data) {', 69] })
  .fig({
    type: 'table', id: 'app', title: 'B1 在 main() 之前的最後兩步',
    cols: ['步驟', 'B1 的項目', '可觀察的結果'],
    rows: [
      { id: 'a-bb', cells: ['APPLICATION', '<code>boot_banner</code>（<code>.z_init_APPLICATION_P_0_SUB_0_</code>）', '序列埠印出 <code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code>'], cls: 'hot' },
      { id: 'a-st', cells: ['靜態執行緒', '無', '區段為空'], cls: 'dim' },
    ],
    caption: 'APPLICATION 是進入使用者 main() 之前的最後一級初始化；開機訊息 banner 就是這裡用普通 SYS_INIT 印出來的。',
  })
  .conclude('APPLICATION 等級在 B1 只有 boot_banner，它是一個普通的 SYS_INIT 項目，用 printk 印出開機 banner；B1 沒有靜態執行緒要啟動。',
    { proof: '序列埠印出 <code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code>；靜態執行緒區段為空（<code>0x2298–0x2298</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('執行使用者的主程式並交給 idle', {
    goal: '執行使用者的 main()，並看它返回之後 CPU 去哪。',
    problem: 'main() 只是函式，它返回後 main 執行緒也跟著結束，總要有人接手。' })
  .p('終於到了使用者的程式。hello_world 的 <code>main</code> 只有一行：')
  .code({
    file: MAIN, fn: 'int main(void)',
    focus: { pr: { has: 'printf("Hello World! %s\\n", CONFIG_BOARD_TARGET);' }, ret: { has: 'return 0;', refs: ['x-ret'] } },
  })
  .p('印完就 <code>return 0</code>。很多人以為 RTOS 的 main 不能返回，但在 Zephyr 裡可以。看 <code>bg_thread_main</code> 怎麼接：')
  .code({
    file: INIT, fn: 'static void bg_thread_main(void *unused1, void *unused2, void *unused3)',
    from: '#ifdef CONFIG_BOOTARGS',
    to: '#endif', toNear: 342,
    skip: [['extern int main(int argc', '(void)main(argc, argv);']],
    focus: {
      call: { has: '(void)main();', refs: ['x-ret'] },
      ess:  { has: 'z_thread_essential_clear(&z_main_thread);', refs: ['x-ess'] },
    },
  })
  .p(`<code>main()</code> 的回傳值被 <code>(void)</code> 丟掉（<code>B1</code> 沒有開 <code>CONFIG_BOOTARGS</code>，走的是無參數的 <code>#else</code> 分支）。接著 ${r('x-ess', '<code>z_thread_essential_clear</code>')} 拿掉 main 執行緒的 <code>K_ESSENTIAL</code>，註解說：main() 已經沒有工作了。` +
     '然後 <code>bg_thread_main</code> 返回，回到第 4 回的 <code>z_thread_entry</code>，它呼叫 <code>k_thread_abort</code> 結束自己。')
  .p('main 執行緒被 abort 之後，ready queue 是空的。排程器的 <code>next_up</code> 選不到人，就回傳 idle。從此 CPU 在 idle 的迴圈裡等中斷。',
     { cite: [SCH, 'return (thread != NULL) ? thread : _current_cpu->idle_thread;'] })
  .fig({
    type: 'table', id: 'end', title: '停在 idle() 第一行時，GDB 讀到的狀態',
    cols: ['項目', '值', '意思'],
    rows: [
      { id: 'x-ret', cells: ['<code>z_main_thread.base.thread_state</code>', '0x08', '<code>_THREAD_DEAD</code>：main 執行緒已結束'], cls: 'bad' },
      { id: 'x-ess', cells: ['<code>z_main_thread.base.user_options</code>', '0x0', '<code>K_ESSENTIAL</code>（BIT(0)）已清掉；在 <code>main</code> 裡讀是 0x1'] },
      { id: 'x-cur', cells: ['<code>_kernel.cpus[0].current</code>', '<code>&amp;z_idle_threads[0]</code>', 'CPU 上是 idle'], cls: 'ok' },
      { id: 'x-psp', cells: ['PSP', '0x20000c40', '在 <code>z_idle_stacks</code> 裡：idle 從它預先做好的 frame 開始跑'], cls: 'ok' },
    ],
    caption: 'idle 是經由 PendSV 第一次被切進來的（下方 GDB 實測），PSP 落在 z_idle_stacks 裡。main 則從沒用到 arch_new_thread 為它做的 frame。',
  })
  .aside('序列埠的完整輸出（<code>west build -d build -t run</code>）：' +
     '<br><code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code>' +
     '<br><code>Hello World! qemu_cortex_m3/ti_lm3s6965</code>', { kind: 'note', title: 'QEMU 實測' })
  .aside('在 <code>main</code> 設斷點，停下後再設 <code>b z_arm_pendsv</code> 繼續執行：第一次停在 <code>z_arm_pendsv</code> 時，' +
     '<code>_kernel.cpus[0].current</code> 還是 <code>0x200000d0</code>（main），而 <code>z_main_thread.base.thread_state</code> 已經是 <code>0x8</code>（DEAD）。' +
     '也就是說，<b>PendSV 第一次觸發，就是 main 結束後切到 idle 的那一次</b>。PendSV 內部怎麼恢復暫存器，是 Ch4 的主題。', { kind: 'note', title: 'GDB 實測' })
  .conclude('main() 返回後，bg_thread_main 拿掉 main 執行緒的 K_ESSENTIAL 並返回，z_thread_entry 把它 abort；ready queue 變空，next_up 選中 idle，CPU 交給 idle 執行緒。',
    { proof: '第一次停在 <code>z_arm_pendsv</code> 時，<code>z_main_thread.base.thread_state</code> 已經是 <code>0x8</code>（DEAD），current 還是 main，接著切到 idle' })

  // ── 5 ────────────────────────────────────────────────
  .section('把整條開機路徑串起來', {
    goal: '把五回的目標串成一張圖，確認每一步為什麼存在。',
    problem: '前面逐點看過，現在要看全貌。' })
  .p('我們把五回走過的路排在一起。方框大多是你在原始碼裡找得到的函式。例外有三個：向量表是一張位址表，PRE_KERNEL_1/2 是兩個初始化等級，idle 是執行緒。方框裡的值都是 GDB 在 <code>B1</code> 上讀到的。')
  .fig({
    type: 'flow', id: 'all', title: 'B1 開機全景（時間由上往下）',
    nodes: [
      { id: 'n-vt', label: '向量表', sub: 'MSP 初值', kind: 'hw', col: 0, row: 0 },
      { id: 'n-rs', label: 'z_arm_reset', sub: 'BASEPRI=0x20 · 切 PSP', kind: 'code', col: 1, row: 0, ch: 1 },
      { id: 'n-pc', label: 'z_prep_c', sub: 'VTOR · .bss · .data · NVIC', kind: 'code', col: 2, row: 0, ch: 2 },
      { id: 'n-ak', label: 'z_cstart', sub: 'EARLY · arch_kernel_init', kind: 'code', col: 2, row: 1, ch: 2 },
      { id: 'n-pk', label: 'PRE_KERNEL_1/2', sub: '6 個 init_entry', kind: 'mem', col: 1, row: 1, ch: 3 },
      { id: 'n-mt', label: 'prepare_multithreading', sub: 'main 進 queue · idle 不進', kind: 'stack', col: 0, row: 1, ch: 4 },
      { id: 'n-sw', label: 'switch_to_main_thread', sub: 'PSP 換堆疊 · BASEPRI=0', kind: 'stack', col: 0, row: 2, ch: 4 },
      { id: 'n-bg', label: 'bg_thread_main', sub: 'POST_KERNEL · APPLICATION', kind: 'code', col: 1, row: 2, ch: 5 },
      { id: 'n-mn', label: 'main()', sub: 'Hello World!', kind: 'ok', col: 2, row: 2, ch: 5 },
      { id: 'n-id', label: 'idle', sub: 'main 返回之後', kind: 'note', col: 2, row: 3 },
    ],
    edges: [
      { from: 'n-vt', to: 'n-rs', kind: 'call', label: '硬體' },
      { from: 'n-rs', to: 'n-pc', kind: 'call', label: 'bl' },
      { from: 'n-pc', to: 'n-ak', kind: 'call' },
      { from: 'n-ak', to: 'n-pk', kind: 'call' },
      { from: 'n-pk', to: 'n-mt', kind: 'call' },
      { from: 'n-mt', to: 'n-sw', kind: 'call' },
      { from: 'n-sw', to: 'n-bg', kind: 'call', label: 'bx' },
      { from: 'n-bg', to: 'n-mn', kind: 'call' },
      { from: 'n-mn', to: 'n-id', kind: 'back', label: 'return' },
    ],
    caption: '點方框可以跳到講它的那一回。上兩列和 switch_to_main_thread 在「沒有執行緒」的世界裡跑；bg_thread_main 和 main() 在 main 執行緒裡跑；最後的 idle 是另一個執行緒。',
  })
  .p(`整條路可以分成兩個世界。${r('n-rs', '上面兩列')}加上 ${r('n-sw', '<code>switch_to_main_thread</code>')}，還沒有任何真正的執行緒在跑：一般中斷進不來，C 程式借用中斷堆疊在 PSP 上跑，<code>_current</code> 先是 NULL、後來是 dummy。` +
     `它最後用 <code>bx</code> 跳進 <code>z_thread_entry</code>，之後的 ${r('n-bg', '<code>bg_thread_main</code>')} 和 ${r('n-mn', '<code>main()</code>')} 都在 main 執行緒裡：中斷打開，堆疊各歸其位。` +
     `最後的 ${r('n-id', 'idle')} 是另一個執行緒，main 執行緒結束後才接手。`)
  .fig({
    type: 'table', id: 'stk', title: '兩塊堆疊在開機過程中換了幾次主人',
    cols: ['時間點', 'z_main_stack', 'z_interrupt_stacks', '回'],
    rows: [
      { id: 's1', cells: ['復位', 'MSP：開機最初的堆疊', '未使用', '1'] },
      { id: 's2', cells: ['切 PSP 之後', 'MSP 還指著，但沒人用', 'PSP：C 程式借用', '1'], cls: 'info' },
      { id: 's3', cells: ['arch_kernel_init 之後', '空出來', 'PSP 在用 + MSP 登記在頂端', '2'], cls: 'info' },
      { id: 's4', cells: ['z_thread_entry 之後', 'PSP：main 執行緒的堆疊', 'MSP：只給中斷用', '4'], cls: 'ok' },
      { id: 's5', cells: ['main 返回之後', '執行緒已結束；它上方的 RAM 是 malloc heap', 'MSP：只給中斷用', '5'], cls: 'dim' },
    ],
    caption: '兩塊記憶體在開機過程中交換了角色：z_main_stack 從 MSP 變成 PSP，z_interrupt_stacks 從 PSP 變成 MSP。',
  })
  .p('最後回頭看本章要回答的問題：「從 Reset Vector 到 <code>main()</code> 依序執行了哪些步驟？」在 <code>B1</code> 上，答案是上面那張圖到 <code>main()</code> 為止的 9 個方框。' +
     '你加一個驅動或一個 <code>SYS_INIT</code>，<b>改變的是第 3 回那個陣列多了一格</b>；呼叫它的 <code>z_sys_init_run_level</code> 和前後的核心路徑都不用改。')
  .conclude('B1 的開機路徑是：向量表 → z_arm_reset → z_prep_c → z_cstart（EARLY、arch_kernel_init、PRE_KERNEL_1/2）→ 建立 main 與 idle → 直接切進 main 執行緒 → POST_KERNEL、APPLICATION → main()，main 返回後由 idle 接手。',
    { proof: '<code>west build -d build -t run</code> 依序印出 banner 與 <code>Hello World! qemu_cortex_m3/ti_lm3s6965</code>；各方框的數值都是前四回與本回 GDB 讀到的' })
  .verify('<p>在 <code>~/zephyrproject</code> 執行 <code>west build -d build -t run</code>，序列埠依序印出：</p><p><code>*** Booting Zephyr OS build v4.5.0-5778-gf6d6c71e94a3 ***</code><br><code>Hello World! qemu_cortex_m3/ti_lm3s6965</code></p><p>對照本回的完成狀態：</p><ol><li>banner 出現，表示 APPLICATION 等級跑完。</li><li>Hello World 出現，表示 <code>main()</code> 執行了。</li><li>用 GDB 在 <code>z_arm_pendsv</code> 第一次停下時，<code>z_main_thread.base.thread_state</code> 是 <code>0x8</code>（DEAD），之後 CPU 交給 idle。</li></ol><p><b>開機流程從復位走到了 <code>main()</code>，並由 idle 接手。</b></p>')
  .emit();
