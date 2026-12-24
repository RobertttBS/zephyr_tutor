// 第 2 回：關中斷擋不住另一個 CPU
const { P, r, APP, SPIN, KS } = require('./lib');

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，兩個 CPU 各有自己的 <code>_kernel.cpus[]</code> 格子，但記憶體和核心物件是共用的。Ch7 看過單核的 <code>k_spin_lock</code> 只剩「關中斷」三條指令。這一回看多核時它多出了什麼。')

  // ── 1 ────────────────────────────────────────────────
  .section('親眼看到只關中斷會算錯', {
    goal: '確認「關中斷」在兩個 CPU 上保護不了共用變數。',
    problem: '<code>counter++</code> 是三個動作：讀出、加 1、寫回。單核時只要這三步之間不被中斷插隊就安全。現在有兩個 CPU，CPU1 不需要「插隊」，它本來就在同時執行。' })
  .p('<code>B17</code> 建兩個執行緒，用 <code>k_thread_cpu_pin</code> 固定在 CPU0 和 CPU1，各把 <code>counter</code> 加 10 萬次。先只用 <code>arch_irq_lock</code>（只關自己這個 CPU 的中斷）：')
  .code({
    file: APP, fn: 'static void add_worker(void *p1, void *p2, void *p3)',
    to: 'arch_irq_unlock(key);',
    focus: {
      wait: { has: 'while (atomic_get(&arrived) < 2) {', refs: ['l-start'] },
      lk: { has: 'unsigned int key = arch_irq_lock();', refs: ['l-mask'] },
      inc: { has: 'counter++;', refs: ['l-rmw'] },
    },
    title: 'apps/smp：加法的迴圈（節錄第一種鎖法）',
  })
  .p(`開頭的${r('l-start', '等待')}是為了讓兩邊真的同時開始，否則先跑完的那個就沒有對手。${r('l-mask', '<code>arch_irq_lock</code>')} 在 AArch64 是設定 <code>DAIF</code> 裡的中斷遮罩位元，這個位元<b>每個 CPU 各一份</b>。`,
    { cite: ['zephyr/include/zephyr/arch/arm64/lib_helpers.h', '__asm__ volatile ("msr DAIFSet, %0"', 150] })
  .fig({
    type: 'table', id: 'lost', title: '一次加法被蓋掉的時間軸（示意）',
    cols: ['時間', 'CPU0', 'CPU1', 'counter'],
    rows: [
      { id: 'l-start', cells: ['1', '讀到 7', '', '7'] },
      { id: 'l-mask', cells: ['2', '（自己的中斷已關）', '讀到 7（自己的中斷也關著）', '7'] },
      { id: 'l-rmw', cells: ['3', '寫回 8', '', '8'], cls: 'hot' },
      { cells: ['4', '', '寫回 8', '<b>8</b>（應該是 9）'], cls: 'bad' },
    ],
    caption: '兩個 CPU 都遵守了自己的中斷遮罩，仍然少算一次。數字是示意。',
  })
  .conclude('關中斷只管自己這個 CPU；另一個 CPU 同時讀寫同一個變數，加法就會互相蓋掉。',
    { proof: '<code>B17</code> 輸出 <code>local_irq: lost=1</code>（兩邊共加 200000 次，結果少於 200000）' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓兩個 CPU 看得到同一個記號', {
    goal: '只有一個 CPU 能通過鎖，另一個必須等。',
    problem: '需要一個放在共用記憶體的旗標，代表「有人在用」。但「先看旗標是 0，再設成 1」本身又是兩個動作，兩個 CPU 可能同時看到 0。需要硬體保證「檢查和寫入一氣呵成」的指令。' })
  .p('這個指令叫 <b>compare-and-swap</b>（CAS）：「如果這個位置的值是 0，就改成 1，並告訴我成功與否」，整個過程別的 CPU 插不進來。多核 build 的 <code>struct k_spinlock</code> 因此有了欄位：')
  .code({
    file: SPIN, fn: 'struct k_spinlock {', title: 'struct k_spinlock（節錄）',
    to: '#endif /* CONFIG_SMP */',
    skip: [['/**', '*/'], ['/*', '*/', 57, 61]],
    focus: { l: { has: 'atomic_t locked;', refs: ['s-l'] } },
  })
  .p(`灰色的是 <code>CONFIG_TICKET_SPINLOCKS</code> 的另一種做法，<code>B17</code> 沒開。剩下一個 ${r('s-l', '<code>locked</code>')}：0 是沒人用，1 是有人用。上鎖函式比單核多了中間這段：`)
  .code({
    file: SPIN, fn: 'static ALWAYS_INLINE k_spinlock_key_t k_spin_lock(struct k_spinlock *l)',
    skip: [['/* Note that we need to use the underlying', '*/'], ['/*', '*/', 208, 211]],
    focus: {
      irq: { has: 'k.key = arch_irq_lock();', refs: ['s-irq'] },
      cas: { has: 'while (!atomic_cas(&l->locked, 0, 1)) {', refs: ['s-cas'] },
      spin: { has: '} while (atomic_get(&l->locked) != 0);', refs: ['s-spin'] },
    },
  })
  .fig({
    type: 'flow', id: 'lockflow', nodes: [
      { id: 's-irq', label: '關自己的中斷', sub: 'arch_irq_lock', col: 1, row: 0, kind: 'code' },
      { id: 's-cas', label: 'CAS 0 → 1', sub: 'atomic_cas', col: 1, row: 1, kind: 'code' },
      { id: 's-spin', label: '重讀直到變 0', sub: 'atomic_get', col: 0, row: 2, kind: 'note' },
      { id: 's-l', label: 'locked', sub: '共用記憶體', col: 2, row: 1, kind: 'mem' },
      { id: 's-ok', label: '拿到鎖', col: 1, row: 2, kind: 'ok' },
    ],
    edges: [
      { from: 's-irq', to: 's-cas', kind: 'call' },
      { from: 's-cas', to: 's-l', kind: 'data' },
      { from: 's-cas', to: 's-ok', kind: 'pass', label: '成功' },
      { from: 's-cas', to: 's-spin', kind: 'back', label: '失敗', route: 'hv' },
    ],
    caption: '順序固定：先關中斷，再搶記號。「重讀直到變 0」之後回到 CAS 再試一次。',
  })
  .p('為什麼先關中斷？如果拿到鎖之後被自己 CPU 上的中斷打斷，而中斷處理程式也要同一把鎖，它會在原地等一個永遠不會被放開的鎖。',
    { cite: [SPIN, 'the CPU already holds will deadlock.'] })
  .aside('<p><code>atomic_cas</code> 最後是編譯器的 <code>__atomic_compare_exchange_n</code>。在這個 build 它呼叫 <code>__aarch64_cas8_acq_rel</code>：CPU 支援 LSE 指令時用一條 <code>casal</code>，否則用 <code>ldaxr</code>/<code>stlxr</code> 這一對「獨占讀、獨占寫」指令重試。兩種都帶記憶體順序保證，讓鎖裡面的讀寫不會跑到鎖外面。</p>',
    { kind: 'deep', title: '進階（可跳過）：CAS 實際是哪條指令' })
  .conclude('多核的 k_spin_lock ＝ 關自己的中斷，再用 CAS 把 locked 從 0 改成 1；搶不到就一直重試。',
    { proof: '<code>B17</code> 輸出 <code>spinlock: count=200000</code>，和 2 × 100000 完全相同' })

  // ── 3 ────────────────────────────────────────────────
  .section('看清楚等待的 CPU 在做什麼', {
    goal: '確認拿不到鎖的 CPU 是關著中斷原地打轉，不會換去做別的事。',
    problem: '這個 CPU 能不能先去跑別的執行緒，等鎖放開再回來？如果不能，持有鎖的時間就直接變成另一個 CPU 的浪費時間。' })
  .p('用 GDB 做一個可控的實驗（<code>verify/ch14-spin.gdb64</code>）：讓一個 CPU 停在鎖裡面的 <code>counter++</code>，然後只讓<b>另一個</b> CPU 走指令。走了 400 條、再走 200 條取樣，結果如下：')
  .fig({
    type: 'struct', id: 'w', structs: [
      { name: '拿著鎖的 CPU（被 GDB 暫停）', fields: [
        { id: 'h-l', name: 'counter_lock.locked', val: '1' }, { id: 'h-i', name: '中斷遮罩 I', val: '1（關著）' }] },
      { name: '另一個 CPU（走了 600 條指令）', fields: [
        { id: 'w-pc', name: '位置', val: 'arch_spin_relax 迴圈', cls: 'hot' }, { id: 'w-i', name: '中斷遮罩 I', val: '1（關著）' },
        { id: 'w-c', name: 'counter', val: '沒有變' }] },
    ],
    caption: '等的那一邊一直在呼叫 arch_spin_relax 和重讀 locked，沒有進到臨界區。',
  })
  .p('<code>arch_spin_relax</code> 在 AArch64 不是讓 CPU 睡覺。它檢查有沒有別的 CPU 要求這個 CPU 交出浮點暫存器（<code>CONFIG_FPU_SHARING</code>），有就先處理，避免兩邊互相等。因為中斷關著，這種要求不能靠中斷送達，只能在迴圈裡自己查。',
    { cite: [['zephyr/arch/arm64/core/smp.c', '* Make sure there is no pending FPU flush request for this CPU while'], ['zephyr/arch/arm64/core/smp.c', 'void arch_spin_relax(void)']] })
  .aside('這個做法的推論：鎖裡面的程式要短。持有 spinlock 時不能睡覺或換人，原始碼的說明是「Holding a spinlock when a context switch occurs is illegal」。', { kind: 'note', title: '寫程式時的規則' })
  .conclude('拿不到鎖的 CPU 關著中斷在原地重試，直到持有者把 locked 改回 0。',
    { proof: 'GDB：另一個 CPU 走 600 條指令後仍在 <code>arch_spin_relax</code> 迴圈、中斷遮罩是 1、<code>counter</code> 沒變（<code>verify/ch14-spin.expected</code>）', cite: [SPIN, '* Holding a spinlock when a context switch occurs is illegal.'] })

  // ── 4 ────────────────────────────────────────────────
  .section('把鎖放開，認得排程器的那把鎖', {
    goal: '知道解鎖在多核做什麼，以及後面兩回一直出現的 _sched_spinlock 是什麼。',
    problem: '解鎖要做兩件事的反向版本：讓別的 CPU 看到記號消失，再打開自己的中斷。順序不能反。另外，ready queue 是兩個 CPU 共用的，需要一把指定的鎖。' })
  .code({
    file: SPIN, fn: 'static ALWAYS_INLINE void k_spin_unlock(struct k_spinlock *l,', end: 'arch_irq_unlock(key.key);',
    from: '#ifdef CONFIG_SMP',
    skip: [['/* Strictly we', '*/']],
    focus: {
      clr: { has: '(void)atomic_clear(&l->locked);', refs: ['u-1'] },
      irq: { has: 'arch_irq_unlock(key.key);', refs: ['u-2'] },
    },
    title: 'k_spin_unlock 的後半段',
  })
  .p(`先 ${r('u-1', '把 <code>locked</code> 寫回 0')}，等著的 CPU 下一次重讀就看到；再 ${r('u-2', '把中斷遮罩還原成 key')}。<code>k_spin_release</code> 只做第一件事：放鎖但中斷仍關著，換人的路上會用到。`,
    { cite: [SPIN, '/* Internal function: releases the lock, but leaves local interrupts disabled */'] })
  .p('排程器的鎖叫 <code>_sched_spinlock</code>，保護 ready queue 和執行緒狀態。核心用兩個巨集取它：')
  .code({
    file: 'zephyr/kernel/include/kspinlock.h', fn: '#if (CONFIG_MP_MAX_NUM_CPUS == 1)', end: '#define Z_SCHED_SPINLOCK K_SPINLOCK(&_sched_spinlock)',
    skip: [['/**', '*/']], title: 'kspinlock.h 的兩個巨集',
    focus: {
      lss: { has: '#define LOCK_SCHED_SPINLOCK   K_SPINLOCK(&_sched_spinlock)', refs: ['k-a'] },
      z: { has: '#define Z_SCHED_SPINLOCK K_SPINLOCK(&_sched_spinlock)', refs: ['k-b'] },
    },
  })
  .fig({
    type: 'table', id: 'lk', title: '同一行原始碼，單核和多核做的事',
    cols: ['寫法', '單核（Ch7）', 'B17（2 個 CPU）'],
    rows: [
      { id: 'u-1', cells: ['<code>k_spin_lock(l)</code>', '關中斷', '關中斷，再搶 <code>locked</code>'] },
      { id: 'u-2', cells: ['<code>k_spin_unlock(l, key)</code>', '還原中斷', '清 <code>locked</code>，再還原中斷'] },
      { id: 'k-a', cells: ['<code>LOCK_SCHED_SPINLOCK { … }</code>', '什麼都不做', '<b>真的拿</b> <code>_sched_spinlock</code>'], cls: 'hot' },
      { id: 'k-b', cells: ['<code>Z_SCHED_SPINLOCK { … }</code>', '關、還原中斷', '拿 <code>_sched_spinlock</code>'] },
    ],
  })
  .p('<code>LOCK_SCHED_SPINLOCK</code> 在單核是空的，因為外面已經有一把關中斷的鎖。多核時外面那把鎖（例如 semaphore 的鎖）擋不住正在改 ready queue 的另一個 CPU，所以還要再拿排程器的鎖。')
  .conclude('解鎖是先清記號再開中斷；動到 ready queue 或執行緒狀態時，多核一定要拿 _sched_spinlock。',
    { proof: '原始碼：<code>k_spin_unlock</code> 先 <code>atomic_clear(&amp;l-&gt;locked)</code> 再 <code>arch_irq_unlock</code>；第 4 回 GDB 在送出中斷前讀到 <code>_sched_spinlock.locked=1</code>' })

  .verify('<p>三種鎖法的第一、二種對照（<code>B17</code> 序列埠，<code>verify/ch14-app.expected</code>）：</p>' +
    '<ol><li><code>local_irq: lost=1</code>：只關自己的中斷，會漏算。</li>' +
    '<li><code>spinlock: count=200000</code>：<code>k_spinlock</code> 一次都沒漏。</li>' +
    '<li>GDB：持有鎖時 <code>locked=1</code>，另一個 CPU 停在重試迴圈、<code>counter</code> 不動。</li></ol><p>重跑方法：<code>west build -b qemu_cortex_a53/qemu_cortex_a53/smp &lt;repo&gt;/apps/smp -d build-smp-app</code>（在 <code>~/zephyrproject</code>），再於 repo 根目錄執行 <code>verify/ch14-run.sh ch14-app ch14-spin</code>。</p>')
  .next('舊程式和不少 driver 用的是 <code>irq_lock()</code>，它沒有參數說是哪一把鎖。多核時它要怎麼保證「只有我」？下一回發現它是一把全系統共用的鎖，而且有一個容易踩到的坑。')
  .emit();
