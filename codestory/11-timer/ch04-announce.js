// 第 4 回：中斷來了，扣時間、取出到期的
const { P, r, APP, TO, LS, ST, CORE } = require('./common.js');
const node = (id, label, sub, cls) => ({ id, label, sub, w: 6, cls });
const HEAD = { id: 'h', label: 'timeout_list', w: 3, cls: 'info' };

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，SysTick 定在排頭 B 到期的時刻。串列是 B=3、A=2、C=5、main=6，硬體只知道「大約 3 格後叫我」。')

  .section('先算出到底過了幾個 tick', {
    goal: '看懂中斷一進來，核心怎麼把硬體的 cycle 換回 tick。',
    problem: 'tickless 之下，一次中斷代表的不一定是 1 格。可能是 3 格，也可能是 100 格。中斷裡的第一件事是量出到底過了多久。' })
  .code({
    file: ST, fn: '__attribute__((interrupt("IRQ"))) void sys_clock_isr(void)',
    from: 'k_spinlock_key_t key = sys_clock_lock();', to: 'timer_core_announce_from(key);',
    skip: [['/* Commit', '*/'], ['#if defined(CONFIG_SYSTEM_TIMER_LPM_COMPANION_COUNTER)', '#endif /* CONFIG_SYSTEM_TIMER_LPM_COMPANION_COUNTER */']],
    title: 'sys_clock_isr（節錄）',
    focus: {
      lk: { has: 'k_spinlock_key_t key = sys_clock_lock();' },
      cy: { has: 'cycle_count += overflow_cyc;', refs: ['s-cyc'] },
      an: { has: 'timer_core_announce_from(key);', refs: ['s-tick'] },
    },
  })
  .p(`這個函式由 SysTick 中斷直接呼叫。它先上鎖（單核時就是關中斷，Ch7 第 2 回），再${r('s-cyc', '把這次倒數完的 cycle 記進軟體帳本')}，然後交給通用計時器程式換算。這段叫 <b>announce</b>：向核心「通報」時間過了多少。`)
  .code({
    file: CORE, fn: 'static void timer_core_announce_from(k_spinlock_key_t key)',
    from: 'timer_core_ticks_t dticks = timer_core_delta_ticks();', to: 'sys_clock_announce_locked(timer_core_ticks_clamp(dticks), key);',
    skip: [['#if defined(TIMER_CORE_BACKEND_RELOAD)', '#endif'], ['#if !defined(TIMER_CORE_BACKEND_RELOAD)', '#endif'], ['/* The baseline', '*/']],
    focus: {
      d: { has: 'timer_core_ticks_t dticks = timer_core_delta_ticks();', refs: ['s-tick'] },
      b: { has: 'timer_core_advance_baseline(dticks);', refs: ['s-base'] },
      a: { has: 'sys_clock_announce_locked(timer_core_ticks_clamp(dticks), key);', refs: ['s-ann'] },
    },
  })
  .p(`${r('s-tick', '<code>delta_ticks</code>：上次通報後的 cycle 數除以 120000')}，只取整數格。${r('s-base', '基準點往前挪這麼多格')}，不滿一格的零頭留到下一次。最後${r('s-ann', '把格數交給核心')}。`)
  .fig({
    type: 'table', id: 'isr', title: '第一次到期中斷（B12）',
    cols: ['步驟', '值'],
    rows: [
      { id: 's-cyc', cells: ['累積的 cycle', '約 3 × 120000'] },
      { id: 's-tick', cells: ['dticks = cycle ÷ 120000', '<b>3</b>'], cls: 'hot' },
      { id: 's-base', cells: ['基準點', '往前 3 格'] },
      { id: 's-ann', cells: ['呼叫', '<code>sys_clock_announce_locked(3)</code>'] },
    ],
  })
  .conclude('中斷裡先把經過的 cycle 換成整數個 tick，再通報核心；第一次到期中斷通報 3。',
    { proof: 'GDB 停在 <code>sys_clock_announce_locked</code>：<code>ticks=3</code>，此時 <code>ipsr=15</code>（SysTick）（<code>verify/ch11-expire.gdb</code>）' })

  .section('一次走一段，到期的取下來', {
    goal: '看懂迴圈怎麼消化通報的格數，讓到期的節點離開串列。',
    problem: '通報的格數可能橫跨好幾個到期點。要按順序處理，而且每個回呼執行時，「現在幾點」必須是它自己到期的那一格。' })
  .code({
    file: TO, fn: 'void sys_clock_announce_locked(uint32_t ticks, k_spinlock_key_t key)',
    from: 'while (announce_remaining > 0) {', to: 'inflight_timeout = NULL;',
    skip: [['/* Next event', '*/'], ['/* Advance curr_tick', '*/']],
    title: '通報迴圈（節錄）',
    focus: {
      gap: { has: 'int32_t dt = z_timeout_q_next_gap();', refs: ['p-gap'] },
      adv: { has: 'z_timeout_q_advance(dt);', refs: ['p-adv'], state: 'pop:扣完' },
      cur: { has: 'curr_tick += dt;', refs: ['p-cur'] },
      pop: { has: 'while ((t = z_timeout_q_pop_due()) != NULL) {', refs: ['p-pop'], state: 'pop:摘下 B' },
      call: { has: 'handler(t);', refs: ['p-call'] },
    },
  })
  .p(`迴圈每一圈走到下一個到期點：${r('p-gap', '讀排頭還差幾格')}（超過剩餘量就只走剩下的），${r('p-adv', '排頭扣掉')}，${r('p-cur', '<code>curr_tick</code> 前進')}，然後${r('p-pop', '把 dticks 變成 0 的節點摘下來')}，${r('p-call', '呼叫它的 <code>fn</code>')}。`)
  .code({
    file: LS, fn: 'static inline void z_timeout_q_advance(int32_t dt)', title: '只扣排頭',
    focus: { a: { has: 't->dticks -= dt;', refs: ['p-adv'], state: 'pop:扣完' } },
  })
  .code({
    file: LS, fn: 'static inline struct _timeout *z_timeout_q_pop_due(void)', title: '排頭是 0 就摘下',
    focus: { p: { has: 'sys_dlist_remove(&t->node);', refs: ['p-pop'], state: 'pop:摘下 B' } },
  })
  .fig({
    type: 'memory', id: 'pop', walk: { href: '../../codeviz/11-timer/delta.html', label: '逐步看四次中斷' }, title: '第一次中斷：B 到期', states: [
      { name: '扣時間前', note: '通報 3 之前，curr_tick = 103。', regions: [HEAD, node('p-b', 'B', 'dticks=3', 'hot'), node('p-a', 'A', 'dticks=2', 'data'), node('p-c', 'C', '5', 'data'), node('p-m', 'main', '6', 'data')], ptrs: [] },
      { name: '扣完', note: '只有排頭被扣成 0。緊接著的下一行把 curr_tick 加到 106。', regions: [HEAD, node('p-b', 'B', 'dticks=0', 'hot'), node('p-a', 'A', 'dticks=2', 'data'), node('p-c', 'C', '5', 'data'), node('p-m', 'main', '6', 'data')], ptrs: [] },
      { name: '摘下 B', note: 'B 離開串列。A 的 2 本來就是從 B 算起，現在剛好是從現在算起。', regions: [HEAD, node('p-a', 'A', 'dticks=2', 'hot'), node('p-c', 'C', '5', 'data'), node('p-m', 'main', '6', 'data')], ptrs: [] },
    ],
  })
  .fig({
    type: 'table', id: 'loop', title: '一圈做的事（第一次中斷的值）',
    cols: ['動作', '值'],
    rows: [
      { id: 'p-gap', cells: ['讀排頭差幾格', '3'] },
      { id: 'p-adv', cells: ['排頭扣掉', 'B：3 → 0'] },
      { id: 'p-cur', cells: ['curr_tick 前進', '103 → 106'] },
      { id: 'p-pop', cells: ['摘下 dticks 為 0 的節點', 'B'] },
      { id: 'p-call', cells: ['呼叫 fn', 'B 的到期函式'], cls: 'hot' },
    ],
  })
  .p('注意<b>呼叫 handler 之前先解鎖</b>（程式碼中的 <code>k_spin_unlock</code>），做完再上鎖。這樣回呼裡可以安全地啟動或停掉其他計時器。')
  .aside('<code>inflight_timeout</code> 記著「現在正在執行哪一個」。到期函式執行時鎖是放開的，別人可能在這時取消它（例如更高優先級的中斷）。核心會在這個指標上做記號，讓到期函式查得出「我已經被取消了」，例如喚醒睡眠執行緒的 <code>z_thread_timeout</code> 查到記號就不叫醒。多核上，另一個 CPU 的取消者還會收到 <code>-EAGAIN</code>，表示函式還在跑。', { kind: 'deep', title: '進階（可跳過）：執行中的節點' })
  .conclude('每一圈只扣排頭、讓 curr_tick 走到下一個到期點，摘下 dticks 為 0 的節點並呼叫它的函式。',
    { proof: 'GDB 在第一次到期時：呼叫前串列 <code>B=3 A=2 C=5 main=6</code>（curr_tick=103），handler 裡是 <code>A=2 C=5 main=6</code>（curr_tick=106）（<code>verify/ch11-expire.gdb</code>）' })

  .section('處理完，排下一次', {
    goal: '看到四次中斷接力把四個節點全部處理完。',
    problem: '剛才的硬體倒數已經用完。不重新設定，SysTick 會照舊值一直重來，下一個到期點可能偏掉。' })
  .code({
    file: TO, fn: 'static void reprogram_next(uint32_t ticks_elapsed)',
    focus: { s: { has: 'sys_clock_set_timeout(next_timeout(ticks_elapsed), false);', refs: ['q-1', 'q-2', 'q-3', 'q-4'] } },
  })
  .p('迴圈結束後呼叫 <code>reprogram_next(0)</code>，沿用第 3 回的 <code>next_timeout</code>。已過格數填 0，是因為排頭的 <code>dticks</code> 就從這次通報的時刻算起。通報之後，回呼可能又花掉一些時間。這些時間在寫硬體時，由第 3 回的 <code>done</code> 扣掉。', { cite: [TO, 'reprogram_next(0);'] })
  .fig({
    type: 'table', id: 'four', title: '四次中斷（GDB，B12）',
    cols: ['中斷', '通報', 'curr_tick', '取下', '取下後的串列', '下一次'],
    rows: [
      { id: 'q-1', cells: ['①', '3', '106', 'B', 'A=2, C=5, main=6', '2'] },
      { id: 'q-2', cells: ['②', '2', '108', 'A', 'C=5, main=6', '5'] },
      { id: 'q-3', cells: ['③', '5', '113', 'C', 'main=6', '6'] },
      { id: 'q-4', cells: ['④', '6', '119', 'main', '（空）', '2147483647'] },
    ],
    caption: '第 ④ 次的到期函式是 z_thread_timeout，它把睡著的 main 放回 ready queue。',
  })
  .p('第 ④ 個節點取出後呼叫的是另一種函式，它屬於睡著的執行緒：', { cite: ['zephyr/kernel/sched.c', 'z_sched_wake_thread_locked(thread);', 342] })
  .aside('<code>sys_clock_announce_locked</code> 的最後，若開了時間片（<code>CONFIG_TIMESLICING</code>）還會呼叫 <code>z_time_slice</code> 決定要不要換人。B12 關掉了時間片，串列裡才只有本章的節點。', { kind: 'deep', title: '進階（可跳過）：時間片' })
  .conclude('每次到期處理完都依新的排頭重定硬體；四次中斷通報 3、2、5、6，串列清空後定到上限。',
    { proof: 'GDB：<code>announce ticks=3, 2, 5, 6</code>，之後 <code>set_timeout(2)、(5)、(6)、(2147483647)</code>（<code>verify/ch11-expire.gdb</code>）' })

  .verify('<p>四個節點按到期順序離開串列，<code>curr_tick</code> 從 103 走到 119，剛好是各段 dticks 的總和（3+2+5+6 = 16）。</p>', { fig: {
    type: 'memory', id: 'line', title: '時間線（寬度依格數）',
    regions: [
      { id: 'l-b', label: '到 B', sub: '3 格', w: 3, cls: 'data' }, { id: 'l-a', label: '到 A', sub: '2 格', w: 2, cls: 'meta' },
      { id: 'l-c', label: '到 C', sub: '5 格', w: 5, cls: 'data' }, { id: 'l-m', label: '到 main', sub: '6 格', w: 6, cls: 'meta' },
    ],
    ptrs: [ { id: 'l-0', label: '103', at: 'l-b' }, { id: 'l-1', label: '106', at: 'l-a' }, { id: 'l-2', label: '108', at: 'l-c' }, { id: 'l-3', label: '113', at: 'l-m' }, { id: 'l-4', label: '119', at: 'l-m:end' } ],
  } })
  .next('節點離開串列後呼叫了它的 fn。計時器的 fn 是什麼？它怎麼執行你的回呼、怎麼讓週期計時器重新排隊？')
  .emit();
