// 第 2 回：三個鬧鐘排成一條串列
const { P, r, APP, TO, LS, TM, CLK } = require('./common.js');
const K = 'zephyr/include/zephyr/kernel.h';

const node = (id, label, sub, cls) => ({ id, label, sub, w: 6, cls });
const HEAD = { id: 'h', label: 'timeout_list', w: 3, cls: 'info' };

P.chapter({ series: __dirname + '/series.json', n: 2 })
  .recall('上回說到，核心用 tick 量時間，硬體計時器 SysTick 可以定任意長度的倒數。現在有三個人要等不同的時間，硬體卻只有一個。')

  .section('把毫秒換成還要幾個 tick', {
    goal: '看懂一個 k_timer 啟動時，核心算出的到期距離。',
    problem: '程式給的是毫秒，串列用的是 tick。而且「現在」通常落在某一格中間：如果只數 4 個格線，實際可能不到 40 毫秒。' })
  .code({
    file: APP, fn: '__noinline void lab_start_three(void)',
    title: '三個計時器，由長短交錯的順序啟動',
    focus: {
      a: { has: 'k_timer_start(&tm_a, K_MSEC(40), K_NO_WAIT);', refs: ['d-a'] },
      b: { has: 'k_timer_start(&tm_b, K_MSEC(20), K_NO_WAIT);', refs: ['d-b'] },
      c: { has: 'k_timer_start(&tm_c, K_MSEC(90), K_NO_WAIT);', refs: ['d-c'] },
    },
  })
  .p('<code>k_timer</code> 是核心提供的計時器物件。<code>k_timer_start</code> 的第二個參數是多久後到期，第三個是週期（<code>K_NO_WAIT</code> 表示只響一次）。<code>load_after</code> 那幾行是第 3 回要用的記錄，先略過。<code>K_MSEC(40)</code> 把毫秒換成 tick，不滿一格時進位，所以是 4。', { cite: [CLK, 'k_ms_to_ticks_ceil64', 127] })
  .p('<code>k_timer_start</code> 先把舊的排程取消，再呼叫 <code>z_add_timeout</code> 排隊。排隊的單位叫 <b>timeout</b>：一個「幾個 tick 後，呼叫哪個函式」的小節點，藏在 <code>k_timer</code> 裡面。', { cite: [TM, 'z_add_timeout(&timer->timeout, z_timer_expiration_handler, duration);'] })
  .code({
    file: TO, fn: 'k_ticks_t z_add_timeout(struct _timeout *to, _timeout_func_t fn, k_timeout_t timeout)',
    from: 'if (Z_IS_TIMEOUT_RELATIVE(timeout)) {', to: 'ticks = curr_tick + dticks;',
    skip: [['/*', '*/', 199]],
    title: 'z_add_timeout：算相對時間（節錄）',
    focus: {
      el: { has: 'ticks_elapsed = elapsed();' },
      d:  { has: 'dticks = timeout.ticks + ticks_elapsed +', refs: ['d-a', 'd-b', 'd-c'] },
      up: { has: '(this_cpu_announcing() ? 0 : 1);' },
    },
  })
  .p('<code>dticks</code> 是「從 <code>curr_tick</code> 起算還要幾格」。<code>curr_tick</code> 是核心最後一次記帳的 tick。三個項相加：要等的格數、記帳之後硬體又走過的格數（<code>elapsed()</code>）、再加 1。加 1 是因為「現在」可能在某一格中間，多一格才保證<b>至少</b>等滿。')
  .fig({
    type: 'table', id: 'conv', title: '三個計時器的換算（B12，啟動時 elapsed = 0）',
    cols: ['計時器', 'K_MSEC', 'tick', '+1 後的 dticks'],
    rows: [
      { id: 'd-a', cells: ['A', '40', '4', '<b>5</b>'] },
      { id: 'd-b', cells: ['B', '20', '2', '<b>3</b>'] },
      { id: 'd-c', cells: ['C', '90', '9', '<b>10</b>'] },
    ],
  })
  .aside('在到期處理的迴圈裡重新排隊時（<code>this_cpu_announcing()</code> 成立），本來就站在格線上，所以不加 1。週期計時器靠這點避免每次多一格，第 5 回會看到。同一個函式的 <code>else</code> 分支（上面沒有列出）處理「指定絕對 tick」的寫法。', { kind: 'deep', title: '進階（可跳過）：不加 1 的情況' })
  .conclude('相對時間換成 tick 後再加 1：A、B、C 分別是 5、3、10 個 tick 後到期。',
    { proof: 'GDB 停在 <code>sys_clock_set_timeout</code>：啟動 A 時傳入 5，啟動 B 時傳入 3（<code>verify/ch11-list.gdb</code>）' })

  .section('每一格只記和前一格差多少', {
    goal: '看懂三個節點插進串列後，各自存的數字。',
    problem: '如果每個節點存「還要幾格」，每過一格就要把<b>所有</b>節點減 1，人越多越慢。如果改成存「比前一個多幾格」，過一格只要動排頭。' })
  .p('串列本身是 <code>timeout_list</code>，一條<b>雙向串列</b>（每個節點記得前一個和後一個是誰）。每個節點是 <code>struct _timeout</code>：<code>node</code> 是串起來用的前後指標，<code>dticks</code> 是差值，<code>fn</code> 是到期要呼叫的函式。插入時從排頭往後走：')
  .code({
    file: LS, fn: 'static inline bool z_timeout_q_insert(struct _timeout *to, k_ticks_t dticks)',
    focus: {
      set: { has: 'to->dticks = dticks;', refs: ['m-b', 'm-a', 'm-c'] },
      bef: { has: 't->dticks -= to->dticks;', refs: ['m-a'], state: 'dl:插入 B' },
      sub: { has: 'to->dticks -= t->dticks;', refs: ['m-c'], state: 'dl:插入 C' },
      app: { has: 'sys_dlist_append(&timeout_list, &to->node);', state: 'dl:插入 A' },
      ret: { has: 'return z_timeout_q_first() == to;' },
    },
  })
  .p('沿路遇到比自己早的節點，就把自己的數字<b>減掉它的差值</b>：那段時間已經由它代表了。遇到比自己晚的節點，插在它前面，再把<b>它</b>的數字減掉我的，因為它和前面的距離變短了。走到尾端就接上去。回傳值說明「我是不是新的排頭」，第 3 回用得到。')
  .fig({
    type: 'memory', id: 'dl', walk: { href: '../../codeviz/11-timer/delta.html', label: '逐步看插入怎麼改每個數字' }, title: '依序啟動 A、B、C 之後（dticks）', states: [
      { name: '插入 A', note: 'A 進來：唯一的節點，存 5。', regions: [HEAD, node('m-a', 'A', 'dticks=5', 'hot')], ptrs: [] },
      { name: '插入 B', note: 'B 進來：3 &lt; 5，插在 A 前面；A 改成 5 − 3 = 2。', regions: [HEAD, node('m-b', 'B', 'dticks=3', 'hot'), node('m-a', 'A', 'dticks=2', 'data')], ptrs: [] },
      { name: '插入 C', note: 'C 進來：10 先減 B 的 3、再減 A 的 2，剩 5，接在尾端。', regions: [HEAD, node('m-b', 'B', 'dticks=3', 'data'), node('m-a', 'A', 'dticks=2', 'data'), node('m-c', 'C', 'dticks=5', 'hot')], ptrs: [] },
      { name: 'main 睡下', note: 'main 接著 k_msleep(150)：它要等的量也是一個節點，16 − 10 = 6。', regions: [HEAD, node('m-b', 'B', '3', 'data'), node('m-a', 'A', '2', 'data'), node('m-c', 'C', '5', 'data'), node('m-m', 'main', '6', 'info')], ptrs: [] },
    ],
    caption: '寬度相同只是為了好讀。把某一格和它前面的數字全部加起來，就是它還要等多久：C = 3+2+5 = 10。',
  })
  .p('最後一格值得注意：<b>執行緒睡覺</b>（<code>k_msleep</code>）和計時器用的是同一條串列、同一種節點。差別只在 <code>fn</code> 指向哪個函式。')
  .conclude('timeout_list 依到期順序排列，每個 dticks 只記和前一個的差；A、B、C 依序插入後是 B=3、A=2、C=5。',
    { proof: 'GDB 走訪串列：<code>B=3 A=2 C=5</code>；main 睡著後 <code>B=3 A=2 C=5 main=6</code>（<code>verify/ch11-list.gdb</code>）' })

  .section('取消一個時，差值交給後面', {
    goal: '取消排在中間的 A，後面的人到期時間不能跟著提早。',
    problem: 'C 的 5 是「比 A 晚 5 格」。如果把 A 直接拿掉，C 就變成「比 B 晚 5 格」，提早了 2 格。' })
  .code({
    file: APP, fn: '__noinline void lab_cancel(void)', title: '啟動三個之後立刻停掉 A',
    from: 'lab_start_three();', to: 'k_timer_stop(&tm_a);',
    focus: { stop: { has: 'k_timer_stop(&tm_a);' } },
  })
  .p('<code>k_timer_stop</code> 會走到 <code>z_try_abort_timeout</code>，最後呼叫串列的移除函式：', { cite: [TM, '(void)z_try_abort_timeout(&timer->timeout);', 354] })
  .code({
    file: LS, fn: 'static inline bool z_timeout_q_remove(struct _timeout *to)',
    focus: {
      add: { has: 'n->dticks += to->dticks;', refs: ['r-c'], state: 'rm:after' },
      rm: { has: 'sys_dlist_remove(&to->node);', refs: ['r-a'] },
    },
  })
  .p(`先把自己的差值${r('r-c', '加到下一個節點')}，再${r('r-a', '把自己摘掉')}。排在前面的 B 完全不受影響。`)
  .fig({
    type: 'memory', id: 'rm', title: '停掉 A 前後', states: [
      { name: 'before', note: '停掉之前。', regions: [HEAD, node('r-b', 'B', 'dticks=3', 'data'), node('r-a', 'A', 'dticks=2', 'bad'), node('r-c', 'C', 'dticks=5', 'data')], ptrs: [] },
      { name: 'after', note: 'A 的 2 併給 C：5 + 2 = 7。C 仍然在 3 + 7 = 10 格後到期。', regions: [HEAD, node('r-b', 'B', 'dticks=3', 'data'), node('r-c', 'C', 'dticks=7', 'hot')], ptrs: [] },
    ],
  })
  .conclude('取消節點時，把它的 dticks 加給下一個，其他節點的到期時間不變。',
    { proof: 'GDB：停掉 A 前 <code>B=3 A=2 C=5</code>，停掉後 <code>B=3 C=7</code>（<code>verify/ch11-cancel.gdb</code>）；輸出 <code>cancel: order=BC at=3,10</code>' })

  .verify('<p>把三次插入和一次取消串起來，任何時刻「從排頭加到某個節點」都等於它還要等的格數：</p>', { fig: {
    type: 'table', id: 'vt', title: '累加起來看',
    cols: ['時刻', '串列', 'C 還要等'],
    rows: [
      { cells: ['啟動 A、B、C 之後', 'B=3, A=2, C=5', '3+2+5 = 10'] },
      { cells: ['停掉 A 之後', 'B=3, C=7', '3+7 = 10'], cls: 'ok' },
    ],
  } })
  .next('串列排好了，排頭 B 在 3 格後到期。這個 3 要怎麼變成 SysTick 的倒數值？')
  .emit();
