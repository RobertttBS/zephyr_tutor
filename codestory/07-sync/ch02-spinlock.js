// 第 2 回：單核上，spinlock 還剩下什麼
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const SEM = 'zephyr/kernel/sem.c';
const SPIN = 'zephyr/include/zephyr/spinlock.h';
const KSPIN = 'zephyr/kernel/include/kspinlock.h';

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，<code>irq_lock()</code> 把 <code>BASEPRI</code> 升到 <code>0x20</code>，擋住一般中斷和換執行緒，並回傳舊值當 key；<code>irq_unlock(key)</code> 寫回舊值，所以可以一層包一層。' +
          '上鎖期間到期的中斷只是晚到，不會消失。')

  // ── 1 ────────────────────────────────────────────────
  .section('看懂核心為什麼要指定是哪一把鎖', {
    goal: '知道 spinlock 比「關中斷」多解決了哪一個問題。',
    problem: '關中斷只影響<b>自己這個 CPU</b>。如果機器有兩個 CPU，CPU 0 關了中斷，CPU 1 還是可以同時改同一個計數。' +
      '所以多核時還需要一個大家都看得到的記號：「這份資料有人在用」。後來的 CPU 看到記號，就在原地一直重試，直到記號消失。這種鎖叫 <b>spinlock</b>（自旋鎖），spin 指的就是原地打轉。' })
  .p('Zephyr 的核心程式要同時能編成單核和多核，所以一律寫成 spinlock 的樣子。以 <code>k_sem_take</code> 開頭為例：')
  .code({
    file: SEM, fn: 'int z_impl_k_sem_take(struct k_sem *sem, k_timeout_t timeout)', title: 'z_impl_k_sem_take（節錄）',
    from: 'struct k_spinlock *lock = sem_spinlock_get(sem);', to: 'goto out;', toNear: 170,
    skip: [['__ASSERT(((arch_is_in_isr() == false) ||', 'K_TIMEOUT_EQ(timeout, K_NO_WAIT)), "");']],
    focus: {
      which: { has: 'struct k_spinlock *lock = sem_spinlock_get(sem);', refs: ['w-l'] },
      lk:    { has: 'k_spinlock_key_t key = k_spin_lock(lock);', refs: ['w-k'] },
      ul:    { has: 'k_spin_unlock(lock, key);', refs: ['w-k'] },
    },
  })
  .p(`跟上一回的 <code>irq_lock</code> 相比，多了一個參數：${r('w-l', '是哪一把鎖')}。鎖住的內容沒有變，還是「看 count、減 1」這一小段；${r('w-k', 'key')} 也還在。`)
  .fig({
    type: 'table', id: 'why', title: 'spinlock 要擋住的兩種人',
    cols: ['誰會來搶', '用什麼擋', '單核時還需要嗎？'],
    rows: [
      { id: 'w-k', cells: ['同一個 CPU 上的中斷、其他執行緒', '關中斷，用 key 記住舊值', '需要'], cls: 'hot' },
      { id: 'w-l', cells: ['其他 CPU', '鎖裡面的記號，看到就原地等', '<b>不需要</b>：沒有其他 CPU'], cls: 'dim' },
    ],
    caption: '第二列的運作方式留到 Ch14。這一回要確認的是：單核時，編譯器真的把它拿掉了嗎？',
  })
  .conclude('spinlock 同時擋兩種人：用關中斷擋自己這個 CPU 上的插隊，用鎖裡的記號擋其他 CPU；單核只需要前者。',
    { proof: '<code>build-lab/zephyr/.config</code> 沒有 <code>CONFIG_SMP</code>；<code>CONFIG_MP_MAX_NUM_CPUS=1</code>', cite: [SPIN, 'Other CPUs'] })

  // ── 2 ────────────────────────────────────────────────
  .section('把用不到的部分編譯掉', {
    goal: '單核的 k_spin_lock 編譯後，和 irq_lock 是同樣的三條指令。',
    problem: '每個核心函式都要上鎖，所以鎖的成本會乘上很多倍。單核用不到「原地等」那一段，我們希望它在編譯時就消失，而不是執行時才判斷要不要跳過。' })
  .code({
    file: SPIN, fn: 'static ALWAYS_INLINE k_spinlock_key_t k_spin_lock(struct k_spinlock *l)',
    skip: [['/* Note that we need to use the underlying', '*/'], ['/*', '*/', 208, 211]],
    focus: {
      irq: { has: 'k.key = arch_irq_lock();', refs: ['a-irq'] },
      pre: { has: 'z_spinlock_validate_pre(l);', refs: ['a-val'] },
      ret: { has: 'return k;' },
    },
  })
  .p(`灰色的部分就是被 <code>#ifdef CONFIG_SMP</code>（多核才成立）拿掉的「原地等」。前後兩個 <code>validate</code> 函式是${r('a-val', '除錯用的檢查')}：開了 <code>CONFIG_SPIN_VALIDATE</code> 才有內容，<code>B10</code> 沒有開，所以是空的。真正剩下來的只有 ${r('a-irq', '<code>arch_irq_lock()</code>')}，就是上一回那個函式。`)
  .p('反組譯 <code>k_sem_take</code> 的開頭，可以直接看到結果：')
  .fig({
    type: 'table', id: 'asm', title: 'z_impl_k_sem_take 開頭的上鎖指令（objdump，B10）',
    cols: ['指令', '對應的 C'],
    rows: [
      { id: 'a-irq', cells: ['<code>mrs r1, BASEPRI</code><br><code>movs r4, #32</code><br><code>msr BASEPRI_MAX, r4</code>', '<code>k_spin_lock(lock)</code>：讀舊門檻、設成 32（0x20）'], cls: 'hot' },
      { id: 'a-cnt', cells: ['<code>ldr r4, [r0, #8]</code>', '<code>sem-&gt;count</code>'] },
      { id: 'a-val', cells: ['（沒有任何指令）', '<code>z_spinlock_validate_pre</code> / <code>post</code>'], cls: 'dim' },
    ],
    caption: '最前面還有一條 push，用來保存暫存器，和上鎖無關，表中略去。上鎖的三條指令之後就開始讀 count。參數 lock 完全沒有被用到，沒有任何指令去讀或寫那把鎖。',
  })
  .conclude('單核的 k_spin_lock 只剩 arch_irq_lock：讀 BASEPRI、設成 0x20，共三條指令，傳進來的鎖完全沒有被讀寫。',
    { proof: '<code>objdump -d --disassemble=z_impl_k_sem_take build-lab/zephyr/zephyr.elf</code>：開頭的 <code>push</code> 之後依序是 <code>mrs r1, BASEPRI</code>、<code>movs r4, #32</code>、<code>msr BASEPRI_MAX, r4</code>、<code>ldr r4, [r0, #8]</code>；<code>.config</code> 沒有 <code>CONFIG_SPIN_VALIDATE</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('量出一把鎖有多大', {
    goal: '確認單核的 struct k_spinlock 沒有任何欄位，大小是 0。',
    problem: '既然沒有人讀寫那把鎖，它裡面應該也不用存東西。可是 <code>sem.c</code> 明明宣告了一個變數 <code>sem_lock</code>，它佔多少記憶體？' })
  .code({
    file: SPIN, fn: 'struct k_spinlock {', title: 'struct k_spinlock',
    skip: [['/**', '*/'], ['/*', '*/', 57, 61], ['/* Stores the thread that holds', '*/'], ['/* Stores the time', '*/'], ['/* Add a dummy field', '*/'], ['/**', '*/', 97, 99]],
    focus: { smp: { has: '#ifdef CONFIG_SMP', refs: ['s-smp'] }, val: { has: '#ifdef CONFIG_SPIN_VALIDATE', refs: ['s-val'] } },
  })
  .p(`${r('s-smp', '多核才有的欄位')}和${r('s-val', '除錯才有的欄位')}全部變灰，結構裡什麼都不剩。GCC 允許 C 的結構沒有成員，這時 <code>sizeof</code> 是 0。變數還是有名字、有位址，但不佔空間。`)
  .p('不佔空間會產生一個有趣的結果。下面三把鎖寫在三個不同的檔案裡，連結器剛好把它們排在一起。大小是 0 的變數不會把下一個往後推，所以三個位址<b>完全相同</b>：')
  .fig({
    type: 'table', id: 'nm', title: '三把不同用途的鎖（nm，B10）',
    cols: ['變數（檔案）', '保護什麼', '大小', '位址'],
    rows: [
      { id: 'k-sched', cells: ['<code>_sched_spinlock</code>（<code>sched.c</code>）', '排程器：ready queue、執行緒狀態', '0 B', '<code>0x2000089d</code>'], cls: 'hot' },
      { id: 'k-sem', cells: ['<code>sem_lock</code>（<code>sem.c</code>）', '所有 semaphore', '0 B', '<code>0x2000089d</code>'], cls: 'hot' },
      { id: 'k-work', cells: ['<code>work_lock</code>（<code>work.c</code>）', 'workqueue（Ch6 第 6 回）', '0 B', '<code>0x2000089d</code>'], cls: 'hot' },
    ],
    caption: '如果鎖裡面真的存了狀態，三個人共用一個位址就會互相覆蓋。這裡沒有問題，因為根本沒有人讀寫。',
  })
  .aside('大小 0 的結構在 C++ 是 1，兩種語言混用時欄位位置會對不上。Zephyr 為此準備了 <code>CONFIG_NONZERO_SPINLOCK_SIZE</code>，會放一個 1 byte 的 <code>dummy</code> 欄位。<code>B10</code> 沒有開。', { kind: 'deep', title: '進階（可跳過）：為什麼有一個叫 dummy 的欄位' })
  .p(`多核或除錯時才會出現的欄位：`)
  .fig({
    type: 'struct', id: 'fields', name: 'struct k_spinlock 可能有的欄位',
    fields: [
      { id: 's-smp', name: 'locked（或 owner、tail）', type: 'atomic_t', val: 'CONFIG_SMP', note: '「有人在用」的記號，B10 沒有', cls: 'dim' },
      { id: 's-val', name: 'thread_cpu', type: 'uintptr_t', val: 'CONFIG_SPIN_VALIDATE', note: '誰拿著鎖，抓錯用，B10 沒有', cls: 'dim' },
    ],
    caption: '所以在單核看到 struct k_spinlock lock; 時，把它當成一個標籤就好：它說明「這段程式在保護哪一份資料」，但不存任何東西。',
  })
  .conclude('B10 的 struct k_spinlock 大小是 0；_sched_spinlock、sem_lock、work_lock 三把鎖甚至在同一個位址。',
    { proof: 'GDB：<code>p sizeof(struct k_spinlock)</code> → <code>0</code>（<code>verify/ch07-lab.gdb</code>）；<code>nm zephyr.elf | grep 2000089d</code> → <code>_sched_spinlock</code>、<code>sem_lock</code>、<code>work_lock</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('學會讀核心裡的四種寫法', {
    goal: '看到核心的上鎖、解鎖寫法時，能立刻說出它在單核做什麼。',
    problem: '後面幾回會一直遇到鎖，而且寫法不只一種。有的在解鎖時不打開中斷，有的看起來上了鎖、其實什麼都沒做。先把它們分清楚，讀第 5、6 回時才不會誤會。' })
  .p('解鎖有兩種。一般的 <code>k_spin_unlock(lock, key)</code> 在單核就是 <code>arch_irq_unlock(key.key)</code>。另一種叫 release：',
     { cite: [SPIN, 'arch_irq_unlock(key.key);', 349] })
  .code({
    file: SPIN, fn: 'static ALWAYS_INLINE void k_spin_release(struct k_spinlock *l)',
    focus: { arg: { has: 'ARG_UNUSED(l);', refs: ['r-rel'] } },
    note: '原始碼註解：Internal function: releases the lock, but leaves local interrupts disabled。',
  })
  .p(`它只放開鎖，<b>不碰中斷</b>。單核沒有鎖可放，所以 ${r('r-rel', '<code>k_spin_release</code>')} 是空的。第 5 回會看到它為什麼重要：中斷必須再關一小段時間。`)
  .p('上鎖也有兩個包裝，都來自 <code>kspinlock.h</code>：')
  .code({
    file: KSPIN, fn: '#if (CONFIG_MP_MAX_NUM_CPUS == 1)', end: '#define Z_SCHED_SPINLOCK K_SPINLOCK(&_sched_spinlock)',
    skip: [['/**', '*/']],
    title: 'kspinlock.h 的兩個巨集',
    focus: {
      none: { has: '#define LOCK_SCHED_SPINLOCK', near: 23, refs: ['r-lss'] },
      z:    { has: '#define Z_SCHED_SPINLOCK K_SPINLOCK(&_sched_spinlock)', refs: ['r-zss'] },
    },
  })
  .p(`<code>K_SPINLOCK(&amp;lock) { … }</code> 的意思是「大括號裡的程式上鎖，執行到結尾時自動解鎖」，用一個只跑一次的 <code>for</code> 做成。${r('r-zss', '<code>Z_SCHED_SPINLOCK</code>')} 就是對排程器的鎖這樣做。` +
     `${r('r-lss', '<code>LOCK_SCHED_SPINLOCK</code>')} 只差一點：單核時展開成<b>空的</b>。註解說明了原因：它只用在外面已經有另一把 spinlock 的地方，那把鎖已經關了中斷，不需要再關一次。`,
     { cite: [KSPIN, 'would degenerate into an IRQ lock). For that degenerate case, this macro'] })
  .p('自動解鎖有一個條件：大括號裡的程式要執行到結尾。中途用 <code>break</code>、<code>goto</code> 或 <code>return</code> 跳出去，就<b>不會解鎖</b>。要提早離開，得用 <code>K_SPINLOCK_BREAK</code>。',
     { cite: [SPIN, 'The code block must execute to its end or be left by calling'] })
  .fig({
    type: 'table', id: 'cheat', title: '核心裡的鎖，在單核等於什麼',
    cols: ['寫法', '單核（B10）做什麼', '多核另外做什麼'],
    rows: [
      { id: 'r-lk', cells: ['<code>key = k_spin_lock(l)</code>', '關中斷，舊門檻放進 key', '等到搶到鎖'] },
      { id: 'r-ul', cells: ['<code>k_spin_unlock(l, key)</code>', '把 key 寫回 BASEPRI', '放開鎖'] },
      { id: 'r-rel', cells: ['<code>k_spin_release(l)</code>', '<b>什麼都不做</b>', '放開鎖，但中斷仍關著'], cls: 'dim' },
      { id: 'r-zss', cells: ['<code>Z_SCHED_SPINLOCK { … }</code>', '進去關中斷，出來還原', '另外搶、放排程器的鎖'] },
      { id: 'r-lss', cells: ['<code>LOCK_SCHED_SPINLOCK { … }</code>', '<b>什麼都不做</b>，依賴外層已經關中斷', '另外搶、放排程器的鎖'], cls: 'dim' },
    ],
    caption: '讀單核程式時的口訣：看到 lock 就是關中斷，看到 release 和 LOCK_SCHED_SPINLOCK 可以當作不存在。',
  })
  .conclude('單核時 k_spin_lock 和 k_spin_unlock 等於關、還原中斷；k_spin_release 和 LOCK_SCHED_SPINLOCK 不產生任何動作。',
    { proof: '<code>objdump --disassemble=z_pend_curr</code>：呼叫 <code>z_add_timeout</code> 之後直接跳到 <code>z_swap_irqlock</code>，中間的 <code>k_spin_release(lock)</code> 沒有產生指令' })

  .verify('<p>用 <code>B10</code> 的 ELF 和 GDB 對照本回的完成狀態：</p>' +
    '<ol><li>鎖的大小：<code>p sizeof(struct k_spinlock)</code> → <code>0</code>。</li>' +
    '<li>三把鎖位址相同：<code>nm</code> 顯示都在 <code>0x2000089d</code>。</li>' +
    '<li>上鎖只剩關中斷：<code>k_sem_take</code> 保存暫存器之後，接著的三條指令就是 <code>arch_irq_lock</code>。</li>' +
    '<li>high 帶著鎖進入 <code>z_pend_curr</code> 時 <code>BASEPRI=0x20</code>，key 是 <code>0x0</code>。</li></ol>')
  .next('關中斷把所有人都擋住，連不相干的 UART 中斷也得等。如果只是不想被「其他執行緒」插隊，有沒有代價比較小的方法？Ch5 看過的 <code>k_sched_lock</code> 就是。下一回用同一個計時器比較它們。')
  .emit();
