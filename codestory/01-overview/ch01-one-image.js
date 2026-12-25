// 第 1 回：把應用程式和核心連成同一個映像
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const MAIN = 'zephyr/samples/synchronization/src/main.c';
const SYS = 'build-sync/zephyr/include/generated/zephyr/syscalls/kernel.h';

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('讓應用程式和核心編進同一個執行檔', {
    goal: '應用程式的 main.c 和核心的程式碼，被連結成同一個 zephyr.elf。',
    problem: '在 Linux 上，應用程式是一個獨立的執行檔，由核心在執行期從檔案系統載入，兩者各自編譯、各自連結。' +
      '一顆只有 256 KB flash、沒有檔案系統的 MCU 上，預設沒有人在執行期幫你「載入」程式。' +
      '那應用程式要放在哪裡？最直接的做法是：<b>建置時（編譯加連結）就把應用程式和核心連在一起</b>，燒進 flash 的就是這唯一的一個映像。你可以先猜：建置系統裡應該有一個代表「應用程式」的目標，最後跟核心一起被連結。' })
  .p('先看 sample 自己的 <code>CMakeLists.txt</code>（CMake 的建置腳本，列出要編譯哪些檔案）。它只有一行跟原始碼有關：')
  .code({
    file: 'zephyr/samples/synchronization/CMakeLists.txt', fn: 'find_package(Zephyr', end: 'target_sources(app PRIVATE src/main.c)',
    title: 'samples/synchronization/CMakeLists.txt',
    focus: {
      pkg: { has: 'find_package(Zephyr', refs: ['f-zephyr'] },
      app: { has: 'target_sources(app PRIVATE src/main.c)', refs: ['f-app'] },
    },
  })
  .p(`${r('f-app', '<code>target_sources(app …)</code>')} 把 <code>main.c</code> 加進一個叫 <code>app</code> 的目標。<code>app</code> 不是 sample 自己定義的，而是 ${r('f-zephyr', '<code>find_package(Zephyr)</code>')} 載入的 Zephyr 建置腳本先建立好的：`)
  .code({
    file: 'zephyr/cmake/modules/kernel.cmake', fn: '# "app" is a CMake library containing all the application code and is', end: 'set_property(TARGET app PROPERTY ARCHIVE_OUTPUT_DIRECTORY app)',
    title: 'zephyr/cmake/modules/kernel.cmake',
    focus: {
      lib: { has: 'zephyr_library_named(app)', refs: ['f-app'] },
    },
  })
  .p('<code>zephyr_library_named(app)</code> 建立一個<b>靜態函式庫</b>（.a 檔，裡面是一堆 .o 檔）。核心本身也是一個靜態函式庫 <code>libkernel.a</code>，驅動、架構相關程式各有自己的 .a。' +
     '最後一步，連結器把這些 .a 全部連成一個 <code>zephyr.elf</code>。應用程式和核心在這裡第一次碰面，而且之後不會再分開。')
  .fig({
    type: 'flow', id: 'link',
    nodes: [
      { id: 'f-app', label: 'libapp.a', sub: 'app/main.c.obj', kind: 'code', col: 0, row: 0 },
      { id: 'f-kernel', label: 'libkernel.a', sub: 'sem.c.obj · sched.c.obj', kind: 'code', col: 1, row: 0 },
      { id: 'f-arch', label: '架構與驅動的 .a', sub: 'cortex_m · uart', kind: 'code', col: 2, row: 0 },
      { id: 'f-zephyr', label: 'zephyr.elf', sub: '一個映像 · 燒進 flash', kind: 'ok', col: 1, row: 1 },
    ],
    edges: [
      { from: 'f-app', to: 'f-zephyr', kind: 'data', route: 'vh' },
      { from: 'f-kernel', to: 'f-zephyr', kind: 'data' },
      { from: 'f-arch', to: 'f-zephyr', kind: 'data', route: 'vh' },
    ],
    caption: '應用程式只是眾多靜態函式庫中的一個。連結器不分誰是應用程式、誰是核心，全部連成同一個 zephyr.elf。',
  })
  .aside('連結器預設只從 .a 裡拿<b>有人用到</b>的 .o，沒用到的 .o 整個不拉進來。<code>B7</code> 的 <code>libkernel.a</code> 就是這樣連結的（<code>CONFIG_KERNEL_WHOLE_ARCHIVE</code> 沒開；開了才會全部拉進來）；其他 Zephyr 函式庫大多帶 <code>--whole-archive</code> 參數，不管有沒有人用，每個 .o 都拉進來。這一點第 5 回會用到：沒有人呼叫的核心功能，不會出現在映像裡。',
     { kind: 'note', title: 'libkernel.a 裡沒用到的 .o 不會進映像' })
  .conclude('main.c 被編成 app/libapp.a，和 libkernel.a 在內的所有 Zephyr 靜態函式庫一起連結成唯一的 zephyr.elf。',
    { proof: '<code>build-sync/zephyr/zephyr.map</code> 裡 <code>thread_a_sem</code> 的來源是 <code>app/libapp.a(main.c.obj)</code>，<code>.text.z_impl_k_sem_take</code> 在 <code>0x106c</code>、來源是 <code>zephyr/kernel/libkernel.a(sem.c.obj)</code>，兩者在同一個 .map 裡',
      cite: ['zephyr/CMakeLists.txt', 'set(NO_WHOLE_ARCHIVE_LIBS kernel)'] })

  // ── 2 ────────────────────────────────────────────────
  .section('讓呼叫核心服務只是一次函式呼叫', {
    goal: '應用程式呼叫 k_sem_take，CPU 執行的就是一條普通的函式呼叫指令。',
    problem: '既然應用程式和核心在同一個映像裡，<code>k_sem_take</code> 對 <code>main.c</code> 來說只是一個外部函式。' +
      '但 Zephyr 也支援「使用者模式」（Ch10）：那時應用程式不能直接碰核心，必須用 <code>svc</code> 指令觸發一個<b>例外</b>（CPU 暫停目前的程式，改去執行核心指定的處理程式；Ch3 第 1 回細講），才能請核心做事，這叫「陷入核心」。' +
      '同一份 <code>main.c</code> 要在兩種設定下都能編，所以 <code>k_sem_take</code> 這個名字背後一定有一個<b>依設定切換</b>的包裝。你可以先猜：沒開使用者模式時，它應該直接呼叫真正的實作。' })
  .p('<code>k_sem_take</code> 在 <code>kernel.h</code> 裡是用 <code>__syscall</code> 宣告的。建置時，Zephyr 的腳本為每個 <code>__syscall</code> 產生一個 inline 包裝函式，放在 build 目錄裡。下面就是 <code>B7</code> 產生的那一個：',
     { cite: ['zephyr/include/zephyr/kernel.h', '__syscall int k_sem_take(struct k_sem *sem, k_timeout_t timeout);'] })
  .code({
    file: SYS, fn: 'static inline int k_sem_take(struct k_sem * sem, k_timeout_t timeout)',
    focus: {
      impl: { has: 'return z_impl_k_sem_take(sem, timeout);', refs: ['c-bl'] },
    },
  })
  .p(`包裝函式分兩段。${r('c-svc', '<code>#ifdef CONFIG_USERSPACE</code> 那段')}在使用者模式下用 <code>arch_syscall_invoke3</code> 陷入核心；<code>B7</code> 沒有開 <code>CONFIG_USERSPACE</code>，所以這段不會被編譯，頁面上顯示成灰色。` +
     `剩下的只有 ${r('c-bl', '<code>return z_impl_k_sem_take(sem, timeout);</code>')}：直接呼叫核心裡真正的實作。<code>compiler_barrier()</code> 只是叫編譯器不要把前後的記憶體存取調換順序，不會產生任何指令。`)
  .p('因為包裝是 <code>static inline</code>，編譯器會把它展開在呼叫的地方。所以 <code>hello_loop</code> 裡的 <code>k_sem_take(my_sem, K_FOREVER)</code>，編譯出來就是一條 <code>bl</code>。<code>bl</code> 是 ARM 的「呼叫函式」指令：把返回位址存進 <code>lr</code>，然後跳到目標位址。')
  .fig({
    type: 'table', id: 'callc',
    cols: ['設定', '<code>k_sem_take</code> 編成什麼', '經過例外嗎'],
    rows: [
      { id: 'c-bl', cells: ['<code>B7</code>：沒有 <code>CONFIG_USERSPACE</code>', '<code>bl z_impl_k_sem_take</code>', '不經過'], cls: 'hot' },
      { id: 'c-svc', cells: ['開了 <code>CONFIG_USERSPACE</code>（Ch10）', '使用者執行緒：<code>svc</code> 陷入核心，由核心檢查參數再呼叫 <code>z_impl_k_sem_take</code>', '經過 SVC'], cls: 'dim' },
    ],
    caption: 'B7 走第一列。第二列是對照：要開 CONFIG_USERSPACE，而且由使用者執行緒來呼叫，才會走這條路（Ch10）。',
  })
  .aside('使用者模式下的 SVC 路徑（<code>z_syscall_trap</code>、<code>arch_syscall_invoke3</code>）要等 Ch10 的 <code>B3</code> 才編得到；<code>B7</code> 的 objdump 裡，<code>hello_loop</code> 從頭到尾沒有任何 <code>svc</code> 指令。', { kind: 'deep' })
  .conclude('B7 沒有使用者模式，k_sem_take 的包裝被展開成一條 bl z_impl_k_sem_take，和呼叫 printk 沒有差別。',
    { proof: '<code>arm-zephyr-eabi-objdump -d zephyr.elf</code>：<code>hello_loop</code> 在 <code>0x100</code> 是 <code>bl 106c &lt;z_impl_k_sem_take&gt;</code>，在 <code>0x11a</code> 是 <code>bl 214e &lt;printk&gt;</code>；整個函式沒有 <code>svc</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('讓每個執行緒用同一個位址找到同一個物件', {
    goal: 'thread_a 和 thread_b 用同一個數字 0x20000040 存取同一個 semaphore，中間沒有任何位址轉換。',
    problem: '在 Linux 上，每個行程有自己的虛擬位址空間，同一個位址在兩個行程裡可以是兩塊不同的記憶體，要靠 MMU（把虛擬位址轉成實體位址的硬體）轉換。' +
      '<code>B7</code> 的 CPU 是 Cortex-M3，lm3s6965 沒有 MMU，<code>B7</code> 也沒有啟用 MPU（限制每段記憶體誰能讀寫的硬體）。那兩個執行緒要怎麼共用一個 semaphore？' +
      '最簡單的答案是：整個系統<b>只有一個位址空間</b>，物件的位址在連結時就決定了，誰拿到這個位址，誰就能用。' })
  .p('看 sample 怎麼把 semaphore 交給兩個執行緒。<code>hello_loop</code> 收兩個指標：一個是自己要拿的（<code>k_sem_take</code>，計數減 1，計數是 0 就等），一個是要還給對方的（<code>k_sem_give</code>，叫醒正在等的人，沒有人等就把計數加 1）：',
     { cite: [['zephyr/kernel/sem.c', 'sem->count--;'], ['zephyr/kernel/sem.c', 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {']] })
  .code({
    file: MAIN, fn: 'void hello_loop(const char *my_name,', title: 'hello_loop（節錄）',
    from: 'void hello_loop(const char *my_name,', to: 'k_sem_take(my_sem, K_FOREVER);',
    focus: {
      sig: { has: 'struct k_sem *my_sem, struct k_sem *other_sem)', refs: ['m-a', 'm-b'] },
      take: { has: 'k_sem_take(my_sem, K_FOREVER);', refs: ['m-a'] },
    },
  })
  .code({
    file: MAIN, fn: 'void thread_a_entry_point(void *dummy1, void *dummy2, void *dummy3)',
    focus: {
      a: { has: 'hello_loop(__func__, &thread_a_sem, &thread_b_sem);', refs: ['m-a', 'm-b'] },
    },
  })
  .code({
    file: MAIN, fn: 'void thread_b_entry_point(void *dummy1, void *dummy2, void *dummy3)',
    focus: {
      b: { has: 'hello_loop(__func__, &thread_b_sem, &thread_a_sem);', refs: ['m-a', 'm-b'] },
    },
  })
  .p(`<code>&amp;thread_a_sem</code> 是一個在連結時就固定的數字。thread_a 把 ${r('m-a', '<code>&amp;thread_a_sem</code>')} 當作自己的 <code>my_sem</code>，thread_b 的兩個參數順序相反，把同一個數字當作 <code>other_sem</code>。兩個執行緒拿到的是<b>同一個位址</b>，指向 RAM 裡同一塊 16 B。` +
     '兩個執行緒各自的堆疊也在同一個位址空間裡，只是位置不同：CPU 的<b>堆疊指標暫存器</b>（<code>SP</code>，Stack Pointer，用來記住目前執行緒的堆疊頂端用到哪裡）在輪到誰跑時，就指進誰自己的那塊 1024 B 堆疊。')
  .fig({
    type: 'memory', id: 'ram', title: 'B7 的 RAM 片段（從 0x20000040 的 k_sem_area 起，寬度示意）',
    regions: [
      { id: 'm-a', label: 'thread_a_sem', sub: '16 B', w: 4, cls: 'hot' },
      { id: 'm-b', label: 'thread_b_sem', sub: '16 B', w: 4, cls: 'meta' },
      { id: 'm-tb', label: 'thread_b', sub: 'k_thread 160 B', w: 6, cls: 'info' },
      { id: 'm-ta', label: 'thread_a', sub: 'k_thread 160 B', w: 6, cls: 'info' },
      { id: 'm-gap', label: '⋯', w: 3, cls: 'dim' },
      { id: 'm-sb', label: 'thread_b 堆疊', sub: '1024 B', w: 10, cls: 'data' },
      { id: 'm-sa', label: 'thread_a 堆疊', sub: '1024 B', w: 10, cls: 'data' },
    ],
    ptrs: [
      { id: 'p-a', label: '0x20000040', at: 'm-a' },
      { id: 'p-sb', label: 'thread_b SP 0x200008f8', at: 'm-sb:end', side: 'top' },
      { id: 'p-sa', label: 'thread_a SP 0x20000cf8', at: 'm-sa:end', side: 'bottom' },
    ],
    caption: '兩個執行緒的 SP 各在自己的堆疊裡，但它們存取 semaphore 用的是同一個絕對位址。',
  })
  .aside('lm3s6965 的設定檔（Kconfig）只宣告了 <code>CPU_CORTEX_M3</code> 和 <code>CPU_CORTEX_M_HAS_DWT</code>，沒有宣告 <code>CPU_HAS_ARM_MPU</code>，所以 <code>B7</code> 沒有啟用 MPU，任何執行緒都能讀寫任何位址。Ch10 換到有 MPU 的 <code>mps2/an385</code>，才會看到執行緒之間的隔離。' +
     '<br>ELF 的 program header 也看得出這件事：4 個 <code>LOAD</code> 段裡，程式碼段的 VirtAddr 和 PhysAddr 都是 <code>0x00000000</code>，bss 段都是 <code>0x20000060</code>。只有 data 段的 PhysAddr（<code>0x2e04</code>，flash）和 VirtAddr（<code>0x20000000</code>，RAM）不同，那是開機時要從 flash 複製到 RAM 的初值，第 3 回會講。',
     { kind: 'deep' })
  .conclude('B7 只有一個位址空間：thread_a 和 thread_b 用同一個 0x20000040 存取 thread_a_sem，各自的 SP 則在自己的堆疊裡。',
    { proof: '停在 <code>hello_loop</code> 兩次：thread_b（current=<code>0x20000060</code>）時 <code>my_sem</code>=<code>0x20000050</code>、<code>other_sem</code>=<code>0x20000040</code>、SP=<code>0x200008f8</code>；thread_a（current=<code>0x20000100</code>）時 <code>my_sem</code>=<code>0x20000040</code>、SP=<code>0x20000cf8</code>',
      cite: ['zephyr/soc/ti/lm3s6965/Kconfig', 'select CPU_CORTEX_M3'] })

  .verify('<p>用三個工具，對照本回的 done：</p><ol>' +
    '<li><b>同一個映像</b>：<code>arm-zephyr-eabi-readelf -l zephyr.elf</code> 是一個 <code>EXEC</code> 檔，沒有 <code>INTERP</code>（動態載入器）段；<code>.map</code> 裡 <code>main.c.obj</code> 和 <code>sem.c.obj</code> 的符號在同一張表。</li>' +
    '<li><b>呼叫就是 bl</b>：objdump <code>hello_loop</code> 在 <code>0x100</code> 是 <code>bl 106c &lt;z_impl_k_sem_take&gt;</code>，在 <code>0x12e</code> 是 <code>bl 1008 &lt;z_impl_k_sem_give&gt;</code>。</li>' +
    '<li><b>同一個位址</b>：GDB 停在 <code>hello_loop</code>，thread_b 的 <code>other_sem</code> 和 thread_a 的 <code>my_sem</code> 都是 <code>0x20000040</code>；<code>nm</code> 顯示 <code>20000040 D thread_a_sem</code>。</li></ol>' +
    '<p>QEMU 執行輸出：<code>thread_a: Hello World from cpu 0 on qemu_cortex_m3!</code> 和 <code>thread_b: …</code> 輪流出現，表示兩個執行緒確實透過這兩個 semaphore 交替執行。</p>')
  .next('應用程式和核心在同一個映像、同一個位址空間裡，所以 <code>&amp;thread_a_sem</code> 是一個連結完就固定的數字。可是這個 semaphore 裡的值（count=1、limit=1、空的等待佇列）是誰、在什麼時候填進去的？<code>main.c</code> 裡沒有任何一行呼叫 <code>k_sem_init</code>。下一回，我們把 <code>K_SEM_DEFINE</code> 這一行巨集展開來看。')
  .emit();
