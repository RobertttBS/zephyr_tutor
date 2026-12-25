// 第 3 回：給每個執行緒一塊自己的堆疊
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TS = 'zephyr/include/zephyr/kernel/thread_stack.h';
const AH = 'zephyr/include/zephyr/arch/arm/arch.h';
const TH = 'zephyr/kernel/thread.c';
const TLS = 'zephyr/arch/arm/core/tls.c';
const INIT = 'zephyr/kernel/init.c';
const TAGS = 'zephyr/include/zephyr/linker/section_tags.h';
const MPUK = 'zephyr/arch/arm/core/mpu/Kconfig';
const SOCK = 'zephyr/soc/ti/lm3s6965/Kconfig';
const COMK = 'zephyr/arch/common/Kconfig';
const ARMK = 'zephyr/arch/arm/Kconfig';
const ATC = 'zephyr/arch/arm/core/cortex_m/thread.c';
const ENT = 'zephyr/kernel/sys/thread_entry.c';

// z_main_stack 頂端 48 B（低位址在左）
const top = [
  { id: 't-free', label: '⋯ 往下長', w: 5, cls: 'free' },
  { id: 't-frame', label: '初始 frame', sub: '32 B', w: 6, cls: 'meta' },
  { id: 't-pad', label: '補齊', sub: '4 B', w: 2, cls: 'dim' },
  { id: 't-tc', label: '工具鏈欄位', sub: '8 B', w: 4, cls: 'info' },
  { id: 't-data', label: 'TLS 資料', sub: '4 B', w: 3, cls: 'data' },
];

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，<code>thread_state</code> 用 8 個獨立位元記錄狀態：main 從 SLEEPING 走到 QUEUED，結束時變成 DEAD；idle 清掉 SLEEPING 之後一直是 0，只在 ready queue 空的時候被選上。' +
          '第 1 回還留了一個伏筆：被換下的執行緒有一半暫存器存在它<b>自己的堆疊</b>上。這一回看這塊堆疊從哪裡來。')

  // ── 1 ────────────────────────────────────────────────
  .section('在連結期就把堆疊記憶體配好', {
    goal: 'main 和 idle 的堆疊在連結期就有固定的位址和大小，執行期不必配置。',
    problem: '每個執行緒都需要一塊自己的堆疊：函式呼叫、區域變數、換人時被硬體推進去的暫存器，都放在上面。' +
      '如果等到建立執行緒時才去要記憶體，就需要一個 heap，而且可能要不到。<code>B1</code> 的 main 和 idle 是固定的兩個，堆疊大小也在 Kconfig 裡寫好了，可以直接宣告成全域陣列。' })
  .p('<code>kernel/init.c</code> 用一個巨集宣告 main 的堆疊，大小是 <code>CONFIG_MAIN_STACK_SIZE</code>（<code>B1</code> 是 1024）；idle 用同一系列的陣列版本，大小是 <code>CONFIG_IDLE_STACK_SIZE</code>（256）。',
     { cite: [[INIT, 'K_THREAD_STACK_DEFINE(z_main_stack, CONFIG_MAIN_STACK_SIZE);'], [INIT, 'static K_KERNEL_STACK_ARRAY_DEFINE(z_idle_stacks,']] })
  .p('<code>B1</code> 沒開 userspace，<code>K_THREAD_STACK_DEFINE</code> 就是 <code>K_KERNEL_STACK_DEFINE</code>。它展開成下面這個巨集：',
     { cite: [TS, 'K_KERNEL_STACK_DEFINE', 396] })
  .code({
    file: TS, fn: '#define Z_KERNEL_STACK_DEFINE_IN(sym, size, lsect) \\', end: 'sym[K_KERNEL_STACK_LEN(size)]',
    focus: {
      elem: { has: 'struct z_thread_stack_element lsect \\', refs: ['s-main'] },
      al:   { has: '__aligned(Z_KERNEL_STACK_OBJ_ALIGN) \\' },
      len:  { has: 'sym[K_KERNEL_STACK_LEN(size)]', refs: ['s-main'] },
    },
  })
  .p('展開之後就是一個普通的位元組陣列，加上兩個修飾：')
  .p('第一，<code>lsect</code> 是 <code>__kstackmem</code>，在 <code>B1</code> 等於 <code>__noinit</code>：把陣列放進名為 <code>noinit</code> 的區段，意思是「不給初始值」。第二，<code>__aligned(...)</code> 要求起始位址對齊。對齊多少、長度多少，由下面這兩個巨集決定：',
     { cite: [TAGS, '#define __kstackmem __noinit', 79] })
  .code({
    file: TS, fn: '#define Z_KERNEL_STACK_SIZE_ADJUST(size) (ROUND_UP(size, \\', end: 'ROUND_UP(Z_KERNEL_STACK_SIZE_ADJUST(size), Z_KERNEL_STACK_OBJ_ALIGN)',
    focus: {
      res: { has: 'K_KERNEL_STACK_RESERVED)' },
      al:  { has: 'ARCH_STACK_PTR_ALIGN', near: 106 },
    },
  })
  .p(`長度是「大小向上取整到 <code>ARCH_STACK_PTR_ALIGN</code>，再加上保留區 <code>K_KERNEL_STACK_RESERVED</code>」。<code>B1</code> 開了 <code>CONFIG_STACK_ALIGN_DOUBLE_WORD</code>，所以 <code>ARCH_STACK_PTR_ALIGN</code> 是 8（<code>Z_KERNEL_STACK_OBJ_ALIGN</code> 預設也是它）；保留區是多少，下一節看。在 <code>B1</code> 的 RAM 裡，${r('s-irq', '中斷堆疊')}、${r('s-idle', 'idle 堆疊')} 與 ${r('s-main', 'main 堆疊')} 三塊緊緊排在一起：`,
     { cite: [AH, '#define ARCH_STACK_PTR_ALIGN 8'] })
  .fig({
    type: 'memory', id: 'ram', title: 'B1 RAM 中的三塊堆疊（低位址在左，寬度是示意）',
    regions: [
      { id: 's-irq', label: 'z_interrupt_stacks', sub: '2048 B', w: 8, cls: 'info' },
      { id: 's-idle', label: 'z_idle_stacks', sub: '256 B', w: 4, cls: 'meta' },
      { id: 's-main', label: 'z_main_stack', sub: '1024 B', w: 7, cls: 'data' },
    ],
    ptrs: [
      { id: 'p-msp', label: 'MSP', at: 's-idle' },
      { id: 'p-top', label: 'main 的頂端', at: 's-main:end' },
    ],
    caption: '連結器把三塊堆疊依序排在一起，中間沒有空隙。中斷堆疊（MSP）的頂端，就是 idle 堆疊的底部。',
  })
  .conclude('main 和 idle 的堆疊是 noinit 區段裡的全域陣列，位址和大小在連結期就固定了。',
    { proof: '<code>nm -S</code>：<code>z_idle_stacks</code> <code>0x20000b58</code> 大小 <code>0x100</code>、<code>z_main_stack</code> <code>0x20000c58</code> 大小 <code>0x400</code>（頂端 <code>0x20001058</code>）、<code>z_interrupt_stacks</code> <code>0x20000358</code>；GDB <code>info symbol 0x20000c58</code> → <code>z_main_stack in section noinit</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('決定堆疊底部要不要留保護區', {
    goal: '知道 B1 的堆疊物件裡，有沒有一段用來抓溢位的保護區。',
    problem: '堆疊往低位址長。用太多時，它會越過自己的底部，寫進隔壁的記憶體，而且<b>沒有人會發現</b>。' +
      '有 MPU（記憶體保護單元）的晶片，可以把堆疊最底下一小段設成「不能寫」，一寫就觸發例外。這一小段要先從堆疊物件裡預留出來。' })
  .p('Cortex-M 的 <code>arch.h</code> 決定這段保護區的大小。注意上方的註解圖：保護區在堆疊物件的最底部，API 拿到的緩衝區從它上面開始。')
  .code({
    file: AH, fn: '* |        ...          |', near: 196, end: 'that is using the Floating Point services.',
    to: '#endif', toNear: 213, title: 'MPU_GUARD_ALIGN_AND_SIZE 與它的註解圖（arch.h 節錄）',
    focus: {
      guard: { has: '* |  MPU Guard,         |', refs: ['g-guard'] },
      zero:  { has: '#define MPU_GUARD_ALIGN_AND_SIZE 0', near: 212, refs: ['g-guard'] },
    },
  })
  .p(`<code>B1</code> 沒有 <code>CONFIG_MPU_STACK_GUARD</code>，所以走最後的 <code>#else</code>：${r('g-guard', '保護區大小是 0')}。` +
     '同一個檔案也只在開了 <code>MPU_STACK_GUARD</code> 時才定義 <code>ARCH_KERNEL_STACK_RESERVED</code>；沒定義時，上一節的 <code>K_KERNEL_STACK_RESERVED</code> 就是 0。',
     { cite: [[AH, '#define ARCH_KERNEL_STACK_RESERVED', 272], [TS, '((size_t)0)', 96]] })
  .p('這不是 <code>B1</code> 忘了打開。這個選項要先有 <code>ARM_MPU</code> 才會出現，而 <code>ARM_MPU</code> 又要晶片的 Kconfig 先宣告「我有 MPU」（用 <code>select CPU_HAS_ARM_MPU</code>；<code>select</code> 的意思是「選了我，就順便打開它」）。lm3s6965 的 Kconfig 沒有這樣宣告，所以這個選項<b>無法開啟</b>（Kconfig 的規則見 Ch2 第 5 回）。',
     { cite: [[MPUK, 'if ARM_MPU', 22], [COMK, 'depends on CPU_HAS_MPU', 81], [ARMK, 'config CPU_HAS_ARM_MPU'], [SOCK, 'config SOC_TI_LM3S6965']] })
  .fig({
    type: 'memory', id: 'guard', title: 'z_main_stack 物件（B1）',
    states: [
      { name: 'B1', note: '保護區 0 B：緩衝區從物件第一個位元組開始，長度 1024', regions: [
        { id: 'g-guard', label: '保護區', sub: '0 B', w: 1, cls: 'dim' },
        { id: 'g-buf', label: '堆疊緩衝區', sub: '1024 B', w: 14, cls: 'data' },
      ] },
      { name: '有 MPU guard 時', note: '開了 MPU_STACK_GUARD：物件底部先留一段（至少 0x40），它被設成不能寫', regions: [
        { id: 'g-guard', label: '保護區', sub: '≥ 64 B · 不能寫', w: 3, cls: 'bad' },
        { id: 'g-buf', label: '堆疊緩衝區', sub: '1024 B', w: 12, cls: 'data' },
      ] },
    ],
    caption: '第二個狀態只是對照，B1 不會走到。',
  })
  .aside('一般資料提到 Zephyr 的執行緒時，常說「堆疊底部有 MPU guard」。這要看 Zephyr 有沒有替那顆晶片宣告 MPU：lm3s6965 的設定沒有宣告，所以 <code>B1</code> 沒有 guard。Ch10 需要 MPU，所以改用 <code>mps2/an385</code>（<code>soc/arm/mps2/Kconfig</code> 有 select <code>CPU_HAS_ARM_MPU</code>）。', { kind: 'warn', title: '和一般說法不同' })
  .conclude('B1 的堆疊物件沒有保護區：MPU_GUARD_ALIGN_AND_SIZE 是 0，因為 Zephyr 的 lm3s6965 設定沒有宣告 MPU，保護區的選項無法開啟。',
    { proof: '<code>B1</code> 的 <code>.config</code> 沒有 <code>CONFIG_MPU_STACK_GUARD</code>、<code>CONFIG_ARM_MPU</code>；<code>z_main_stack</code> 物件大小 <code>0x400</code> = 1024，正好等於 <code>CONFIG_MAIN_STACK_SIZE</code>，沒有多出保留區' })

  // ── 3 ────────────────────────────────────────────────
  .section('算出新執行緒的第一個堆疊指標', {
    goal: '建立執行緒時，算出它的堆疊從哪裡開始往下長。',
    problem: '堆疊往下長，所以第一個堆疊指標應該在緩衝區的頂端。但頂端不一定全給函式呼叫用：' +
      '<code>B1</code> 開了 TLS（每個執行緒各自一份的全域變數），這塊資料也要放在堆疊物件裡。所以要先從頂端扣掉這些，剩下的才是真正的堆疊。' })
  .p('Ch3 第 4 回看過 <code>z_setup_new_thread</code>，它第一件事是呼叫這個函式：')
  .code({
    file: TH, fn: 'static char *setup_thread_stack(struct k_thread *new_thread,',
    skip: [['LOG_DBG("stack %p for thread %p: obj_size=%zu buf_start=%p "', '(void *)stack_ptr);']],
    focus: {
      geo:   { has: 'struct stack_geometry geo = compute_stack_geometry(stack, stack_size);' },
      top:   { has: 'char *stack_ptr = map_thread_stack(new_thread, stack, &geo);', refs: ['p-objtop'] },
      fill:  { has: 'fill_init_stack(geo.buf_start, geo.buf_size);' },
      sent:  { has: 'set_stack_sentinel(geo.buf_start);' },
      delta: { has: 'delta = reserve_stack_headroom(new_thread, stack_ptr, geo.buf_size);', refs: ['t-pad', 't-tc', 't-data'] },
      info:  { has: 'set_stack_info(new_thread, geo.buf_start, geo.buf_size, delta);' },
      ret:   { has: 'return stack_ptr - delta;', refs: ['p-sp'] },
    },
  })
  .p(`先看頭尾。<code>map_thread_stack</code> 在 <code>B1</code> 只做一件事：回傳 ${r('p-objtop', '<code>stack + obj_size</code>')}，也就是物件的頂端。` +
     `<code>reserve_stack_headroom</code> 算出頂端要預留多少（<code>delta</code>），最後回傳 ${r('p-sp', '<code>stack_ptr - delta</code>')}。`,
     { cite: [TH, 'stack_ptr = (char *)stack + geo->obj_size;'] })
  .p('中間三個函式 <code>fill_init_stack</code>、<code>set_stack_sentinel</code>、<code>set_stack_info</code> 不影響這個計算，第 5 節再看。')
  .p('<code>reserve_stack_headroom</code> 在 <code>B1</code> 只累加 TLS 的大小，最後向上取整到 8：',
     { cite: [TH, 'return ROUND_UP(delta, ARCH_STACK_PTR_ALIGN);'] })
  .fig({
    type: 'memory', id: 'top', title: 'z_main_stack 頂端（B1，低位址在左）',
    regions: top,
    ptrs: [
      { id: 'p-sp', label: '回傳的 stack_ptr 0x20001048', at: 't-pad' },
      { id: 'p-objtop', label: '物件頂端 0x20001058', at: 't-data:end' },
    ],
    spans: [ { id: 's-delta', label: 'delta = 16', from: 't-pad', to: 't-data', side: 'bottom' } ],
    caption: '頂端 16 B 給 TLS，從 0x20001048 往下才是函式呼叫用的堆疊。Ch3 第 4 回看過，arch_new_thread 再從這裡往下放 32 B 的初始 frame。',
  })
  .conclude('新執行緒的第一個堆疊指標是物件頂端減去 TLS 預留量；main 是 0x20001058 − 16 = 0x20001048。',
    { proof: '<code>z_setup_new_thread</code> 返回時 <code>p/x $r0</code> → <code>0x20001048</code>；<code>z_main_thread.callee_saved.psp</code> → <code>0x20001028</code>（再扣 32 B frame）' })

  // ── 4 ────────────────────────────────────────────────
  .section('在堆疊頂端放好每個執行緒的 TLS', {
    goal: '每個執行緒的 TLS 資料放在它自己的堆疊頂端，並記下位址給換人時使用。',
    problem: 'TLS 變數每個執行緒各有一份。編譯器產生的程式碼要知道「目前執行緒的那一份在哪」。' +
      'Cortex-M 沒有專門存這個位址的暫存器，所以核心要在建立執行緒時把位址算好、存起來，換人時再交給編譯器的程式碼用。' })
  .code({
    file: TLS, fn: 'size_t arch_tls_stack_setup(struct k_thread *new_thread, char *stack_ptr)',
    skip: [['* TLS area for ARM has some data fields following by', '* we simply skip them when setting the TLS pointer.'],
           ['* Since we are populating things backwards,', '* setup the TLS data/bss area first.'],
           ['* Set thread TLS pointer which is used in', '* context switch to point to TLS area.']],
    focus: {
      data: { has: 'stack_ptr -= z_tls_data_size();', refs: ['t-data'] },
      copy: { has: 'z_tls_copy(stack_ptr);', refs: ['t-data'] },
      tc:   { has: 'stack_ptr -= toolchain_tls_size;', refs: ['t-tc'] },
      set:  { has: 'new_thread->tls = POINTER_TO_UINT(stack_ptr);', refs: ['p-tls'] },
      ret:  { has: 'return (z_tls_data_size() + toolchain_tls_size);' },
    },
  })
  .p(`由上往下放：先扣掉 TLS 資料的大小，把初始值${r('t-data', '複製進去')}；再扣掉 8 B 的${r('t-tc', '工具鏈欄位')}（被略過的註解說，GCC 產生的程式碼假設這兩個指標存在，Zephyr 不用它們）。` +
     `然後把這個位置記進 ${r('p-tls', '<code>new_thread-&gt;tls</code>')}。`)
  .p('<code>B1</code> 的 TLS 資料只有 4 B，裡面是 <code>z_tls_current</code>：執行緒自己的指標。<code>z_thread_entry</code> 一開始就把它填好（Ch3 第 4 回）。所以回傳 4 + 8 = 12，上一節取整成 16。',
     { cite: [ENT, 'z_tls_current = k_sched_current_thread_query();'] })
  .fig({
    type: 'memory', id: 'tls', title: 'z_main_stack 頂端的 TLS 區（GDB：main 結束前讀 16 B）',
    regions: top,
    ptrs: [
      { id: 'p-tls', label: 'z_main_thread.tls', at: 't-tc' },
    ],
    caption: 'GDB 讀到前 12 B 都是 0，最後 4 B 是 z_tls_current，值正是 &z_main_thread。',
  })
  .p('<code>tls</code> 這一格誰會用？第 6 回的 PendSV 在換人時，把新執行緒的 <code>tls</code> 寫進全域變數 <code>z_arm_tls_ptr</code>，編譯器讀 TLS 時就從那裡拿。')
  .conclude('TLS 區放在每個執行緒堆疊的最頂端，位址記在 k_thread.tls；main 和 idle 各有一塊。',
    { proof: '<code>p/x z_main_thread.tls</code> → <code>0x2000104c</code>、<code>p/x z_idle_threads[0].tls</code> → <code>0x20000c4c</code>；<code>x/4wx 0x20001048</code> → 最後一格 <code>0x200000d0</code>' })

  // ── 5 ────────────────────────────────────────────────
  .section('確認溢位時有沒有人來擋', {
    goal: '知道 B1 的堆疊用太多時，會發生什麼事。',
    problem: '第 2 節說 <code>B1</code> 沒有 MPU guard。但 Zephyr 還有不靠硬體的檢查方式：在堆疊底部放一個特殊值，事後看它被蓋掉沒有；或者記下堆疊範圍，讓除錯工具檢查。' +
      '第 3 節的 <code>set_stack_sentinel</code> 和 <code>set_stack_info</code> 就是做這兩件事。它們在 <code>B1</code> 有沒有作用？' })
  .p('看其中一個，<code>set_stack_sentinel</code>：')
  .code({
    file: TH, fn: 'static inline void set_stack_sentinel(char *buf_start)',
  })
  .p('整段都包在 <code>#ifdef CONFIG_STACK_SENTINEL</code> 裡，<code>B1</code> 沒開，所以只剩 <code>ARG_UNUSED</code>，什麼都不做。<code>set_stack_info</code> 也一樣，它要 <code>CONFIG_THREAD_STACK_INFO</code>，<code>B1</code> 沒開。第 3 節剩下的 <code>fill_init_stack</code> 不檢查溢位：它先把堆疊填滿 <code>0xaa</code>，之後就能量出堆疊用了多少。它要 <code>CONFIG_INIT_STACKS</code>，<code>B1</code> 也沒開。',
     { cite: [[TH, '/* Pre-fill the stack buffer with a known pattern for usage measurement. */'], [TH, 'memset(buf_start, 0xaa, buf_size);'], [TH, 'new_thread->stack_info.start = (uintptr_t)buf_start;']] })
  .p(`所以 <code>B1</code> <b>沒有任何堆疊溢位檢查</b>。再看第 1 節的排列：${r('o-main', 'main 的堆疊')}底部，正好是 ${r('o-idle', 'idle 堆疊')}的頂端。` +
     `main 堆疊的頂端 16 B 已經給了 TLS，所以函式呼叫用超過 1008 B 就會越過底部。第一個被蓋掉的就是 idle 的 ${r('o-tls', 'TLS 區')}，接著是 idle 的 ${r('o-frame', '初始 frame')}。`)
  .fig({
    type: 'memory', id: 'ovf', title: 'main 堆疊溢位時，往下會蓋到 idle 的頂端',
    regions: [
      { id: 'o-irq', label: '中斷堆疊', w: 3, cls: 'dim' },
      { id: 'o-idle', label: 'idle 堆疊（空的部分）', sub: '208 B', w: 6, cls: 'free' },
      { id: 'o-frame', label: 'idle 初始 frame', sub: '32 B', w: 4, cls: 'bad' },
      { id: 'o-tls', label: 'idle TLS', sub: '16 B', w: 3, cls: 'bad' },
      { id: 'o-main', label: 'z_main_stack', sub: '1024 B', w: 8, cls: 'data' },
    ],
    caption: 'main 的堆疊往左（低位址）長；idle 還沒跑過，它的初始 frame 一直躺在堆疊頂端，等第一次被換上。main 溢位時，先壞的是 idle 的 TLS，再來就是這塊 frame。',
  })
  .p('這會造成什麼後果？我們在 GDB 裡模擬一次：停在 <code>main</code>，只把 idle 初始 frame 裡 pc 那一格（原本是 <code>z_thread_entry</code> 的位址）改成 0，再繼續執行。')
  .aside('<code>main()</code> 照常印出 Hello World 並返回，CPU 換到 idle，從位址 0 開始執行。位址 0 放的是向量表，不是程式，CPU 卻把它當成指令一路往下跑，又跑進緊接在後面的 <code>main()</code>。所以 Hello World 會印第二次，接著 QEMU 輸出：<br>' +
     '<code>***** USAGE FAULT *****</code>、<code>Illegal use of the EPSR</code>、<code>Faulting instruction address (r15/pc): 0x00000000</code>、<code>Current thread: 0x20000050</code>、<code>Halting system</code>。<br>' +
     '錯誤發生在第二次的 <code>main()</code> 返回時。<code>EPSR</code> 是 <code>xPSR</code> 的一部分，裡面有一個位元記錄 CPU 是否在 Thumb 模式，Cortex-M 只能在這個模式執行。idle 的 frame 裡 <code>lr</code> 是 0，所以 <code>main()</code> 返回時跳到 0。返回位址的最低位元是 0，會清掉 Thumb 位元，CPU 就報錯。換到 idle 的那一刻沒有出錯，是因為 Thumb 位元取自 frame 裡的 <code>xPSR</code>，那一格沒有被改。<br>' +
     'GDB 停在 <code>z_arm_fault</code> 時，讀錯誤狀態暫存器 <code>CFSR</code>（Configurable Fault Status Register，<code>p/x *(unsigned int*)0xE000ED28</code>）→ <code>0x20000</code>。', { kind: 'note', title: 'GDB 實測' })
  .conclude('B1 沒有任何堆疊溢位檢查；main 溢位會先蓋掉 idle 的 TLS 和初始 frame，等到換上 idle 之後才出錯。',
    { proof: 'idle 初始 frame 從 <code>0x20000c28</code> 開始，pc 那一格在 <code>0x20000c40</code>，原值 <code>0x15c</code>；idle TLS 從 <code>0x20000c48</code> 開始。改掉 <code>0x20000c40</code> 這個字，換上 idle 之後觸發 UsageFault（CFSR=<code>0x20000</code>），<code>Current thread: 0x20000050</code>（idle），系統停止' })

  .verify('<p>在 QEMU 用 GDB 讀值，對照本回的完成狀態：</p>' +
    '<ol><li><code>nm -S</code>：<code>z_main_stack</code> <code>0x20000c58</code> 大小 1024、<code>z_idle_stacks</code> <code>0x20000b58</code> 大小 256，兩者都是 8 的倍數；<code>info symbol</code> 顯示在 <code>noinit</code>。</li>' +
    '<li>物件大小等於 Kconfig 的堆疊大小，沒有保留區（<code>MPU_GUARD_ALIGN_AND_SIZE</code> = 0）。</li>' +
    '<li><code>z_setup_new_thread</code> 回傳 <code>0x20001048</code>；<code>z_main_thread.tls</code> = <code>0x2000104c</code>；<code>x/wx 0x20001054</code> = <code>0x200000d0</code>（<code>z_tls_current</code>）。</li>' +
    '<li><code>.config</code> 沒有 <code>MPU_STACK_GUARD</code>、<code>STACK_SENTINEL</code>、<code>THREAD_STACK_INFO</code>、<code>INIT_STACKS</code>。</li>' +
    '<li><code>0x20000b58</code> + 256 = <code>0x20000c58</code>：idle 堆疊頂端緊貼 main 堆疊底部；改掉 idle frame 的一個字，換上 idle 之後就會出錯。</li></ol>' +
    '<p><b>每個執行緒都有一塊大小固定、位置已知的堆疊；B1 沒有替它設任何護欄。</b></p>')
  .next('身分、狀態、堆疊都準備好了。現在回到 <code>B1</code> 唯一的一次換人：<code>main()</code> 返回之後，main 執行緒要結束自己，CPU 要交給 idle。' +
        '下一回從 <code>k_thread_abort</code> 開始，看核心怎麼選出 idle，又為什麼不直接跳過去，而是把工作交給 PendSV。')
  .emit();
