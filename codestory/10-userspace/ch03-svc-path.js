// 第 3 回：用一個指令敲核心的門
const { P, r, F, SER } = require('./common');
const SVC = F.SVC;

P.chapter({ series: SER, n: 3 })
  .recall('上回說到，alice 能寫的只有分享變數、libc 資料和自己的堆疊。<code>granted_sem</code> 在 <code>0x20000938</code>，只落在特權才能碰的那一格。可是 alice 呼叫 <code>k_sem_give</code> 成功了。')

  // ── 1 ────────────────────────────────────────────────
  .section('同一個函式名，走兩條路', {
    goal: '讓同一行 k_sem_give，在特權模式直接執行，在 user mode 改成請核心代做。',
    problem: 'alice 自己改不了 semaphore。但你寫程式時，特權執行緒和 user thread 呼叫的是同一個 <code>k_sem_give</code>。分岔點要藏在這個名字裡面。' })
  .p('在標頭檔裡，<code>k_sem_give</code> 前面有一個記號 <code>__syscall</code>。建置腳本看到它，就替這個函式產生一段包裝：',
     { cite: [F.KH, '__syscall void k_sem_give(struct k_sem *sem);'] })
  .code({
    file: F.GEN, fn: 'static inline void k_sem_give(struct k_sem * sem)', title: '建置產生的包裝函式',
    focus: {
      t: { has: 'if (z_syscall_trap()) {', refs: ['p-q'] },
      s: { has: '(void) arch_syscall_invoke1(parm0.x, K_SYSCALL_K_SEM_GIVE);', refs: ['p-u'] },
      i: { has: 'z_impl_k_sem_give(sem);', refs: ['p-k'] },
    },
  })
  .p('<code>z_syscall_trap()</code> 回答「我現在是不是在 user mode」。是，就發系統呼叫；不是，直接呼叫真正的實作 <code>z_impl_k_sem_give</code>。判斷的方法是讀 <code>CONTROL</code> 的 bit 0（在例外處理中一律算特權）。',
     { cite: [F.SC, 'return z_arm_thread_is_in_user_mode();'] })
  .fig({
    type: 'flow', id: 'fork', nodes: [
      { id: 'p-q', label: 'k_sem_give(sem)', sub: '我在 user mode 嗎', kind: 'note', col: 1, row: 0 },
      { id: 'p-u', label: 'svc 3', sub: '是：請核心代做', kind: 'hw', col: 0, row: 1 },
      { id: 'p-k', label: 'z_impl_k_sem_give', sub: '否：直接做', kind: 'code', col: 2, row: 1 },
    ],
    edges: [ { from: 'p-q', to: 'p-u', kind: 'call' }, { from: 'p-q', to: 'p-k', kind: 'call' } ],
    caption: '系統呼叫的路最後也會走到同一個 z_impl，只是先經過檢查。',
  })
  .conclude('k_sem_give 是建置時產生的包裝：特權模式直接呼叫 z_impl，user mode 改發系統呼叫 84 號。',
    { proof: 'B14 的 <code>zephyr/include/generated/zephyr/syscall_list.h</code>：<code>K_SYSCALL_K_SEM_GIVE 84</code>；GDB 在包裝函式裡：<code>control=0x3</code>（<code>verify/ch10-svc.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('帶著號碼發出請求', {
    goal: '把參數和呼叫號碼放進暫存器，觸發一個例外進入特權模式。',
    problem: 'user mode 不能直接跳進核心函式：跳過去之後仍然是非特權，碰不到核心資料。CPU 提供一個指令 <code>svc</code>：執行它會觸發 <b>SVC 例外</b>，CPU 自動進入特權模式，從固定的入口開始執行。入口只有一個，核心要怎麼知道你要什麼？' })
  .code({
    file: F.SC, fn: 'static inline uintptr_t arch_syscall_invoke1(uintptr_t arg1,', title: '一個參數的系統呼叫',
    focus: {
      a: { has: 'register uint32_t ret __asm__("r0") = arg1;', refs: ['x-r0'] },
      c: { has: 'register uint32_t r6 __asm__("r6") = call_id;', refs: ['x-r6'] },
      s: { has: '__asm__ volatile("svc %[svid]\\n"', refs: ['x-svc'] },
    },
  })
  .p('參數放 <code>r0</code>，呼叫號碼放 <code>r6</code>。<code>svc</code> 指令本身帶一個 8 位元的數字，系統呼叫固定用 3。進入例外時，硬體自動把 <code>r0</code>、返回位址等 8 個字壓到 alice 目前的堆疊上。',
     { cite: [F.SC, '#define _SVC_CALL_SYSTEM_CALL'] })
  .code({
    file: SVC, fn: 'SECTION_FUNC(TEXT, z_arm_svc)', end: 'bne .L_oops',
    title: 'SVC 入口：讀出指令裡的數字（ARMv7-M，節錄）',
    from: 'ldr r1, [r0, #24]   /* grab address of PC from stack frame */', to: 'beq .L_do_syscall',
    skip: [['#if defined(CONFIG_ARMV6_M_ARMV8_M_BASELINE)', '#elif defined(CONFIG_ARMV7_M_ARMV8_M_MAINLINE)', 71, 74]],
    focus: {
      pc:  { has: 'ldr r1, [r0, #24]   /* grab address of PC from stack frame */' },
      imm: { has: 'ldrb r1, [r1, #-2]', refs: ['x-svc'] },
      j:   { has: 'beq .L_do_syscall' },
    },
    note: '<code>r0</code> 此時指向壓好的那一疊。第 24 個位元組是返回位址；往回 2 個位元組就是 <code>svc</code> 指令本身，低位元組是它帶的數字。',
  })
  .fig({
    type: 'table', id: 'ex', title: 'alice 呼叫 k_sem_give 時（GDB，B14）',
    cols: ['放在哪', '值', '意思'],
    rows: [
      { id: 'x-r0', cells: ['r0', '<code>0x20000938</code>', 'granted_sem 的位址'] },
      { id: 'x-r6', cells: ['r6', '<code>84</code>', 'K_SYSCALL_K_SEM_GIVE'] },
      { id: 'x-svc', cells: ['svc 的數字', '<code>3</code>', '系統呼叫'] },
      { id: 'x-ip', cells: ['IPSR', '<code>11</code>', '正在處理 SVC 例外'] },
    ],
  })
  .aside('同一個入口也處理其他用途的 <code>svc</code>（例如 2 是主動回報嚴重錯誤）。user thread 發出 3 以外的號碼，核心當作錯誤處理。', { title: '進階（可跳過）：其他 svc 號碼', kind: 'deep' })
  .conclude('svc 3 讓 CPU 進入例外；核心讀指令裡的數字知道這是系統呼叫，號碼在 r6、參數在 r0。',
    { proof: 'GDB 停在 <code>z_arm_svc</code>：<code>ipsr=11 r6=84</code>，壓好的資料裡 <code>r0=0x20000938 pc=0x51c4 svc_imm=3</code>（<code>verify/ch10-svc.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('換到核心專用的堆疊', {
    goal: '核心代做時，區域變數和返回位址都放在 alice 改不到的地方。',
    problem: 'alice 的堆疊是她能寫的。如果核心在上面存返回位址，另一個能寫到它的 user thread 或指標錯誤就能改掉核心的執行流程。所以每個 user thread 另有一塊只有特權能碰的<b>特權堆疊</b>（1024 B）。' })
  .p('SVC 例外結束時，CPU 會從 PSP 指的地方取回那 8 個字。核心利用這一點：在特權堆疊上<b>仿造一份</b>，把返回位址改成 <code>z_arm_do_syscall</code>，再讓 PSP 指過去。')
  .code({
    file: SVC, fn: 'SECTION_FUNC(TEXT, z_arm_svc)', end: 'return from SVC to the modified LR',
    title: '找特權堆疊的頂端（節錄）', from: 'ldr ip, [ip, #_thread_offset_to_priv_stack_start]', to: 'sub ip, r8', toNear: 291,
    skip: [['#ifdef CONFIG_FPU_SHARING', '#else']],
    focus: {
      top: { has: 'add ip, #CONFIG_PRIVILEGED_STACK_SIZE', refs: ['s-top'] },
      sub: { has: 'sub ip, r8', toNear: 291, refs: ['s-new'] },
    },
    note: '<code>ip</code> 是一個暫存器（r12）。8 個位元組用來記原本的 user 堆疊指標和 <code>lr</code>（暫存器，平常放返回位址），32 個位元組放仿造的那一份。',
  })
  .code({
    file: SVC, fn: 'SECTION_FUNC(TEXT, z_arm_svc)', end: 'return from SVC to the modified LR',
    title: '仿造的返回位址指向 z_arm_do_syscall，PSP 切過去（節錄）', from: 'add r8, #4', to: 'msr PSP, ip',
    skip: [['/* basic stack frame is copied', '#endif', 386]],
    focus: {
      ret: { has: 'str r5, [ip, r8]', refs: ['s-new'] },
      pc:  { has: 'str r1, [ip, #_EXC_HW_SAVED_BASIC_SF_RETADDR_OFFSET] /* Execution return to z_arm_do_syscall */', refs: ['s-new'] },
      sw:  { has: 'msr PSP, ip', refs: ['s-new'] },
    },
    note: '<code>r5</code> 此時是 alice 原本的 <code>lr</code>，另存一份，回程用它還原 <code>lr</code>。回到 alice 靠的是另一個值：硬體壓的返回位址（<code>svc</code> 的下一條指令），程式把它放進 <code>r8</code>。',
  })
  .code({
    file: SVC, fn: 'SECTION_FUNC(TEXT, z_arm_svc)', end: 'return from SVC to the modified LR',
    title: '拿掉非特權限制（節錄）', from: 'ldr r1, [r0, #_thread_offset_to_mode]', to: 'msr CONTROL, r2',
    focus: { n: { has: 'bic r2, #1' }, w: { has: 'msr CONTROL, r2' } },
    note: '<code>bic</code> 是「清掉指定位元」。<code>r2</code> 裡是進來時讀到的 <code>CONTROL</code>。',
  })
  .fig({
    type: 'memory', id: 'st', title: 'PSP 換了地方（GDB，B14）',
    regions: [
      { id: 's-ustk', label: 'alice_stack', sub: 'user 可寫', w: 4, cls: 'ok' },
      { id: 's-frame', label: '硬體壓的 8 字', sub: '32 B', w: 3, cls: 'ok' },
      { id: 's-gap', label: '…', w: 1, cls: 'dim' },
      { id: 's-low', label: '特權堆疊', sub: '只有特權可寫', w: 4, cls: 'meta' },
      { id: 's-new', label: '仿造的 8 字', sub: '32 B', w: 3, cls: 'hot' },
      { id: 's-two', label: '2 字', sub: '8 B', w: 2, cls: 'info' },
      { id: 's-top', label: '頂端', sub: '0x20003c00', w: 2, cls: 'dim' },
    ],
    ptrs: [
      { id: 'a', label: '壓完後 PSP 0x20002fa8', at: 's-frame' },
      { id: 'b', label: 'priv_stack_start 0x20003800', at: 's-low' },
      { id: 'c', label: '返回後 PSP 0x20003bf8', at: 's-two', side: 'bottom' },
    ],
    caption: '寬度不按比例。返回時硬體取走仿造的 32 B，PSP 停在最後 8 B（原本的 user 堆疊指標和 <code>lr</code>）上。',
  })
  .conclude('核心在 alice 的特權堆疊上仿造返回資料，清掉 CONTROL bit 0；例外一結束，就在特權模式執行 z_arm_do_syscall。',
    { proof: 'GDB 停在 <code>z_arm_do_syscall</code>：<code>ipsr=0 control=0x2 psp=0x20003bf8 priv_start=0x20003800</code>（<code>verify/ch10-svc.gdb</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('用號碼找到處理函式', {
    goal: '依 84 這個號碼，呼叫 k_sem_give 專屬的處理函式。',
    problem: '現在已經在特權模式、有自己的堆疊。手上只有號碼 84 和一個參數。' })
  .code({
    file: F.US, fn: 'SECTION_FUNC(TEXT, z_arm_do_syscall)', end: 'ldr lr, [sp,#16]',
    title: 'z_arm_do_syscall：查表呼叫（ARMv7-M，節錄）', from: 'push {r4,r5,ip}', to: 'ldr lr, [sp,#16]',
    focus: {
      t: { has: 'ldr ip, =_k_syscall_table', near: 430, refs: ['d-t'] },
      i: { has: 'lsl r6, #2', refs: ['d-t'] },
      c: { has: 'blx ip', near: 436, refs: ['d-h'] },
    },
    note: '<code>lsl r6, #2</code> 是號碼乘 4：表的每一格是一個 4 位元組的函式指標。第 5、6 個參數在 <code>r4</code>、<code>r5</code>，連同 <code>ssf</code>（系統呼叫堆疊資料的位址）壓到堆疊上傳給處理函式。',
  })
  .p('<code>_k_syscall_table</code> 是建置時產生的陣列。第 84 格放的是 <code>z_mrsh_k_sem_give</code>，也是產生的程式：',
     { cite: ['build-user-app/zephyr/include/generated/zephyr/syscall_dispatch.c', '[K_SYSCALL_K_SEM_GIVE] = z_mrsh_k_sem_give,'] })
  .code({
    file: F.MRSH, fn: 'uintptr_t z_mrsh_k_sem_give(uintptr_t arg0', title: '解開參數，交給檢查函式',
    focus: {
      f: { has: '_current->syscall_frame = ssf;' },
      v: { has: 'z_vrfy_k_sem_give(parm0.val);', refs: ['d-v'] },
    },
    note: '<code>mrsh</code> 是 marshalling（打包／解包參數）。<code>syscall_frame</code> 讓出錯時知道是哪一次系統呼叫。',
  })
  .fig({
    type: 'chain', id: 'd', items: [
      { id: 'd-u', fn: 'k_sem_give()  （user mode）', depth: 0 },
      { id: 'd-s', fn: 'z_arm_svc → z_arm_do_syscall', depth: 1, note: '換堆疊、提升權限' },
      { id: 'd-t', fn: '_k_syscall_table[84]', depth: 2 },
      { id: 'd-h', fn: 'z_mrsh_k_sem_give()', depth: 3, note: '解開參數' },
      { id: 'd-v', fn: 'z_vrfy_k_sem_give()', depth: 4, cls: 'hot', note: '下一回：檢查' },
      { id: 'd-i', fn: 'z_impl_k_sem_give()', depth: 4, note: '通過才會到' },
    ],
  })
  .aside('號碼超過表的大小時，<code>z_arm_svc</code> 把它換成 <code>K_SYSCALL_BAD</code>，走同一條路到一個一定中止執行緒的處理函式。所以 user thread 亂給號碼不會跳到表外面。', { title: '進階（可跳過）：號碼亂給會怎樣', kind: 'deep' })
  .p('這個處理函式在 <code>userspace.c</code>，做的事就是呼叫 <code>arch_syscall_oops</code>（第 5 回）。', { cite: [F.UC, 'static uintptr_t handler_bad_syscall'] })
  .conclude('z_arm_do_syscall 用號碼查 _k_syscall_table，呼叫產生的 z_mrsh_k_sem_give，參數原封不動是 0x20000938。',
    { proof: 'GDB 停在 <code>z_mrsh_k_sem_give</code>：<code>arg0=0x20000938</code>（<code>verify/ch10-svc.gdb</code>）' })

  .verify('<p>一次系統呼叫中，三個狀態怎麼變（GDB，B14）：</p>', { fig: {
    type: 'table', id: 'vt', title: 'CONTROL、PSP、IPSR',
    cols: ['停在', 'CONTROL', 'PSP', 'IPSR'],
    rows: [
      { cells: ['包裝函式（user）', '<code>0x3</code>', '<code>0x20002fd8</code>（alice_stack）', '0'] },
      { cells: ['z_arm_svc', '<code>0x1</code>', '<code>0x20002fa8</code>（alice_stack）', '11'], cls: 'meta' },
      { cells: ['z_arm_do_syscall', '<code>0x2</code>：特權', '<code>0x20003bf8</code>（特權堆疊）', '0'], cls: 'hot' },
    ],
    caption: '第二列 CONTROL 的 bit 1 是 0：例外處理中 CPU 本來就用另一條堆疊指標 MSP，PSP 只是還指著 alice 壓好資料的位置。',
  } })
  .next('參數到了 <code>z_vrfy_k_sem_give</code>，它只是一個數字 <code>0x20000938</code>。alice 可以隨便填任何數字。核心怎麼知道那裡真的是一個 semaphore？')
  .emit();
