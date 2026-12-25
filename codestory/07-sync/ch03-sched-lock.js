// 第 3 回：只擋其他執行緒，不擋中斷
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build-lab/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const APP = 'apps/lab/src/main.c';
const SCHR = 'zephyr/kernel/scheduler.c';
const K = 'zephyr/include/zephyr/kernel.h';
const TO = 'zephyr/kernel/timeout.c';

P.chapter({ series: __dirname + '/series.json', n: 3 })
  .recall('上回說到，核心用 <code>k_spin_lock</code> 上鎖；單核時它只剩下關中斷，<code>struct k_spinlock</code> 的大小是 0。關中斷很有效，但它一次擋住所有人：不相干的中斷也得等。')

  // ── 1 ────────────────────────────────────────────────
  .section('只把「換執行緒」關掉', {
    goal: '用一個 byte 告訴排程器「先別換掉我」，中斷維持打開。',
    problem: '假設 main 要連續更新一張表，要花 5 ms，而這張表只有執行緒會用，ISR 不會碰。用 <code>irq_lock</code> 的話，5 ms 內所有中斷都進不來，UART 可能因此漏收字元。' +
      '我們真正想擋的只有「別的執行緒」。Ch5 第 1 回看過一個現成的位置：<code>base.sched_locked</code>，只要不是 0，<code>preempt</code> 就會大於 <code>0x7f</code>，排程器便不會換掉目前的執行緒。' })
  .code({
    file: SCHR, fn: 'void k_sched_lock(void)',
    focus: {
      z:   { has: 'Z_SCHED_SPINLOCK {', refs: ['s-irq'] },
      dec: { has: '--_current->base.sched_locked;', refs: ['s-lk'] },
    },
  })
  .p(`真正做事的只有 ${r('s-lk', '減 1')} 那一行：0 減 1 變成 <code>0xff</code>。外面包了上一回的 ${r('s-irq', '<code>Z_SCHED_SPINLOCK</code>')}，所以中斷確實關了一下，但只關「改這個 byte」的幾條指令。函式返回時中斷已經恢復。`)
  .fig({
    type: 'table', id: 'span', title: '更新一張表的 5 ms 裡，誰被擋住',
    cols: ['做法', '中斷關多久', '排程器停多久'],
    rows: [
      { id: 's-full', cells: ['<code>irq_lock()</code> … <code>irq_unlock()</code>', '整段 5 ms', '整段 5 ms'], cls: 'bad' },
      { id: 's-irq', cells: ['<code>k_sched_lock()</code> … <code>k_sched_unlock()</code>', '只有頭尾各一小段：上鎖約十條指令，解鎖要重新選人，約幾十條', '整段 5 ms'], cls: 'ok' },
    ],
    caption: '兩種做法都能阻止換執行緒。差別在中斷要不要一起等。',
  })
  .fig({
    type: 'struct', id: 'fld', name: 'main 的 base（k_sched_lock 前後）',
    fields: [
      { id: 's-prio', name: 'prio', type: 'int8_t', val: '0', note: '優先級沒有變' },
      { id: 's-lk', name: 'sched_locked', type: 'uint8_t', val: '0 → 0xff', note: '不是 0 就不能被搶', cls: 'hot' },
      { id: 's-bp', name: 'BASEPRI（CPU 暫存器）', val: '0x0', note: '返回後中斷是開的', cls: 'meta' },
    ],
  })
  .conclude('k_sched_lock 只把目前執行緒的 sched_locked 從 0 減成 0xff；函式返回後 BASEPRI 是 0，中斷維持打開。',
    { proof: 'GDB 停在上鎖期間執行的 <code>lock_timer_isr</code>：<code>main sched_locked=0xff basepri=0x0</code>（<code>verify/ch07-lock.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('用同一個計時器比較兩種鎖', {
    goal: '量到 ISR 在 k_sched_lock 期間照常執行，在 irq_lock 期間則要等。',
    problem: '讀原始碼得到的結論是「中斷還是開的」，那就用實驗確認。做法很簡單：讓同一個 10 ms 計時器在兩種鎖裡各到期一次，數 ISR 跑了幾次。' })
  .code({
    file: APP, fn: 'void lab_irq_lock(void)',
    focus: {
      sl: { has: 'k_sched_lock();', refs: ['r-s'] },
      s1: { has: 'uint32_t in_sched_lock = lock_isr_ran;', refs: ['r-s'] },
      il: { has: 'unsigned int key = irq_lock();', refs: ['r-i'] },
      i1: { has: 'uint32_t in_irq_lock = lock_isr_ran;', refs: ['r-i'] },
      af: { has: 'irq_unlock(key);', refs: ['r-a'] },
    },
  })
  .p('兩段的結構一樣：啟動計時器、上鎖、空轉 40 ms、讀 ISR 的次數、解鎖。下半段就是第 1 回看過的。輸出是 <code>irq_lock: in_sched_lock=1 in_irq_lock=0 after=1</code>：')
  .fig({
    type: 'table', id: 'res', title: '10 ms 計時器的 ISR 執行次數（B10）',
    cols: ['量的時間點', 'ISR 次數', '意思'],
    rows: [
      { id: 'r-s', cells: ['<code>k_sched_lock</code> 期間，空轉 40 ms 後', '<b>1</b>', '準時執行，打斷了上鎖的 main'], cls: 'ok' },
      { id: 'r-i', cells: ['<code>irq_lock</code> 期間，空轉 40 ms 後', '<b>0</b>', '被 BASEPRI 擋住'], cls: 'bad' },
      { id: 'r-a', cells: ['<code>irq_unlock</code> 之後', '1', '晚了大約 20～30 ms 才執行'] },
    ],
    caption: '從啟動計時器算起，它在 10～20 ms 之間到期，而 main 到第 40 ms 才解鎖，所以第三列晚了大約 20～30 ms。',
  })
  .p('設定 10 ms，為什麼到期時間是一個範圍？核心在這裡以 10 ms 為一格計時（<code>CONFIG_SYS_CLOCK_TICKS_PER_SEC=100</code>）。計時器可能在一格的中間才啟動，所以核心會多算一格，保證至少等滿 10 ms。',
     { cite: ['zephyr/kernel/timeout.c', 'the current tick. Rounding up by one tick guarantees'] })
  .p('ISR 打斷上鎖的 main，跑完之後回到哪裡？還是 main。中斷返回時會檢查要不要換人（Ch6 第 4 回），但 <code>sched_locked</code> 不是 0，<code>ready_q.cache</code> 仍然是 main。')
  .conclude('同一個 10 ms 計時器，在 k_sched_lock 期間 ISR 準時執行 1 次，在 irq_lock 期間是 0 次，解鎖後才補上。',
    { proof: '<code>verify/serial.sh</code>：<code>irq_lock: in_sched_lock=1 in_irq_lock=0 after=1</code>；GDB 在第一次 <code>lock_timer_isr</code>：<code>ipsr=15</code>、<code>current</code> 是 main' })

  // ── 3 ────────────────────────────────────────────────
  .section('解鎖時補上被延後的換人', {
    goal: '上鎖期間來了更重要的執行緒，解鎖的那一刻就換過去。',
    problem: '<code>irq_unlock</code> 之後，被擋住的中斷由硬體自動送進來。排程器沒有這種硬體，被延後的換人要由誰記得？' })
  .code({
    file: SCHR, fn: 'void k_sched_unlock(void)',
    focus: {
      inc: { has: '++_current->base.sched_locked;', refs: ['u-2'] },
      re:  { has: 'z_sched_lock_reschedule(key);', refs: ['u-3'] },
    },
  })
  .p(`不需要特別記。更重要的執行緒早就${r('u-1', '排在 ready queue 裡')}，只是沒被選上。${r('u-2', '加回 1')} 之後，${r('u-3', '<code>z_sched_lock_reschedule</code>')} 重新挑一次人（Ch5 第 2 回的 <code>update_cache(0)</code>），這次就會選到它。`,
     { cite: ['zephyr/kernel/sched.c', 'update_cache(0);', 249] })
  .p('範例的 <code>lab_sched_lock</code> 在上鎖期間啟動一個更重要的執行緒 <code>coop</code>（優先級 -14），比較解鎖前後它跑了沒有：')
  .fig({
    type: 'table', id: 'un', title: '上鎖期間啟動 coop（B10 的輸出）',
    cols: ['時間點', 'main 的 sched_locked', 'coop 在哪裡', '<code>coop_ran</code>'],
    rows: [
      { id: 'u-1', cells: ['上鎖、啟動 coop 之後', '<code>0xff</code>', '在 ready queue，沒有被選上', '0'] },
      { id: 'u-2', cells: ['<code>k_sched_unlock</code> 加 1', '<code>0</code>', '還在 ready queue', '0'] },
      { id: 'u-3', cells: ['<code>k_sched_unlock</code> 返回時', '<code>0</code>', '已經跑完', '1'], cls: 'ok' },
    ],
    caption: 'main 呼叫 k_sched_unlock，等到它返回時，coop 已經跑完了。中間的列依原始碼順序寫出，沒有另外停下來量。',
  })
  .conclude('k_sched_unlock 把 sched_locked 加回 0 之後立刻重新選人，上鎖期間變成能跑的重要執行緒在函式返回之前就先執行。',
    { proof: '<code>verify/serial.sh</code>：<code>sched_lock: locked=0 unlocked=1</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('依「誰會碰這份資料」選鎖', {
    goal: '看到一份共用資料，能說出該用哪一種保護方式。',
    problem: '現在手上有兩種鎖，擋的範圍不同。選錯的後果也不同：鎖得太多，中斷變慢；鎖得太少，資料壞掉，而且很難重現。' })
  .p(`判斷方法只有一個問題：<b>除了我，還有誰會改這份資料？</b>只有${r('p-t', '其他執行緒')}，擋排程器就夠了。只要有${r('p-i', '一個 ISR')} 也會碰，就一定要關中斷，因為 <code>k_sched_lock</code> 完全擋不住它。`)
  .fig({
    type: 'table', id: 'pick', title: '三種保護方式各擋住誰（單核）',
    cols: ['', 'ISR', '其他執行緒', '適合'],
    rows: [
      { id: 'p-n', cells: ['什麼都不做', '擋不住', '擋不住', '只有自己會用的資料'], cls: 'dim' },
      { id: 'p-t', cells: ['<code>k_sched_lock</code>', '擋不住', '擋住', '只有執行緒會碰，時間較長'] },
      { id: 'p-i', cells: ['<code>irq_lock</code> / <code>k_spin_lock</code>', '擋住', '擋住', 'ISR 也會碰，時間很短'], cls: 'hot' },
    ],
    caption: 'semaphore 的計數屬於最後一列：ISR 可以呼叫 k_sem_give，所以 sem.c 用的是 k_spin_lock。',
  })
  .aside('<code>kernel.h</code> 的註解提醒：<code>k_sched_lock</code> 不能阻止其他 CPU 上的執行緒（多核），也擋不住 Meta-IRQ 執行緒（Ch5 第 2 回），並稱它是 a historical API not well-suited to modern applications。執行緒之間的互斥，一般用 <code>k_mutex</code>（Ch8）。', { kind: 'warn', title: '官方的提醒' })
  .p('還有一個容易忽略的情況：上鎖的執行緒自己去等別人會怎樣？註解的回答是：它會照常被換下；等它再上場時，仍然是上鎖狀態。鎖只擋「被搶」，不擋「自己讓出」。這就把問題帶到了下一步：自己讓出的執行緒，去了哪裡？',
     { cite: [K, 'it will be context switched out in the normal manner. When the thread'] })
  .conclude('只有執行緒會碰的資料，用 k_sched_lock 就夠；ISR 也會碰的資料一定要關中斷，semaphore 的計數就屬於後者。',
    { proof: '第 2 節的實驗：<code>k_sched_lock</code> 期間 ISR 仍執行 1 次，所以它保護不了 ISR 也會改的資料' })

  .verify('<p>同一次執行（<code>verify/serial.sh</code>）和 <code>verify/run.sh ch07-lock</code>：</p>' +
    '<ol><li><code>in_sched_lock=1</code>：<code>k_sched_lock</code> 期間 ISR 準時執行，當時 <code>sched_locked=0xff</code>、<code>basepri=0x0</code>。</li>' +
    '<li><code>in_irq_lock=0 after=1</code>：<code>irq_lock</code> 期間不執行，解鎖後才補上。</li>' +
    '<li><code>locked=0 unlocked=1</code>：被延後的執行緒在解鎖時立刻上場。</li></ol>')
  .next('到目前為止都在講怎麼「不被打斷」。接下來換一個方向：執行緒發現條件不成立，決定讓出 CPU 去等。它會離開 ready queue，但不能就這樣消失。下一回看它排進哪一個隊伍，又是依什麼順序排。')
  .emit();
