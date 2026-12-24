// 第 1 回：同一顆 CPU，兩種身分
const { P, r, F, SER } = require('./common');

P.chapter({ series: SER, n: 1 })
  // ── 1 ────────────────────────────────────────────────
  .section('看見一次寫入被擋下', {
    goal: '執行範例，看到哪個執行緒做了什麼事之後被中止。',
    problem: '到目前為止，每個執行緒都能讀寫任何位址：一個指標寫錯，就可能改掉排程器的資料，整個系統一起壞。' +
      'Zephyr 可以把一部分執行緒降級成 <b>user thread</b>（用 <code>K_USER</code> 建立），只准它碰分給它的東西。擋住它的硬體叫 <b>MPU</b>（記憶體保護單元，第 2 回細看）。降級之後，原本合法的一行 C 會變成什麼樣子？' })
  .code({
    file: F.APP, fn: 'static void bob_entry(void *p1, void *p2, void *p3)', title: 'bob：直接寫核心的變數',
    focus: { w: { has: 'kernel_secret = 0;', refs: ['o-bob'] } },
  })
  .p('<code>bob_entry</code> 就是普通的 C 函式，<code>kernel_secret</code> 是一個普通的全域變數，原本的值是 42。差別只在建立 bob 的時候，多給了一個選項：')
  .code({
    file: F.APP, fn: 'int main(void)', title: 'main 建立兩個 user thread（節錄）',
    from: 'k_thread_create(&bob_thread, bob_stack', to: 'entry, NULL, NULL, NULL, -1, K_USER, K_FOREVER);', toNear: 74,
    focus: { u: { has: 'entry, NULL, NULL, NULL, -1, K_USER, K_FOREVER);', near: 74 } },
    note: '優先級 -1、<code>K_FOREVER</code>：先建立、不啟動，之後由 <code>k_thread_start</code> 啟動。',
  })
  .p('執行結果（節錄）。<code>fatal:</code> 那幾行是範例自己的處理函式印的，第 3 節會看它。')
  .fig({
    type: 'table', id: 'out', title: 'B14 在 QEMU 上的輸出（節錄）',
    cols: ['輸出', '意思'],
    rows: [
      { id: 'o-al', cells: ['<code>alice: user=1 shared_count=1</code>', 'alice 在 user mode，寫分享變數成功'], cls: 'ok' },
      { id: 'o-bob0', cells: ['<code>bob: writing kernel_secret</code>', 'bob 要寫核心的變數'] },
      { id: 'o-bob', cells: ['<code>***** MPU FAULT *****  Data Access Violation</code><br><code>MMFAR Address: 0x20000868</code>', '硬體擋下這次寫入'], cls: 'bad' },
      { id: 'o-fat', cells: ['<code>fatal: thread=bob reason=19</code>', '核心中止 bob'], cls: 'bad' },
      { id: 'o-sec', cells: ['<code>main: kernel_secret=42</code>', '值沒有被改'], cls: 'ok' },
    ],
    caption: '0x20000868 正是 kernel_secret 的位址。alice 還做了別的事，第 5 回再看。',
  })
  .conclude('bob 寫核心變數時，硬體在寫入發生之前就擋下它：kernel_secret 仍是 42，只有 bob 被中止。',
    { proof: '序列埠輸出 <code>MMFAR Address: 0x20000868</code>、<code>main: kernel_secret=42</code>；GDB：<code>CFSR=0x82 MMFAR=0x20000868 kernel_secret=42 current_is_bob=1</code>（<code>verify/ch10-deny.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓執行緒交出特權', {
    goal: '看懂 user thread 從出生到執行自己的函式之間，多做了哪一步。',
    problem: '硬體要能分辨「現在是誰在執行」。Cortex-M 用一個特殊暫存器 <code>CONTROL</code> 記這件事：' +
      '<b>bit 0（nPRIV）</b>是 1 代表非特權（user mode），bit 1（SPSEL）是 1 代表用 PSP 這一條堆疊指標（CPU 有兩個堆疊指標：執行緒用 PSP，例外處理用 MSP）。' +
      '非特權程式不能自己把 bit 0 改回 0。所以核心只需要在執行 bob 的函式之前，把這個位元設成 1。誰來做、什麼時候做？' })
  .code({
    file: F.TC, fn: 'void arch_new_thread(struct k_thread *thread, k_thread_stack_t *stack,', title: '建立執行緒時，決定第一個要執行的函式',
    from: 'void *entry_wrapper = z_thread_entry;', to: '#endif', toNear: 147, end: 'thread->arch.basepri = 0;',
    focus: {
      k: { has: 'void *entry_wrapper = z_thread_entry;' },
      u: { has: 'entry_wrapper = (void *)arch_user_mode_enter;' },
    },
  })
  .p('一般執行緒第一次上場，直接進 <code>z_thread_entry</code>（它再呼叫你給的函式）。user thread 則先進 <code>arch_user_mode_enter</code>。這時還是特權模式。它呼叫組語函式 <code>z_arm_userspace_enter</code> 完成降級。第 3 回要用的特權堆疊，在建立執行緒時就已經準備好了：',
     { cite: [F.TC, 'setup_priv_stack(thread);'] })
  .code({
    file: F.US, fn: 'SECTION_FUNC(TEXT,z_arm_userspace_enter)', end: 'bx ip',
    title: 'z_arm_userspace_enter：放下特權（節錄）',
    from: 'ldr r1, [r0, #_thread_offset_to_mode]', to: 'msr CONTROL, ip',
    skip: [['#ifdef CONFIG_ARM_PAC_PER_THREAD', 'clrm {r3-r6}']],
    focus: {
      or:  { has: 'orrs ip, ip, #1', refs: ['r-n'] },
      wr:  { has: 'msr CONTROL, ip', refs: ['r-n'] },
      sv:  { has: 'str r1, [r0, #_thread_offset_to_mode]', refs: ['r-mode'] },
    },
  })
  .p('<code>mrs</code> 把特殊暫存器讀到一般暫存器，<code>msr</code> 寫回去。這裡做的事就是 <code>CONTROL |= 1</code>。同時把這個狀態記在執行緒自己的 <code>arch.mode</code>，換人再換回來時，核心才知道要不要再降級。在這之前，同一個函式已經做好兩件事：依 alice／bob 的設定寫好 MPU（下一回），並把堆疊指標換到執行緒自己的堆疊。')
  .fig({
    type: 'struct', id: 'reg', name: 'alice 執行自己的函式時（GDB，B14）',
    fields: [
      { id: 'r-n', name: 'CONTROL bit 0 (nPRIV)', val: '1', note: '非特權：改不回去', cls: 'hot' },
      { id: 'r-s', name: 'CONTROL bit 1 (SPSEL)', val: '1', note: '用 PSP' },
      { id: 'r-mode', name: 'alice_thread.arch.mode', val: '0x1', note: '換人時用它還原 bit 0' },
      { id: 'r-psp', name: 'PSP', val: '0x20002fe8', note: '在 alice_stack（0x20002c00 起的 1024 B）裡' },
    ],
  })
  .aside('換到別的執行緒時，PendSV（換人的例外，Ch4）會讀新執行緒的 <code>arch.mode</code>，改寫 <code>CONTROL</code> 的 bit 0。所以一個 CPU 上可以輪流跑特權和非特權的執行緒。', { title: '進階（可跳過）：換人時怎麼還原', kind: 'deep' })
  .conclude('user thread 在呼叫你的函式之前，先把 CONTROL 的 bit 0 設成 1；之後硬體就用非特權的規則看待它的每一次存取。',
    { proof: 'GDB 停在 <code>alice_entry</code>：<code>control=0x3 mode=0x1</code>（<code>verify/ch10-kobj.gdb</code>）；B3 的 <code>user_function</code> 也是 <code>control=0x3</code>（<code>verify/ch10-b3.gdb</code>）', cite: [F.SW, 'ldr r0, [r2, #_thread_offset_to_mode]'] })

  // ── 3 ────────────────────────────────────────────────
  .section('只中止出錯的那一個', {
    goal: '看懂為什麼 bob 被中止之後，main 還能繼續跑。',
    problem: '硬體擋下寫入後會發出例外。核心接手後要決定：停掉整個系統，還是只丟掉 bob？Zephyr 把這個決定交給一個可以換掉的函式。' })
  .code({
    file: F.APP, fn: 'void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)', title: '範例換掉的處理函式',
    focus: { p: { has: 'printk("fatal: thread=%s reason=%u\\n"', refs: ['c-h'] } },
  })
  .code({
    file: F.FAT, fn: 'void z_fatal_error(unsigned int reason, const struct arch_esf *esf)', title: 'z_fatal_error（節錄）',
    from: 'k_sys_fatal_error_handler(reason, esf);', to: 'k_thread_abort(thread);',
    skip: [['/* If the system fatal error handler returns', '#endif /*CONFIG_ARCH_HAS_NESTED_EXCEPTION_DETECTION */']],
    focus: {
      h: { has: 'k_sys_fatal_error_handler(reason, esf);', refs: ['c-h'] },
      a: { has: 'k_thread_abort(thread);', refs: ['c-a'] },
    },
  })
  .p('<code>z_fatal_error</code> 先呼叫處理函式。<b>函式一返回</b>，核心就中止目前的執行緒。預設的處理函式不返回，而是停住系統；範例改成只印一行就返回。')
  .fig({
    type: 'chain', id: 'chain', items: [
      { id: 'c-hw', fn: 'MPU fault（硬體例外）', depth: 0, cls: 'bad' },
      { id: 'c-f', fn: 'z_fatal_error(19, …)', depth: 1, note: '19 = 資料存取違規' },
      { id: 'c-h', fn: 'k_sys_fatal_error_handler()', depth: 2, note: '印一行，返回' },
      { id: 'c-a', fn: 'k_thread_abort(bob)', depth: 2, cls: 'hot', note: '只丟掉 bob' },
    ],
  })
  .aside('預設版本在 <code>zephyr/kernel/fatal.c</code> 裡標成 <code>__weak</code>：程式裡另外定義同名函式時，連結器用你的版本。它的最後一步是停住系統。實際產品要停機、重開或只中止執行緒，是系統設計的選擇。', { title: '進階（可跳過）：__weak 預設值', kind: 'deep' })
  .conclude('處理函式返回後，核心只中止出錯的執行緒；main 接著印出 kernel_secret 仍是 42。',
    { proof: 'GDB：<code>fault handler: reason=19 kernel_secret=42</code>（<code>verify/ch10-deny.gdb</code>）', cite: [F.FAT, '__weak void k_sys_fatal_error_handler'] })

  .verify('<p>兩個身分的差別，一次看完（B14，QEMU）：</p>', { fig: {
    type: 'table', id: 'vt', title: '同一行寫入，誰做結果不同',
    cols: ['執行者', 'CONTROL bit 0', '寫 kernel_secret'],
    rows: [
      { id: 'v-m', cells: ['main（一般執行緒）', '0：特權', '可以寫'] },
      { id: 'v-b', cells: ['bob（user thread）', '1：非特權', 'MPU fault，bob 被中止'], cls: 'bad' },
    ],
    caption: '實測的是兩件事：bob 的寫入被擋下，main 之後讀到 42。main 只讀過這個變數；「可以寫」是依特權模式的權限推得，沒有實測。',
  } })
  .next('bob 寫不進 kernel_secret，alice 卻寫得進 shared_count。兩個變數都是全域變數，差在哪裡？下一回看硬體的通行清單。')
  .emit();
