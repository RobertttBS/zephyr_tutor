// 第 3 回：舊的 irq_lock 變成全系統一把鎖
const { P, r, APP, IRQH, SMP, KSWAP, KSMP } = require('./lib');
const RST = 'zephyr/doc/kernel/services/smp/smp.rst';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，多核的 <code>k_spin_lock</code> 是「關自己的中斷，再搶鎖裡的 <code>locked</code>」。每份資料可以有自己的鎖。可是舊介面 <code>irq_lock()</code> 沒有參數，呼叫的人以為「關了中斷，全世界就只剩我」。')

  // ── 1 ────────────────────────────────────────────────
  .section('認出多核的上鎖是另一個函式', {
    goal: '知道 irq_lock 在多核 build 裡實際呼叫誰、搶哪一個記號。',
    problem: '<code>irq_lock()</code> 的呼叫端期待「從這裡到解鎖，沒有任何人能跟我同時改資料」。第 2 回看到只關中斷做不到。要保住舊行為，又不能改掉所有呼叫端。' })
  .p('同一個名字，依設定換成不同的東西：')
  .code({
    file: IRQH, fn: 'unsigned int z_smp_global_lock(void);', end: '#define irq_lock() arch_irq_lock()',
    title: 'irq.h：irq_lock 的兩種定義（節錄）',
    focus: { smp: { has: '#define irq_lock() z_smp_global_lock()', refs: ['g-fn'] } },
  })
  .p('多核的版本在 <code>smp.c</code>：')
  .code({
    file: SMP, fn: 'unsigned int z_smp_global_lock(void)',
    focus: {
      irq: { has: 'unsigned int key = arch_irq_lock();', refs: ['g-irq'] },
      chk: { has: 'if (!_current->base.global_lock_count) {', refs: ['g-cnt'] },
      cas: { has: 'while (!atomic_cas(&global_lock, 0, 1)) {', refs: ['g-gl'] },
      inc: { has: '_current->base.global_lock_count++;', refs: ['g-cnt'] },
    },
  })
  .p(`骨架和 <code>k_spin_lock</code> 一樣：${r('g-irq', '關自己的中斷')}，再用 CAS 搶記號。不同的是記號只有一個全域變數 ${r('g-gl', '<code>global_lock</code>')}。整個系統所有呼叫 <code>irq_lock()</code> 的地方都搶同一個，所以它叫<b>全域鎖</b>。`)
  .fig({
    type: 'flow', id: 'g', nodes: [
      { id: 'g-fn', label: 'irq_lock()', sub: '所有呼叫端', kind: 'code', col: 0, row: 0 },
      { id: 'g-irq', label: '關自己的中斷', kind: 'code', col: 0, row: 1 },
      { id: 'g-cnt', label: 'global_lock_count', sub: '自己的層數是 0 才往下搶', kind: 'mem', col: 0, row: 2 },
      { id: 'g-gl', label: 'global_lock', sub: '全系統一個', kind: 'mem', col: 0, row: 3 },
    ],
    edges: [{ from: 'g-fn', to: 'g-irq', kind: 'call' }, { from: 'g-irq', to: 'g-cnt', kind: 'data' }, { from: 'g-cnt', to: 'g-gl', kind: 'data' }],
  })
  .conclude('多核的 irq_lock 是「關自己的中斷 ＋ 搶全系統唯一的 global_lock」，兩個不相干的使用者也會互相等。',
    { proof: '<code>B17</code> 輸出 <code>irq_lock: count=200000</code>；反組譯 <code>add_worker</code> 的第三種鎖法是 <code>bl z_smp_global_lock</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓同一個執行緒可以重複上鎖', {
    goal: '知道巢狀的 irq_lock 為什麼不會自己把自己卡住。',
    problem: '單核的 <code>irq_lock</code> 可以一層包一層（Ch7）。如果多核版本每次都去搶 <code>global_lock</code>，第二層會等一個自己拿著的鎖，永遠等不到。' })
  .p(`上面那段的解法是${r('n-cnt', '每個執行緒記一個層數')} <code>global_lock_count</code>：是 0 才去搶，之後只加 1。解鎖反過來：`)
  .code({
    file: SMP, fn: 'void z_smp_global_unlock(unsigned int key)',
    focus: {
      dec: { has: '_current->base.global_lock_count--;', refs: ['n-cnt'] },
      clr: { has: '(void)atomic_clear(&global_lock);', refs: ['n-gl'] },
      irq: { has: 'arch_irq_unlock(key);', refs: ['n-irq'] },
    },
  })
  .fig({
    type: 'table', id: 'nest', title: '兩層上鎖時的值（依上面兩段程式）',
    cols: ['動作', 'global_lock_count', 'global_lock', '中斷遮罩'],
    rows: [
      { cells: ['開始', '0', '0', '開'] },
      { id: 'n-cnt', cells: ['外層 <code>irq_lock</code>', '1', '1', '關'], cls: 'hot' },
      { cells: ['內層 <code>irq_lock</code>', '2', '1', '關'] },
      { id: 'n-irq', cells: ['內層 <code>irq_unlock</code>', '1', '1', '關（寫回舊值）'] },
      { id: 'n-gl', cells: ['外層 <code>irq_unlock</code>', '0', '<b>0</b>', '開'] },
    ],
    caption: '只有層數回到 0 的那一次解鎖，才會清掉全域鎖。',
  })
  .conclude('層數記在執行緒上，只有最外層真的搶和放 global_lock。',
    { proof: '原始碼：<code>z_smp_global_lock</code> 只在 <code>global_lock_count == 0</code> 時 CAS；<code>z_smp_global_unlock</code> 減到 0 才 <code>atomic_clear</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('看清楚睡覺時鎖有沒有放開', {
    goal: '知道拿著 irq_lock 換人時，全域鎖會怎樣。',
    problem: '單核時，拿著 <code>irq_lock</code> 去睡覺，換上來的執行緒有自己的中斷狀態，中斷照樣打開。多核多了一個全域變數：如果睡著的人沒放 <code>global_lock</code>，其他 CPU 的 <code>irq_lock</code> 就要一直等到它睡醒。' })
  .p('官方文件寫的是換人時會放開、換回來時再拿：',
    { cite: [RST, 'that it is released on context switch,'] })
  .p('放鎖的函式確實存在：')
  .code({
    file: SMP, fn: 'void z_smp_release_global_lock(struct k_thread *thread)',
    focus: { c: { has: 'if (!thread->base.global_lock_count) {', refs: ['w-rel'] } },
    note: '參數是「即將換上來」的執行緒：它自己沒拿全域鎖，才把鎖清掉。',
  })
  .p('要看誰呼叫它。只有換人前的準備函式，而且要帶 <code>release_global_lock=true</code>：')
  .code({
    file: KSMP, fn: 'static inline void z_smp_swap_prepare(struct k_thread *new_thread, bool release_global_lock)', near: 129,
    focus: { rel: { has: 'z_smp_release_global_lock(new_thread);', refs: ['w-rel'] } },
  })
  .p('這個布林值由換人的入口決定：')
  .code({
    file: KSWAP, fn: 'static ALWAYS_INLINE int do_swap(unsigned int key,', from: 'return is_spinlock ? z_swap_switch(key) : z_swap_switch_irqlock(key);',
    to: 'return is_spinlock ? z_swap_switch(key) : z_swap_switch_irqlock(key);',
    title: 'do_swap 的最後一行',
    focus: { pick: { has: 'return is_spinlock ? z_swap_switch(key) : z_swap_switch_irqlock(key);', refs: ['w-spin', 'w-irq'] } },
  })
  .p(`${r('w-irq', '只有 <code>z_swap_irqlock</code> 這條路')}會放全域鎖。${r('w-spin', '帶 spinlock 換人的路')}不放。<code>k_msleep</code> 走的是哪一條？它先拿排程器的 spinlock，再呼叫 <code>z_swap_locked</code>，所以屬於帶 spinlock 的那條，<b>不放</b>。`,
    { cite: [['zephyr/kernel/sleep.c', '(void)z_swap_locked(key);'], [KSWAP, 'return z_swap(&_sched_spinlock, key);'], ['zephyr/kernel/sched.c', 'return swap_switch(key, true);']] })
  .fig({
    type: 'table', id: 'path', title: '兩條換人路徑',
    cols: ['入口與例子', '放 global_lock？'],
    rows: [
      { id: 'w-spin', cells: ['<code>z_swap</code><br><code>k_msleep</code>、<code>k_sem_take</code>、<code>k_yield</code>', '<b>不放</b>'], cls: 'hot' },
      { id: 'w-irq', cells: ['<code>z_swap_irqlock</code><br><code>k_thread_priority_set</code>（第 4 節）', '新執行緒沒拿就清掉'] },
      { id: 'w-rel', cells: ['<code>z_smp_release_global_lock</code>', '只由第二條路呼叫'], cls: 'dim' },
    ],
  })
  .p('實際量一次。<code>B17</code> 的 <code>sleeper</code>（CPU0）拿著 <code>irq_lock</code> 呼叫 <code>k_msleep(50)</code>，<code>other</code>（CPU1）在這期間呼叫 <code>irq_lock</code>：')
  .code({
    file: APP, fn: 'static void sleeper_entry(void *p1, void *p2, void *p3)',
    focus: { l: { has: 'unsigned int key = irq_lock();' }, s: { has: 'k_msleep(50);' }, chk: { has: 'other_got_lock_during_sleep = other_got_lock;' } },
  })
  .code({
    file: APP, fn: 'static void other_entry(void *p1, void *p2, void *p3)',
    focus: { l: { has: 'unsigned int key = irq_lock();' } },
  })
  .aside('這和「換人時會放開」的文件敘述不同。<code>irq.h</code> 對 <code>irq_lock</code> 的註解另外寫著「Holding the interrupt lock when a context switch occurs is illegal」。照註解寫程式就不會遇到這一節的情況：<b>拿著 <code>irq_lock</code> 時不要呼叫任何可能睡覺的函式</b>。第 4 節是另一種情況，持有者照規矩寫也擋不住。',
    { kind: 'warn', title: '文件和這個版本的原始碼不一致' })
  .conclude('在這個版本，拿著 irq_lock 呼叫 k_msleep，這次換人不放 global_lock；B17 的另一個 CPU 原地等到它解鎖。',
    { proof: 'GDB：換下 <code>sleeper</code> 時 <code>global_lock=1</code>；CPU1 再走 3000 條指令仍在 <code>z_smp_global_lock</code>。序列埠 <code>global_sleep: other_got_lock=0 count_after_wake=1</code>', cite: [IRQH, '"Holding the interrupt lock" when a context switch occurs is illegal.'] })

  // ── 4 ────────────────────────────────────────────────
  .section('認清放鎖那條路清掉的是誰的鎖', {
    goal: '知道 irq_lock 在多核時，可能在你還沒解鎖時就失效。',
    problem: '上一節的 <code>z_smp_release_global_lock</code> 只看「換上來的執行緒」有沒有拿鎖。它沒有看「現在拿著鎖的是誰」。如果是<b>別人</b>在換人呢？' })
  .p('核心裡會走到這條路的常見入口是 <code>k_thread_priority_set</code>（改優先級）。改完需要重新排程時，它呼叫 <code>z_reschedule_unlocked</code>：')
  .code({
    file: 'zephyr/kernel/include/ksched.h', fn: 'static inline void z_reschedule_unlocked(void)',
    focus: { r: { has: 'z_reschedule_irqlock(arch_irq_lock());', refs: ['r-b'] } },
    note: '它用的是 <code>arch_irq_lock</code>，只關自己的中斷，沒有去拿 <code>global_lock</code>。',
  })
  .p('拿著 <code>irq_lock</code> 的執行緒自己呼叫時，中斷本來就關著，所以不會換人。但是 <code>z_reschedule_irqlock</code> 不換人時會呼叫 <code>irq_unlock</code>，層數因此少 1。如果它只上了一層鎖，層數就回到 0，<code>global_lock</code> 被清成 0。它還沒執行到自己的解鎖那一行，鎖就先沒了。用 GDB 讓拿著鎖的 <code>holder</code> 呼叫一次，<code>global_lock</code> 從 1 變成 0，在 CPU0 執行的仍是 <code>holder</code>（重跑：<code>verify/ch14-run.sh ch14-selfprio</code>）。' +
     '沒拿鎖的執行緒走到同一行時，它的層數本來就是 0，所以不會動這把鎖。',
    { cite: [['zephyr/kernel/sched.c', 'return arch_irq_unlocked(key) && !arch_is_in_isr();'], ['zephyr/kernel/sched.c', 'irq_unlock(key);', 480], [SMP, 'if (_current->base.global_lock_count != 0U) {'], [SMP, '(void)atomic_clear(&global_lock);', 81]] })
  .p('另一個執行緒呼叫，也可能清掉這把鎖。只要它因此換人，而且換上來的執行緒沒拿全域鎖，<code>global_lock</code> 就被清成 0。原本的持有者可能正在臨界區裡執行，它不會收到任何通知，也不會重新搶鎖。',
    { cite: [['zephyr/kernel/thread.c', 'z_reschedule_unlocked();'], [SMP, '(void)atomic_clear(&global_lock);', 90]] })
  .p('<code>B17</code> 量一次。<code>holder</code> 在 CPU0 拿著 <code>irq_lock</code> 忙 50 ms。CPU1 的 <code>changer</code> 把自己的優先級降低，讓 CPU1 換成 <code>intruder</code>：')
  .code({
    file: 'apps/smp/src/release.c', fn: 'static void holder_entry(void *p1, void *p2, void *p3)',
    focus: { l: { has: 'unsigned int key = irq_lock();' }, chk: { has: 'got_lock_inside = intruder_got_lock;' } },
  })
  .code({
    file: 'apps/smp/src/release.c', fn: 'static void changer_entry(void *p1, void *p2, void *p3)',
    focus: { s: { has: 'k_thread_priority_set(k_current_get(), 7);' } },
  })
  .fig({
    type: 'table', id: 'rel', title: 'holder 還在臨界區時',
    cols: ['步驟', 'CPU0', 'CPU1', 'global_lock'],
    rows: [
      { cells: ['1', '<code>holder</code> 上鎖', '<code>changer</code> 等待', '1'] },
      { id: 'r-b', cells: ['2', '<code>holder</code> 還在忙', '<code>changer</code> 改優先級，換成 <code>intruder</code>', '<b>0</b>'], cls: 'bad' },
      { cells: ['3', '<code>holder</code> 還在忙', '<code>intruder</code> 的 <code>irq_lock</code> 成功', '1，接著解鎖回 0'], cls: 'bad' },
    ],
    caption: '兩個執行緒同時在 irq_lock 的臨界區裡。',
  })
  .conclude('別的執行緒走放鎖那條路換人時，會清掉持有者的 global_lock；這個版本的 irq_lock 不能保證多核互斥。',
    { proof: '<code>B17</code> 序列埠 <code>global_release: other_got_lock_inside=1</code>（<code>verify/ch14-app.expected</code>）' })

  // ── 5 ────────────────────────────────────────────────
  .section('避開會讓整個系統停住的寫法', {
    goal: '知道拿著全域鎖睡覺最壞會怎樣，以及改用什麼。',
    problem: '第 3 節只是「別的 CPU 多等一下」。但另一個 CPU 是關著中斷在等的，它連計時器中斷都收不到。如果叫醒 <code>sleeper</code> 需要的正好是那個中斷呢？' })
  .p('這真的會發生。把範例裡兩個執行緒改成一般的可搶占優先級 5（它們就會被<b>時間切片</b>：核心為正在跑的執行緒排一個 20 ms 的計時器），重複執行很多次，偶爾會整台停住。停住時用 GDB 看到：')
  .fig({
    type: 'table', id: 'hang', title: '卡住那一刻的狀態',
    cols: ['位置', '觀察到的值', '意思'],
    rows: [
      { id: 'h-0', cells: ['CPU0', '停在 <code>arch_cpu_idle</code>', '<code>sleeper</code> 睡著，沒人可跑'] },
      { id: 'h-1', cells: ['CPU1', '停在 <code>z_smp_global_lock</code>，中斷關著', '一直等 <code>global_lock</code>'], cls: 'hot' },
      { id: 'h-2', cells: ['計時佇列排頭', '<code>slice_timeout</code>，後面才是 <code>sleeper</code> 的 timeout', '最早到期的是 CPU1 的時間切片'] },
      { id: 'h-3', cells: ['CPU1 的計時器', '已到期（<code>CNTV_CTL_EL0=0x5</code>）', '中斷在等，但 CPU1 不收'], cls: 'bad' },
      { id: 'h-4', cells: ['CPU0 的計時器', '到期時間設在很遠的未來', '沒有東西會叫醒 CPU0'], cls: 'bad' },
    ],
    caption: 'sleeper 等計時器，計時器中斷卡在 CPU1，CPU1 等 sleeper 放鎖。三者互相等。',
  })
  .p('本教材的範例把這兩個執行緒改成<b>合作式優先級</b>（<code>K_PRIO_COOP</code>，數值是負的，不會被時間切片），就能穩定示範「鎖沒放開」而不卡死。這只是示範用的繞法。真正的程式應該改用 <code>k_spinlock</code>（臨界區裡不能睡覺），需要睡覺時用 <code>k_mutex</code>。')
  .fig({
    type: 'table', id: 'pick', title: '多核時選哪一個',
    cols: ['需要', '用', '原因'],
    rows: [
      { cells: ['很短、不睡覺的臨界區', '<code>k_spinlock</code>', '每份資料一把鎖，不相干的不互相等'], cls: 'ok' },
      { cells: ['臨界區裡要睡覺或很長', '<code>k_mutex</code>（Ch8）', '等的人去睡覺，不佔住 CPU'], cls: 'ok' },
      { cells: ['舊程式相容', '<code>irq_lock</code>', '全系統一把鎖，不能跨換人；改優先級時可能被清掉（第 4 節）'], cls: 'dim' },
    ],
  })
  .conclude('拿著全域鎖睡覺不只讓別人多等，還可能讓叫醒它的中斷永遠進不來；新程式用 k_spinlock 或 k_mutex。',
    { proof: '把 <code>sleeper</code>、<code>other</code> 設成優先級 5，4 個 QEMU 平行重複執行，出現永遠不結束的一次；GDB 讀到上表的值（<code>codestory/14-smp/measurements.md</code>）', cite: [RST, 'be using the spinlock API wherever possible.'] })

  .verify('<p>用 <code>B17</code> 對照本回的完成狀態（<code>verify/ch14-global.gdb64</code>）：</p>' +
    '<ol><li>睡覺前：<code>global_lock=1</code>、<code>sleeper</code> 的層數 1。</li>' +
    '<li>換下 <code>sleeper</code> 時：<code>global_lock=1</code>、狀態 <code>0x4</code>（SLEEPING）。</li>' +
    '<li>CPU1 再走 3000 條指令：<code>global_lock=1</code>、<code>other_got_lock=0</code>、人在 <code>z_smp_global_lock</code>。</li>' +
    '<li>序列埠 <code>global_release: other_got_lock_inside=1</code>：別人改優先級換人，鎖被清掉（<code>verify/ch14-app.expected</code>）。</li></ol><p>重跑方法：<code>west build -b qemu_cortex_a53/qemu_cortex_a53/smp &lt;repo&gt;/apps/smp -d build-smp-app</code>（在 <code>~/zephyrproject</code>），再於 repo 根目錄執行 <code>verify/ch14-run.sh ch14-global ch14-app</code>。</p>')
  .next('鎖解決了「同時改資料」。還剩本章的主題：CPU1 上的執行緒叫醒了一個該在 CPU0 上跑的人。CPU0 正忙著跑別的，它怎麼知道？')
  .emit();
