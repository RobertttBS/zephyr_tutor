// 第 1 回：給每個執行緒一個能比大小的優先級
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-sync/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const K = 'zephyr/include/zephyr/kernel.h';
const TH = 'zephyr/include/zephyr/kernel/thread.h';
const KS = 'zephyr/include/zephyr/kernel_structs.h';
const KT = 'zephyr/kernel/include/kthread.h';
const KSCH = 'zephyr/kernel/include/ksched.h';
const SCH = 'zephyr/kernel/scheduler.c';
const KC = 'zephyr/kernel/Kconfig';
const APP = 'zephyr/samples/synchronization/src/main.c';

P.chapter({ series: __dirname + '/series.json', n: 1 })
  .recall('上一章（Ch4）說到，一次換人分兩半：C 程式先把下一個要跑的執行緒寫進 <code>_kernel.ready_q.cache</code>，PendSV 再照著這一格搬暫存器。' +
          '當時 <code>B1</code> 只有 main 和 idle，「下一個是誰」幾乎不用想。這一章換成有三個執行緒的 <code>B7</code>，認真回答這個問題。第一步：執行緒之間要能比大小。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓兩個執行緒能比大小', {
    goal: '每個執行緒身上有一個整數，核心只要比較兩個整數，就知道誰比較重要。',
    problem: '<code>B7</code> 有 main、thread_a、thread_b、idle 四個執行緒。排程器每次挑人，都要回答「這兩個誰先」。' +
      '最省事的做法是給每個執行緒一個數字，再規定數字怎麼比。問題是：數字的範圍多大？大的重要還是小的重要？' })
  .p('數字存在 <code>struct k_thread</code> 的 <code>base.prio</code>（Ch4 第 1 回看過 base 這一段）。比較的規則只有一行：')
  .code({
    file: KSCH, fn: 'static inline bool z_is_prio1_higher_than_prio2(int prio1, int prio2)',
    focus: { lt: { has: 'return prio1 < prio2;', refs: ['n-hi'] } },
  })
  .p(`${r('n-hi', '<b>數字越小，優先級越高</b>')}。範圍的兩端在 <code>kernel.h</code> 定義：`)
  .code({
    file: K, fn: '#define K_HIGHEST_THREAD_PRIO (-CONFIG_NUM_COOP_PRIORITIES)', end: '#define K_IDLE_PRIO K_LOWEST_THREAD_PRIO',
    focus: {
      hi:   { has: '#define K_HIGHEST_THREAD_PRIO (-CONFIG_NUM_COOP_PRIORITIES)', refs: ['n-m16'] },
      lo:   { has: '#define K_LOWEST_THREAD_PRIO CONFIG_NUM_PREEMPT_PRIORITIES', refs: ['n-15'] },
      idle: { has: '#define K_IDLE_PRIO K_LOWEST_THREAD_PRIO', refs: ['n-15'] },
    },
  })
  .p(`<code>B7</code> 的 <code>CONFIG_NUM_COOP_PRIORITIES=16</code>、<code>CONFIG_NUM_PREEMPT_PRIORITIES=15</code>（都是 Kconfig 預設值），所以最高是 ${r('n-m16', '-16')}，最低是 ${r('n-15', '15')}，一共 32 個值。` +
     '最低的 15 保留給 idle；應用程式的執行緒只能用 -16 到 14。',
     { cite: [KSCH, '(prio) <= K_LOWEST_APPLICATION_THREAD_PRIO))'] })
  .p('這是<b>執行緒優先級</b>，只用來比較執行緒。中斷有自己的一套中斷優先級，由硬體比較（Ch3 第 2 回），兩者不能互比：最重要的執行緒，也會被沒擋住的中斷打斷。')
  .fig({
    type: 'memory', id: 'line', title: 'B7 的優先級數線（左邊最重要）',
    regions: [
      { id: 'n-m16', label: '-16', sub: '最高', w: 3, cls: 'hot' },
      { id: 'n-coop', label: '-15 … -1', sub: '', w: 8, cls: 'meta' },
      { id: 'n-0', label: '0', sub: 'main', w: 3, cls: 'data' },
      { id: 'n-mid', label: '1 … 6', sub: '', w: 5, cls: 'free' },
      { id: 'n-7', label: '7', sub: 'thread_a · thread_b', w: 6, cls: 'data' },
      { id: 'n-hi2', label: '8 … 14', sub: '', w: 5, cls: 'free' },
      { id: 'n-15', label: '15', sub: 'idle', w: 3, cls: 'info' },
    ],
    spans: [ { id: 'n-hi', label: '← 越往左，數字越小，越重要', from: 'n-m16', to: 'n-15', side: 'bottom' } ],
    caption: '同一個數字可以有好幾個執行緒（thread_a 和 thread_b 都是 7）；比數字分不出先後時，誰先排隊誰先跑（第 4 回）。',
  })
  .conclude('每個執行緒的 base.prio 是一個 -16 到 15 的整數，數字越小越重要；B7 的四個執行緒分別是 0、7、7、15。',
    { proof: '停在 <code>main</code>：<code>p z_main_thread.base.prio</code> → <code>0</code>；<code>_k_thread_obj_thread_b.base.prio</code> → <code>7</code>；<code>z_idle_threads[0].base.prio</code> → <code>15</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('把優先級分成可以被搶和不能被搶兩種', {
    goal: '光看優先級的正負號，就知道這個執行緒會不會被別人中途搶走 CPU。',
    problem: '有些工作做到一半被打斷會出問題，例如一段很短、但要一口氣做完的協定處理。這種執行緒希望「我不讓出，就沒人能搶」。' +
      '其他執行緒則希望一有更重要的人出現就讓位。兩種需求要用同一個數字表達，最簡單的辦法是把數線切成兩半。' })
  .code({
    file: K, fn: '#define K_PRIO_COOP(x) (-(CONFIG_NUM_COOP_PRIORITIES - (x)))', end: '#define K_PRIO_PREEMPT(x) (x)',
    skip: [['/**', ' */']],
    focus: {
      coop: { has: '#define K_PRIO_COOP(x) (-(CONFIG_NUM_COOP_PRIORITIES - (x)))', refs: ['h-coop'] },
      pre:  { has: '#define K_PRIO_PREEMPT(x) (x)', refs: ['h-pre'] },
    },
  })
  .p(`${r('h-coop', '<b>負數是 cooperative</b>')}（合作式）：<code>K_PRIO_COOP(0)</code> = -16，<code>K_PRIO_COOP(15)</code> = -1。這種執行緒一旦在跑，只有它自己讓出（睡覺、等東西、<code>k_yield</code>）才會換人。` +
     `${r('h-pre', '<b>0 以上是 preemptible</b>')}（可搶佔）：只要有優先級更高的執行緒變成能跑，它就會被換下。`)
  .p('<code>B7</code> 的三個執行緒都是 preemptible：main 用 <code>CONFIG_MAIN_THREAD_PRIORITY</code> 的預設值 0，thread_a 和 thread_b 用範例裡的 <code>PRIORITY</code> 7。',
     { cite: [[KC, 'default 0', 72], [APP, '#define PRIORITY 7']] })
  .p('這裡說的「搶」只指其他執行緒。<b>中斷仍然會插進來</b>：cooperative 執行緒會先停下，等中斷跑完再繼續。要擋住中斷得用別的方法（Ch7 第 1 回）。',
     { cite: ['zephyr/arch/arm/core/cortex_m/exc_exit.c', 'if (_kernel.ready_q.cache != _kernel.cpus->current) {'] })
  .fig({
    type: 'table', id: 'half', title: '數線的兩半',
    cols: ['範圍', '種類', '更重要的執行緒變成能跑時', 'B7 裡的執行緒'],
    rows: [
      { id: 'h-coop', cells: ['-16 … -1', 'cooperative', '不換人，等它自己讓出', '無'] },
      { id: 'h-pre', cells: ['0 … 14', 'preemptible', '立刻換人', 'main（0）、thread_a、thread_b（7）'], cls: 'hot' },
      { id: 'h-idle', cells: ['15', 'preemptible（只給 idle）', '立刻換人', 'idle'] },
    ],
    caption: '負數區（cooperative）一旦上場就只能主動讓出；0 以上（preemptible）隨時會被數字更小的執行緒搶下。',
  })
  .aside('「cooperative 不會被搶」有一個例外：Meta-IRQ（超優先驅動執行緒：優先級排在數線最左端、專門替中斷做下半部急事的執行緒）可以搶 cooperative 執行緒。<code>B7</code> 的 <code>NUM_METAIRQ_PRIORITIES=0</code>，沒有這種執行緒，第 2 回再說明。', { kind: 'note' })
  .conclude('優先級的正負號決定種類：負數是 cooperative，不會被搶；0 以上是 preemptible；B7 的三個應用執行緒都是 preemptible。',
    { proof: 'GDB：<code>z_main_thread.base.prio</code> → <code>0</code>、<code>thread_b</code> → <code>7</code>，都 ≥ 0；<code>.config</code>：<code>CONFIG_MAIN_THREAD_PRIORITY=0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('用一次比較判斷能不能被搶', {
    goal: '排程器只做一次無號數比較，就知道目前的執行緒能不能被搶。',
    problem: '能不能被搶，不只看優先級的正負。下一節會看到，一個 preemptible 執行緒也可以暫時「鎖住排程器」，在那段時間不被搶。' +
      '如果每次都要分別檢查「優先級是不是負的」和「有沒有上鎖」，就是兩次比較。能不能把兩個條件合成一個數字？' })
  .code({
    file: TH, fn: 'union {', near: 76,
    focus: {
      prio: { has: 'int8_t prio;', near: 82, refs: ['u-prio'] },
      lock: { has: 'uint8_t sched_locked;', near: 83, refs: ['u-lock'] },
      all:  { has: 'uint16_t preempt;', refs: ['u-all'] },
    },
    note: '<code>B7</code>（Cortex-M3）是 little endian（低位元組放在較低的位址，<code>.config</code> 是 <code>CONFIG_LITTLE_ENDIAN=y</code>），編進去的是 <code>#else</code> 分支，所以上面 <code>CONFIG_BIG_ENDIAN</code> 那兩行是灰的。',
  })
  .p(`<code>union</code> 讓三個名字共用同一塊記憶體。${r('u-prio', '<code>prio</code>')} 是低位元組，${r('u-lock', '<code>sched_locked</code>')} 是高位元組，兩個合起來讀就是 16 位元的 ${r('u-all', '<code>preempt</code>')}。` +
     '原始碼的註解說明了這樣排的用意：')
  .p('負數用二補數存放，最高位元一定是 1；所以把 <code>prio</code> 當無號數看，負數（cooperative）一定 ≥ 128，落在 <code>0x80</code>～<code>0xff</code>；<code>sched_locked</code> 只要不是 0，<code>preempt</code> 就至少是 <code>0x0100</code>。' +
     '所以 <b>「<code>preempt</code> ≥ <code>0x80</code>」恰好等於「cooperative 或排程器上鎖」</b>。判斷函式就是一次比較：',
     { cite: [TH, 'non-preemptible if the bundled value is greater than or equal to'] })
  .code({
    file: KT, fn: 'static inline int thread_is_preemptible(const struct k_thread *thread)',
    focus: { cmp: { has: 'return thread->base.preempt <= _PREEMPT_THRESHOLD;', refs: ['u-all'] } },
    note: '<code>_PREEMPT_THRESHOLD</code> = <code>_NON_PREEMPT_THRESHOLD - 1</code> = <code>0x7f</code>（<code>kernel_structs.h</code>）。',
  })
  .fig({
    type: 'struct', id: 'bytes', title: 'preempt 的兩個位元組（GDB x/2xb）',
    structs: [
      { name: 'main', fields: [
        { id: 'u-prio', name: 'prio（低位元組）', type: 'int8_t', val: '0x00', note: '優先級 0' },
        { id: 'u-lock', name: 'sched_locked（高位元組）', type: 'uint8_t', val: '0x00', note: '沒有上鎖' },
        { id: 'u-all', name: 'preempt', type: 'uint16_t', val: '0x0000', note: '≤ 0x7f → 可搶', cls: 'ok' },
      ] },
      { name: 'thread_b', fields: [
        { id: 'b-prio', name: 'prio', type: 'int8_t', val: '0x07' },
        { id: 'b-lock', name: 'sched_locked', type: 'uint8_t', val: '0x00' },
        { id: 'b-all', name: 'preempt', type: 'uint16_t', val: '0x0007', note: '≤ 0x7f → 可搶', cls: 'ok' },
      ] },
    ],
    caption: '位址比 struct k_thread 開頭多 14，就是 base 裡的這個 union。一個 cooperative 執行緒（例如 -16）的 prio 位元組是 0xf0，preempt 會是 0x00f0，超過 0x7f。',
  })
  .aside('<code>CONFIG_BIG_ENDIAN</code> 的機器把兩個欄位對調宣告，目的是讓 <code>sched_locked</code> 在 16 位元值裡仍然是高位元組，比較的意義不變。',
     { kind: 'deep', title: '進階（可跳過）：big endian 為什麼要對調' })
  .conclude('prio 和 sched_locked 共用 16 位元的 preempt，thread_is_preemptible 只比較 preempt ≤ 0x7f；main 是 0x0000、thread_b 是 0x0007，都能被搶。',
    { proof: '<code>x/2xb &amp;z_main_thread.base.preempt</code> → <code>0x00 0x00</code>（@<code>0x2000025e</code>）；<code>x/2xb &amp;_k_thread_obj_thread_b.base.preempt</code> → <code>0x07 0x00</code>（@<code>0x2000006e</code>）' })

  // ── 4 ────────────────────────────────────────────────
  .section('暫時不讓別人搶，又不改優先級', {
    goal: 'preemptible 的執行緒可以在一小段程式裡變成不能被搶，結束後恢復原狀。',
    problem: '一個 preemptible 執行緒有時只需要「這幾行做完之前別換人」。改優先級太重：要動 ready queue，結束時還要記得改回來。' +
      '上一節留下的 <code>sched_locked</code> 位元組就是為這件事準備的。那上鎖時該怎麼改它，才會讓 <code>preempt</code> 超過 <code>0x7f</code>？' })
  .code({
    file: SCH, fn: 'void k_sched_lock(void)',
    focus: { dec: { has: '--_current->base.sched_locked;', refs: ['l-lock'] } },
  })
  .p(`上鎖是把 ${r('l-lock', '<code>sched_locked</code> <b>減 1</b>')}：0 減 1 變成 <code>0xff</code>（無號數會繞回來）。以 main（prio 0）為例，<code>preempt</code> 立刻變成 <code>0xff00</code>，大於 <code>0x7f</code>；thread_b 上鎖時會是 <code>0xff07</code>。` +
     '再上一次鎖就變 <code>0xfe</code>，仍然不是 0，所以可以巢狀上鎖。<code>k_sched_unlock</code> 加 1，回到 0 才算全部解開，然後重新決定要不要換人（第 2 回）。',
     { cite: [SCH, '++_current->base.sched_locked;'] })
  .p('上鎖只改了這一個位元組，沒有關掉中斷。所以它擋得住其他執行緒，擋不住中斷；和中斷共用的資料不能只靠它保護（Ch7）。')
  .fig({
    type: 'struct', id: 'lock', name: 'main 的 base.preempt（GDB call k_sched_lock）',
    fields: [
      { id: 'l-prio', name: 'prio', val: '0 → 0 → 0', note: '優先級完全沒變' },
      { id: 'l-lock', name: 'sched_locked', val: '0 → 255 → 0', note: '上鎖前 → 上鎖後 → 解鎖後', cls: 'hot' },
      { id: 'l-all', name: 'preempt', val: '0x0000 → 0xff00 → 0x0000', note: '0xff00 &gt; 0x7f：不能被搶' },
    ],
    caption: 'k_sched_lock 只改高位元組 sched_locked，不動低位元組 prio，所以上鎖與解鎖都不必搬動 ready queue。',
  })
  .fig({
    type: 'table', id: 'pre5', title: 'preempt 的 5 種狀態，一次比較就分得出來',
    cols: ['狀態', 'sched_locked', 'prio 位元組', 'preempt', '≤ 0x7f？', '來源'],
    rows: [
      { id: 'p5-main', cells: ['main，沒上鎖', '0x00', '0x00（0）', '<code>0x0000</code>', '是 → 可搶', 'GDB'], cls: 'ok' },
      { id: 'p5-b', cells: ['thread_b，沒上鎖', '0x00', '0x07（7）', '<code>0x0007</code>', '是 → 可搶', 'GDB'], cls: 'ok' },
      { id: 'p5-coop', cells: ['cooperative，prio -16（B7 沒有）', '0x00', '0xf0（-16）', '<code>0x00f0</code>', '否 → 不能搶', '推算'] },
      { id: 'l-lock', cells: ['main 上鎖 1 層', '0xff', '0x00（0）', '<code>0xff00</code>', '否 → 不能搶', 'GDB'], cls: 'hot' },
      { id: 'p5-lock2', cells: ['main 上鎖 2 層', '0xfe', '0x00（0）', '<code>0xfe00</code>', '否 → 不能搶', '推算'] },
    ],
    caption: '高位元組是 <code>sched_locked</code>，低位元組是 <code>prio</code>。只要上鎖，或 prio 是負數，<code>preempt</code> 就超過 <code>0x7f</code>。',
  })
  .conclude('k_sched_lock 把 sched_locked 從 0 減成 0xff，main 的 preempt 從 0x0000 變成 0xff00，不能被搶；k_sched_unlock 加回 0，優先級始終沒變。',
    { proof: '停在 <code>main</code>：<code>call k_sched_lock()</code> 後 <code>p/x z_main_thread.base.preempt</code> → <code>0xff00</code>、<code>sched_locked</code> → <code>255</code>、<code>prio</code> → <code>0</code>；<code>call k_sched_unlock()</code> 後 → <code>0x0</code>' })

  .verify('停在 <code>main</code>，用 GDB 讀四個執行緒的 <code>base.prio</code> 和 <code>base.preempt</code>，並在 main 上鎖一次：' +
    '<ol><li>優先級：main <code>0</code>、thread_b <code>7</code>、idle <code>15</code>（thread_a 還沒建立，建立後也是 <code>7</code>）。範圍 -16～15，數字越小越重要。</li>' +
    '<li>三個應用執行緒都 ≥ 0，都是 preemptible。</li>' +
    '<li><code>preempt</code>：main <code>0x0</code>、thread_b <code>0x7</code>、idle <code>0xf</code>，都 ≤ <code>0x7f</code>。</li>' +
    '<li>main 呼叫 <code>k_sched_lock</code> 後 <code>preempt</code> = <code>0xff00</code>，解鎖後回到 <code>0x0</code>。</li></ol>',
    { fig: {
      type: 'table', id: 'vt', title: 'B7 停在 main 時（GDB）',
      cols: ['執行緒', 'prio', 'preempt', '能被搶？'],
      rows: [
        { id: 'v-main', cells: ['main', '0', '<code>0x0000</code>（上鎖時 <code>0xff00</code>）', '能（上鎖時不能）'] },
        { id: 'v-b', cells: ['thread_b', '7', '<code>0x0007</code>', '能'] },
        { id: 'v-idle', cells: ['idle', '15', '<code>0x000f</code>', '能'] },
      ],
    } })
  .next('每個執行緒都有了能比大小的數字，也知道自己能不能被搶。下一回看排程器怎麼用這兩件事：每當有執行緒變成能跑，<code>update_cache</code> 要決定 <code>ready_q.cache</code> 該不該換人。')
  .emit();
