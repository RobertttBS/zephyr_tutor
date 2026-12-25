// 第 5 回：查權限，然後放行或中止
const { P, r, F, SER } = require('./common');

P.chapter({ series: SER, n: 5 })
  .recall('上回說到，<code>k_object_find</code> 用位址查到一筆 <code>struct k_object</code>，裡面有型別、旗標和兩個位元組的 <code>perms</code>。')

  // ── 1 ────────────────────────────────────────────────
  .section('每個物件記下誰可以用它', {
    goal: '看懂權限怎麼儲存、是誰給的。',
    problem: '權限要能回答「這個執行緒可以用這個物件嗎」。反過來想：讓每個物件記一排開關，每個執行緒一個。物件那一端的資料在核心記憶體裡，user thread 改不到。' })
  .p('建置時每個執行緒物件拿到一個編號（B14：alice 是 0，bob 是 1，main 是 2）。<code>perms</code> 的第幾個 bit 是 1，編號那個執行緒就能用這個物件。',
     { cite: [F.GK, 'ko.data = thread_counter'] })
  .code({
    file: F.APP, fn: 'int main(void)', title: 'main 只給 alice 一把鑰匙（節錄）',
    from: 'k_mem_domain_add_thread(&app_domain, &alice_thread);', to: 'k_object_access_grant(&granted_sem, &alice_thread);',
    focus: { g: { has: 'k_object_access_grant(&granted_sem, &alice_thread);', refs: ['b-g'] } },
  })
  .code({
    file: F.UC, fn: 'static void perms_set_index(struct k_object *ko, int index)', title: '給權限就是設一個 bit',
    focus: { s: { has: 'sys_bitfield_set_bit((mem_addr_t)&ko->perms, index);', refs: ['b-g'] } },
  })
  .p('<code>k_object_access_grant</code> 找到物件、查出執行緒的編號，最後就是上面這一行。特權的 main 直接呼叫。user thread 也能把物件交給別人，但核心會先檢查它自己有沒有那個物件的權限。',
     { cite: [F.UH, 'ko = validate_any_object(object);', 58] })
  .fig({
    type: 'table', id: 'bit', title: 'perms 的 bit（GDB，B14）',
    cols: ['物件', 'bit 2 (main)', 'bit 1 (bob)', 'bit 0 (alice)', 'perms'],
    rows: [
      { id: 'b-g', cells: ['granted_sem', '0', '0', '<b>1</b>', '<code>0x0001</code>'], cls: 'ok' },
      { id: 'b-o', cells: ['other_sem', '0', '0', '0', '<code>0x0000</code>'], cls: 'bad' },
      { cells: ['alice_thread', '0', '0', '1', '<code>0x0001</code>'] },
    ],
    caption: '執行緒建立時自動拿到自己的權限。main 不需要任何 bit：特權模式不經過檢查。',
  })
  .conclude('權限是每個物件上的位元圖；main 用 k_object_access_grant 只在 granted_sem 上替 alice 設了 bit 0。',
    { proof: 'GDB：<code>obj[9] addr=0x20000938 perms=0x0001</code>、<code>obj[8] addr=0x20000948 perms=0x0000</code>（<code>verify/ch10-kobj.gdb</code>）', cite: [F.TU, 'k_object_access_grant(thread, thread);'] })

  // ── 2 ────────────────────────────────────────────────
  .section('依序過四道關卡', {
    goal: '知道一個指標要通過哪些條件，才算可以使用。',
    problem: '查到物件還不夠：型別可能不對（拿 mutex 當 semaphore）、呼叫者可能沒有權限、物件可能還沒初始化。' })
  .code({
    file: F.UC, fn: 'int k_object_validate(struct k_object *ko, enum k_objects otype,', title: 'k_object_validate（節錄）',
    skip: [['(otype != K_OBJ_DRIVER_ANY) ||', 'return -EBADF;'], ['} else if (init == _OBJ_INIT_FALSE)', '/* _OBJ_INIT_ANY, we don\'t care']].slice(0, 0),
    from: 'if (unlikely(ko == NULL)) {', to: 'return -EINVAL;',
    focus: {
      n: { has: 'if (unlikely(ko == NULL)) {', refs: ['q-1'] },
      t: { has: 'if (unlikely((otype != K_OBJ_ANY) && (otype != ko->type))) {', refs: ['q-2'] },
      p: { has: 'if (unlikely(thread_perms_test(ko) == 0)) {', refs: ['q-3'] },
      i: { has: 'if (unlikely((ko->flags & K_OBJ_FLAG_INITIALIZED) == 0U)) {', refs: ['q-4'] },
    },
  })
  .code({
    file: F.UC, fn: 'static int perms_test_index(struct k_object *ko, int index)', title: '權限那一關怎麼判斷',
    focus: {
      pub: { has: 'if ((ko->flags & K_OBJ_FLAG_PUBLIC) != 0U) {' },
      bit: { has: 'return sys_bitfield_test_bit((mem_addr_t)&ko->perms, index);', refs: ['q-3'] },
    },
    note: '<code>index</code> 是目前執行緒的編號。標成公開（<code>PUBLIC</code>）的物件，誰都能用。',
  })
  .fig({
    type: 'table', id: 'q', title: '四道關卡',
    cols: ['順序', '條件', '沒過回傳'],
    rows: [
      { id: 'q-1', cells: ['①', '位址在表裡', '<code>-EBADF</code>'] },
      { id: 'q-2', cells: ['②', '型別符合', '<code>-EBADF</code>'] },
      { id: 'q-3', cells: ['③', '有權限', '<code>-EPERM</code>（-1）'], cls: 'hot' },
      { id: 'q-4', cells: ['④', '已初始化', '<code>-EINVAL</code>'] },
    ],
    caption: '全部通過回傳 0。錯誤代碼的意思分別是：不是這種物件、沒有權限、還沒初始化。',
  })
  .conclude('k_object_validate 依序檢查存在、型別、權限、初始化；alice 對 granted_sem 通過，回傳 0。',
    { proof: 'GDB：<code>validate ret=0</code>，接著到 <code>z_impl_k_sem_give</code>（<code>verify/ch10-svc.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('沒過的下場是中止', {
    goal: '看到 alice 用沒權限的 semaphore 時，發生什麼事。',
    problem: 'alice 傳了一個自己不該用的物件，代表程式有錯或有惡意。核心不回傳錯誤碼，也不讓它繼續。' })
  .p('alice 先用 <code>k_object_access_check</code> 問過一次。這是專門用來查詢的系統呼叫，沒權限只回傳 -1：')
  .code({
    file: F.APP, fn: 'static void alice_entry(void *p1, void *p2, void *p3)', title: 'alice 的最後兩步（節錄）',
    from: 'printk("alice: access_check(other_sem)=%d\\n"', to: 'printk("alice: still alive\\n");',
    focus: {
      a: { has: 'printk("alice: access_check(other_sem)=%d\\n"', refs: ['o-c'] },
      g: { has: 'k_sem_give(&other_sem);', refs: ['o-g'] },
    },
  })
  .p('真的去用，<code>z_vrfy</code> 裡的 <code>K_OOPS</code> 就生效：',
     { cite: [F.SH, 'arch_syscall_oops(_current->syscall_frame); \\'] })
  .code({
    file: 'zephyr/arch/arm/core/fatal.c', fn: 'FUNC_NORETURN void arch_syscall_oops(void *ssf_ptr)', title: '變成一個 Kernel oops',
    focus: { z: { has: 'z_arm_fatal_error(K_ERR_KERNEL_OOPS, &oops_esf);', refs: ['o-g'] } },
  })
  .p('中止和函式有沒有回傳值無關。<code>k_sem_take</code> 會回傳 <code>int</code>，沒有權限時也一樣被中止。', { cite: [F.SEM, 'K_OOPS(K_SYSCALL_OBJ(sem, K_OBJ_SEM));', 207] })
  .p('接下來和第 1 回 bob 的路一樣：呼叫範例的處理函式，返回後中止 alice。')
  .fig({
    type: 'table', id: 'o', title: '查詢和使用（B14 輸出）',
    cols: ['呼叫', '結果', 'alice'],
    rows: [
      { id: 'o-c', cells: ['<code>k_object_access_check(&amp;other_sem)</code>', '回傳 <code>-1</code>', '繼續跑'], cls: 'ok' },
      { id: 'o-g', cells: ['<code>k_sem_give(&amp;other_sem)</code>', '<code>ZEPHYR FATAL ERROR 3: Kernel oops</code>', '被中止'], cls: 'bad' },
      { cells: ['<code>k_sem_count_get(&amp;other_sem)</code>（main）', '<code>other count=0</code>', '—'] },
    ],
    caption: '「alice: still alive」沒有印出來。錯誤訊息裡的暫存器值是 0，不是 alice 當時的值。',
  })
  .aside('B14 沒有開 <code>CONFIG_LOG</code>，所以只看到 oops。開了之後，<code>k_object_dump_error</code> 會印出是哪個執行緒、缺哪個物件的權限。（未實測；確認方法：在 <code>prj.conf</code> 加 <code>CONFIG_LOG=y</code> 再執行。）', { title: '進階（可跳過）：想知道為什麼被中止', kind: 'deep' })
  .conclude('沒有權限時，k_sem_give 讓 alice 被中止（reason 3），other_sem 的 count 沒有改變。',
    { proof: 'GDB：<code>deny validate ret=-1</code>、<code>oops handler: reason=3 current_is_alice=1 other_count=0</code>（<code>verify/ch10-deny.gdb</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('原路退回非特權', {
    goal: '通過檢查的那次呼叫，做完後讓 alice 回到原本的堆疊和身分。',
    problem: '第一次的 <code>k_sem_give(&amp;granted_sem)</code> 通過了。現在 CPU 在特權模式、用特權堆疊。不復原的話，alice 就白白拿到了特權。' })
  .code({
    file: F.US, fn: 'SECTION_FUNC(TEXT, z_arm_do_syscall)', end: 'z_syscall_exit_race2:',
    title: '處理完：切回 user 堆疊，放下特權（ARMv7-M，節錄）',
    from: 'ldr ip, [sp,#12]', fromNear: 490, to: 'msr CONTROL, ip', toNear: 536,
    skip: [['#if !defined(CONFIG_USE_SWITCH) && defined(CONFIG_BUILTIN_STACK_GUARD)', '#endif', 493, 497], ['#if defined(CONFIG_ARMV6_M_ARMV8_M_BASELINE)', '|| defined(CONFIG_CPU_AARCH32_CORTEX_R)', 500, 519]],
    focus: {
      p: { has: 'msr PSP, ip', near: 491, refs: ['r-p'] },
      n: { has: 'orrs ip, ip, #1', near: 531, refs: ['r-c'] },
      w: { has: 'msr CONTROL, ip', near: 536, refs: ['r-c'] },
    },
  })
  .fig({
    type: 'table', id: 'ret', title: '回到 alice（GDB，B14）',
    cols: ['項目', '核心代做時', '回到 alice 後'],
    rows: [
      { id: 'r-p', cells: ['PSP', '<code>0x20003bf8</code>（特權堆疊）', '<code>0x20002fc8</code>（alice_stack）'], cls: 'ok' },
      { id: 'r-c', cells: ['CONTROL', '<code>0x2</code>', '<code>0x3</code>'], cls: 'ok' },
      { cells: ['granted_sem.count', '0', '1'] },
      { cells: ['syscall_frame', '有值', '<code>NULL</code>'] },
    ],
  })
  .conclude('返回前 PSP 指回 alice 的堆疊、CONTROL bit 0 設回 1；count 已經是 1。',
    { proof: 'GDB：<code>back in user: control=0x3 psp=0x20002fc8 count=1</code>（<code>verify/ch10-svc.gdb</code>）' })

  .verify('<p>整條路（大完結）：回答開頭的問題「user thread 呼叫 <code>k_sem_give</code> 時，核心怎麼檢查權限？」</p>', { fig: {
    type: 'table', id: 'vt', title: '兩次 give，走到哪裡分開',
    cols: ['站', 'granted_sem', 'other_sem'],
    rows: [
      { cells: ['包裝函式', 'svc 3，號碼 84', 'svc 3，號碼 84'] },
      { cells: ['換堆疊、查表呼叫', '相同', '相同'] },
      { cells: ['k_object_find', '查到', '查到'] },
      { cells: ['k_object_validate', '0', '<code>-EPERM</code>'], cls: 'hot' },
      { cells: ['結果', 'count 變 1，返回 user', 'alice 被中止，count 仍 0'] },
    ],
  } })
  .emit();
