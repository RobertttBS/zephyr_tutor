const { project, r, APP, THR, SWAP, EXC, FAT } = require('./common.js');
const P = project('build-debug-sentinel');

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('前兩回處理「發生了什麼」。從這一回開始看「出事了怎麼辦」。第一種事故是堆疊寫爆。Zephyr 在 <code>qemu_cortex_m3</code> 上不支援 MPU（限制記憶體存取的硬體），所以這裡靠軟體檢查。這一回的 build 多開 <code>CONFIG_STACK_SENTINEL</code>。')

  // 1
  .section('在堆疊最低處放一個記號', {
    goal: '知道每個執行緒的堆疊底多了什麼。',
    problem: '<b>堆疊</b>（stack）是每個執行緒放區域變數和返回位址的一塊記憶體，用得越深，位址越<b>低</b>。用過頭時，寫入會越過最低位址，蓋到旁邊的東西，而且當下不會有任何錯誤。要怎麼留下可以事後檢查的痕跡？' })
  .p('先建立直覺。每個執行緒有自己的堆疊，大小在建立時固定。函式每呼叫一層，就往下佔一塊；返回時退回。記憶體裡各個堆疊緊挨著其他資料，中間沒有牆。')
  .fig({ type: 'flow', id: 'ovf', title: '寫爆之後發生什麼（沒有任何檢查時）',
    nodes: [
      { id: 'o1', label: '呼叫太深', sub: '或區域陣列太大', kind: 'code', col: 0, row: 0 },
      { id: 'o2', label: '寫到堆疊外', sub: '硬體不報錯', kind: 'bad', col: 0, row: 1 },
      { id: 'o3', label: '別人的資料壞了', sub: '很久以後才出事', kind: 'note', col: 0, row: 2 },
    ],
    edges: [{ from: 'o1', to: 'o2', kind: 'pass' }, { from: 'o2', to: 'o3', kind: 'pass', dashed: true }],
    caption: '難查的原因：出事的地方和原因離很遠。' })
  .p('硬體幫不上忙：這塊板子的 Zephyr 說明文件把 MPU 列在不支援的功能裡。', { cite: ['zephyr/boards/qemu/cortex_m3/doc/index.rst', 'Memory protection through optional MPU.'] })
  .code({ file: THR, fn: 'static inline void set_stack_sentinel(char *buf_start)',
    focus: { s: { has: '*((uint32_t *)buf_start) = STACK_SENTINEL;', refs: ['m-s'] } } })
  .p(`建立執行緒時，把 ${r('m-s', '最低的 4 byte')} 寫成固定值 <code>0xF0F0F0F0</code>。寫爆的堆疊一路往下長，最先碰到的就是這 4 byte。`, { cite: ['zephyr/include/zephyr/kernel_structs.h', '#define STACK_SENTINEL 0xF0F0F0F0'] })
  .fig({ type: 'memory', id: 'st', title: '一個執行緒的堆疊（左邊是低位址）',
    regions: [
      { id: 'm-s', label: '記號', sub: '4 B', w: 3, cls: 'info' },
      { id: 'm-free', label: '還沒用到', w: 8, cls: 'free' },
      { id: 'm-used', label: '已使用', sub: '往左長', w: 7, cls: 'data' },
    ],
    ptrs: [{ id: 'p-s', label: 'stack_info.start', at: 'm-s' }],
    caption: '寬度只是示意。' })
  .p('為什麼選 <code>0xF0F0F0F0</code> 這種值：程式很少剛好寫出它。原始碼沒有保證不會撞到，所以萬一寫入的值恰好相同，檢查會看不出來。')
  .p('堆疊裡還會放另一種固定值，本章叫它<b>塗料</b>：建立執行緒時，把整塊堆疊填滿 <code>0xAA</code>，用來事後量用量（下一回）。記號只有最低 4 byte，用來在執行中抓事故。兩個功能可以分開開。')
  .fig({ type: 'table', id: 'two', title: '兩個放在堆疊裡的值', cols: ['', '記號', '塗料'],
    rows: [
      { cells: ['值', '<code>0xF0F0F0F0</code>', '<code>0xAA</code>'] },
      { cells: ['範圍', '最低 4 byte', '整塊'] },
      { cells: ['誰去讀', '核心，在固定時機', '分析工具，你呼叫時'] },
    ] })
  .conclude('每個堆疊的最低 4 byte 是記號 0xF0F0F0F0，寫爆時它最先被蓋掉。',
    { proof: 'GDB 停在 <code>greedy_entry</code>：<code>start=0x20000a98 size=512 low word=0xf0f0f0f0</code>' })

  // 2
  .section('換人時回頭看記號', {
    goal: '知道核心在什麼時候檢查記號。',
    problem: '記號被蓋掉不會觸發任何東西。一定要有人去讀它。太常讀會拖慢系統，不讀就沒用。哪個時機最划算？' })
  .p('範例的 <code>greedy</code> 執行緒直接改掉自己的記號，模擬寫爆。然後呼叫 <code>k_msleep</code> 睡 1 毫秒。')
  .code({ file: APP, fn: 'static void greedy_entry(void *a, void *b, void *c)',
    focus: {
      w: { has: '*low = 0x12345678;', refs: ['g-1'] },
      s: { has: 'k_msleep(1);', refs: ['g-2'] },
    } })
  .p('睡覺要換人。換人的函式在真正切換之前，先檢查<b>即將離開</b>的執行緒：')
  .code({ file: SWAP, fn: 'static inline int z_swap_irqlock(unsigned int key)', near: 90,
    focus: { c: { has: 'z_check_stack_sentinel();', refs: ['g-3'] } } })
  .code({ file: THR, fn: 'void z_check_stack_sentinel(void)',
    focus: {
      r: { has: 'if (*stack != STACK_SENTINEL) {', refs: ['g-3'] },
      f: { has: '*stack = STACK_SENTINEL;', refs: ['g-4'] },
      e: { has: 'z_except_reason(K_ERR_STACK_CHK_FAIL);', refs: ['g-4'] },
    } })
  .fig({ type: 'chain', id: 'seq', items: [
    { id: 'g-1', fn: '改掉記號', depth: 0, note: '當下沒有任何反應', cls: 'bad' },
    { id: 'g-2', fn: 'k_msleep(1)', depth: 0 },
    { id: 'g-3', fn: 'z_check_stack_sentinel()', depth: 1, note: '讀最低 4 byte', cls: 'hot' },
    { id: 'g-4', fn: 'z_except_reason(K_ERR_STACK_CHK_FAIL)', depth: 2, note: '先把記號寫回去，才回報' },
  ] })
  .p('讀法：<code>_current</code> 是目前的執行緒；<code>stack_info.start</code> 是它堆疊的最低位址，也就是記號的位置。開頭的 <code>_THREAD_DUMMY</code> 判斷跳過開機初期那個沒有真正堆疊的假執行緒。')
  .p(`記號先${r('g-4', '寫回原值')}，下一次檢查才不會為同一件事再報一次。<code>z_except_reason</code> 用一條 <code>svc</code> 指令主動觸發例外（CPU 中斷目前的工作，跳去處理程式），讓它走和硬體錯誤一樣的路。`, { cite: ['zephyr/include/zephyr/arch/arm/error.h', '"svc %[id]\\n" \\'] })
  .aside('同一個檢查還放在中斷和例外返回時（<code>z_arm_exc_exit</code>），所以一個不主動睡覺、只被計時器打斷的執行緒，也會被檢查到。',
    { kind: 'deep', title: '進階（可跳過）：其他檢查時機' })
  .p('它的限制也要記住：記號只有 4 byte。寫爆時如果<b>跳過</b>這 4 byte（例如一個大陣列只寫了更低的位址），核心不會知道。', { cite: ['zephyr/subsys/debug/Kconfig', 'Store a magic value at the lowest addresses of a thread\'s stack.'] })
  .fig({ type: 'table', id: 'when', title: '檢查的時機', cols: ['時機', '檢查誰', '程式位置'],
    rows: [
      { cells: ['執行緒要讓出 CPU', '目前的執行緒', '<code>z_swap_irqlock</code>（kswap.h）'], cls: 'hot' },
      { cells: ['中斷或例外返回', '被打斷的執行緒', '<code>z_arm_exc_exit</code>'] },
    ] })
  .conclude('核心在換人時（和例外返回時）讀記號，不是在寫爆的那一刻發現。',
    { proof: 'GDB：第一次發現不對時呼叫端在 <code>k_sleep</code> 的換人路徑，<code>found in k_sleep=1 state=0x4</code>（0x4 是 SLEEPING）' })

  // 3
  .section('只結束出事的那一個', {
    goal: '讓系統在堆疊寫爆後，丟掉兇手、繼續跑。',
    problem: '核心偵測到寫爆後，會走到一個處理函式。預設版本把整個系統停住。如果其他執行緒還健康，能不能只結束這一個？' })
  .code({ file: FAT, fn: 'void z_fatal_error(unsigned int reason, const struct arch_esf *esf)', from: 'k_sys_fatal_error_handler(reason, esf);', to: 'k_sys_fatal_error_handler(reason, esf);',
    focus: { h: { has: 'k_sys_fatal_error_handler(reason, esf);', refs: ['h-h'] } } })
  .p(`處理函式 ${r('h-h', '如果返回')}，核心接著呼叫 <code>k_thread_abort</code> 結束目前的執行緒。預設版本不返回。它是 <code>__weak</code> 的，所以範例可以換成自己的：`, { cite: [FAT, 'k_thread_abort(thread);'] })
  .code({ file: APP, fn: 'void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)',
    focus: { k: { has: 'if (reason != K_ERR_STACK_CHK_FAIL) {', refs: ['k-abort'] } } })
  .p(`只有堆疊檢查失敗時${r('k-abort', '才返回')}；其他原因一律停住。這是範例的選擇，產品要自己決定。`)
  .p('<code>z_fatal_error</code> 在呼叫處理函式前後做的事完整版在第 5 回。這裡只需要知道：處理函式返回，就代表「這個執行緒不要了，其他照舊」。')
  .p('出事的如果是中斷處理程式，處理函式就不該返回。中斷處理程式不屬於任何執行緒，核心還是會對目前的執行緒呼叫 <code>k_thread_abort</code>，結束的是剛好被打斷的那一個。這個 build 要打開 <code>CONFIG_ASSERT</code>，核心才會先擋下來。', { cite: [[FAT, '"Attempted to recover from a fatal error in ISR"'], [FAT, 'k_thread_abort(thread);']] })
  .p('有一個例外：第 2 節說過，中斷返回前也會檢查記號。這時 CPU 還在處理中斷，但寫爆堆疊的是<b>被打斷的執行緒</b>，不是中斷處理程式。所以處理函式可以返回，讓核心結束那個執行緒。',
     { cite: [[FAT, '* There is one exception to this policy: a stack sentinel'], [FAT, 'if (reason != K_ERR_STACK_CHK_FAIL) {', 179]] })
  .fig({ type: 'flow', id: 'fork', title: '處理函式的兩種結局',
    nodes: [
      { id: 'k-halt', label: '不返回', sub: '停住整個系統', kind: 'bad', col: 0, row: 0 },
      { id: 'k-h', label: 'handler', sub: 'reason = 2', kind: 'code', col: 0, row: 1 },
      { id: 'k-abort', label: '返回', sub: 'abort 目前執行緒', kind: 'ok', col: 0, row: 2 },
    ],
    edges: [{ from: 'k-h', to: 'k-halt', kind: 'drop', label: '預設' }, { from: 'k-h', to: 'k-abort', kind: 'pass', label: '範例' }] })
  .fig({ type: 'table', id: 'after', title: 'greedy 的狀態位元', cols: ['時間點', 'thread_state', '意思'],
    rows: [
      { id: 'ts-found', cells: ['發現當下', '<code>0x4</code>', 'SLEEPING：k_msleep 已經標好'] },
      { id: 'h-h', cells: ['處理函式返回、abort 之後', '<code>0xc</code>', '多了 <code>0x8</code> DEAD，不會再被排程'], cls: 'hot' },
    ] })
  .conclude('處理函式返回後，核心只結束出事的執行緒；main 和其他執行緒照常執行。',
    { proof: '序列埠：<code>handler: reason=2 thread=greedy</code> 接著 <code>main: still alive, greedy state=0xc</code>' })

  .verify('<p><code>west build -d build-debug-sentinel -t run</code>，關鍵幾行：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">greedy: sentinel=0xf0f0f0f0\ngreedy: overwritten, now sleeping\nE: >>> ZEPHYR FATAL ERROR 2: Stack overflow on CPU 0\nhandler: reason=2 thread=greedy\nmain: still alive, greedy state=0xc</pre><p><code>greedy: never printed</code> 沒有出現。</p>')
  .next('記號只能回答「爆了沒」。下一回回答更有用的問題：每個執行緒離爆掉還有多遠？')
  .emit();
