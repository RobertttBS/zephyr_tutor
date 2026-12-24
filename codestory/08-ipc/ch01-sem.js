// 第 1 回：semaphore
const { chapter, r, tbl, APP, H, SEM, KS } = require('./lib.js');

chapter(1)
  .section('用一個數字記住還剩幾個名額', {
    goal: '知道一個 semaphore 在記憶體裡有哪些東西。',
    problem: '假設某種資源有 2 份。要用的人先「拿一個名額」，用完「還一個」。核心要記住兩件事：現在剩幾個，以及名額用完時有誰在排隊。這兩件事各需要什麼欄位？' })
  .code({
    file: H, fn: 'struct k_sem {', to: 'unsigned int limit;',
    focus: { w: { has: '_wait_q_t wait_q;', refs: ['s-w'] }, c: { has: 'unsigned int count;', refs: ['s-c'] }, l: { has: 'unsigned int limit;', refs: ['s-l'] } },
  })
  .p(`<b>semaphore</b> 可以想成一疊號碼牌：${r('s-c', '<code>count</code>')} 是桌上剩下的牌，${r('s-l', '<code>limit</code>')} 是最多能放幾張，${r('s-w', '<code>wait_q</code>')} 是上一章做的等待隊伍。`)
  .fig({ type: 'struct', id: 'sem', name: 'struct k_sem（B11：16 B）', fields: [
    { id: 's-w', name: 'wait_q', type: '_wait_q_t', val: '8 B', note: '名額用完時，等的人排在這' },
    { id: 's-c', name: 'count', type: 'unsigned int', val: '4 B', note: '現在剩幾個名額' },
    { id: 's-l', name: 'limit', type: 'unsigned int', val: '4 B', note: 'count 的上限' },
  ] })
  .p('範例用 <code>K_SEM_DEFINE(ipc_sem, 0, 2)</code> 建立它：一開始 0 個名額，最多 2 個。')
  .code({ file: APP, fn: 'void ipc_sem_demo(void)', to: 'printk("sem: count=%u take=%d,%d,%d\\n", count, a, b, c);',
    title: '範例：連 give 3 次，再 take 3 次' })
  .aside('想像停車場入口的剩餘車位燈號：進去一台減 1，出來一台加 1，滿了就在門口排隊。', { kind: 'analogy', limit: '停車場知道哪台車停在裡面；semaphore 只記數字，不知道名額在誰手上，沒拿過的人也能 give。' })
  .p('注意 semaphore <b>不保存任何資料</b>。它只回答「可以了嗎」。常見用法是中斷處理函式 give 一次表示「資料到了」，工作執行緒 take 到之後自己去讀資料。此時初始值是 0，因為開機時還沒有任何事情發生。')
  .p('另一種用法是管理固定數量的資源：有 2 個 DMA 通道，就把初始值和上限都設成 2，用之前 take，用完 give。')
  .conclude('一個 semaphore 就是一條等待隊伍加上 count 和 limit，共 16 B。', { proof: 'GDB：<code>sizeof(k_sem)=16 count=0 limit=2</code>（<code>verify/ch08-sem.gdb</code>）' })

  .section('給名額時，有人等就直接交給他', {
    goal: '看懂 k_sem_give 的兩條路。',
    problem: '有人呼叫 give。如果這時有執行緒正在排隊，名額應該給誰？如果沒有人排隊，名額要存在哪？存到上限之後再 give 呢？' })
  .code({ file: SEM, fn: 'void z_impl_k_sem_give(struct k_sem *sem)',
    focus: {
      wake: { has: 'if (z_sched_wake(&sem->wait_q, 0, NULL)) {', refs: ['g-1'] },
      add:  { has: 'sem->count += (sem->count != sem->limit) ? 1U : 0U;', refs: ['g-2', 'g-3'] },
      rs:   { has: 'z_reschedule(lock, key);' },
    } })
  .p(`${r('g-1', '有人在等')}：<code>z_sched_wake</code> 把排頭放回 ready queue，回傳值寫成 0。<code>count</code> 完全不動。`)
  .p(`${r('g-2', '沒有人在等')}：<code>count</code> 加 1。那一行的 <code>? 1U : 0U</code> 是說「還沒到上限才加 1」，${r('g-3', '到了上限就加 0')}，這次 give 等於沒發生，也沒有錯誤回報。`)
  .fig(tbl('give', '三次 give，沒有人在等（limit = 2）', ['呼叫', '有人在等嗎', 'count'], [
    ['g-1', ['（開始）', '沒有', '0']],
    ['g-2', ['give ①、②', '沒有', '1、2'], 'ok'],
    ['g-3', ['give ③', '沒有', '2（丟掉）'], 'bad'],
  ]))
  .p('最後那幾行決定要不要換人。叫醒了比目前執行緒重要的人，<code>z_reschedule</code> 才會切換；只是加 1 的話，單純解鎖返回。<code>sem_handle_poll_events</code> 是給 <code>k_poll</code> 用的，B11 沒有開啟，固定回傳 false。')
  .aside('<code>k_sem_give</code> 不會睡覺，所以中斷處理函式可以直接呼叫它。<code>k_sem_take</code> 在中斷裡只能用 <code>K_NO_WAIT</code>，函式開頭有一個 assert 檢查這件事；assert 是除錯用的檢查，B11 沒有開啟。', { kind: 'deep' })
  .conclude('有人在等就把名額直接交給排頭；沒人等才讓 count 加 1，而且不超過 limit。', { proof: '輸出 <code>sem: count=2 …</code>：give 3 次只記住 2 個（<code>verify/serial.sh ~/zephyrproject/build-ipc/zephyr/zephyr.elf</code>）' })

  .section('拿名額時，拿不到才決定要不要等', {
    goal: '看懂 k_sem_take 的三種結局。',
    problem: '呼叫 take 時可能有名額，也可能沒有。沒有時，有些呼叫者願意等，有些（例如中斷處理函式）不能等。怎麼分辨？' })
  .code({ file: SEM, fn: 'int z_impl_k_sem_take(struct k_sem *sem, k_timeout_t timeout)',
    from: 'k_spinlock_key_t key = k_spin_lock(lock);',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);', 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);']],
    focus: {
      have: { has: 'sem->count--;', refs: ['t-1'] },
      nw:   { has: 'ret = -EBUSY;', refs: ['t-2'] },
      pend: { has: 'ret = z_pend_curr(lock, key, &sem->wait_q, timeout);', refs: ['t-3'] },
    } })
  .p('最後一條路是上一章的 <code>z_pend_curr</code>：帶著鎖排進隊伍、睡著。醒來時的回傳值由叫醒它的人決定。')
  .fig(tbl('take', 'take 的三條路', ['情況', '做什麼', '回傳'], [
    ['t-1', ['<code>count &gt; 0</code>', 'count 減 1', '0'], 'ok'],
    ['t-2', ['count 是 0，<code>K_NO_WAIT</code>', '不等', '<code>-EBUSY</code>（-16）'], 'bad'],
    ['t-3', ['count 是 0，願意等', '睡在 wait_q', '由叫醒的人決定']],
  ]))
  .p('順序很重要：先上鎖，再看 <code>count</code>，最後才決定。如果先看再上鎖，兩個執行緒可能同時看到剩 1 個名額，然後各拿一次，<code>count</code> 就錯了。<code>-EBUSY</code> 是「現在很忙」的錯誤碼，它和逾時的 <code>-EAGAIN</code> 不同，呼叫端可以分辨是「沒等」還是「等了沒等到」。')
  .conclude('take 有名額就扣 1 回傳 0；沒有名額時，不願等回傳 -16，願意等就睡在 wait_q。', { proof: '輸出 <code>take=0,0,-16</code>：2 個名額拿 3 次' })

  .section('一次叫醒所有等待者', {
    goal: '知道 k_sem_reset 對正在等的人做什麼。',
    problem: '有時要作廢整個 semaphore，例如裝置要重新初始化。這時排隊的人不能讓他一直睡，但也不能讓他以為拿到名額了。' })
  .code({ file: SEM, fn: 'void z_impl_k_sem_reset(struct k_sem *sem)',
    focus: {
      loop: { has: 'while (z_sched_wake(&sem->wait_q, -EAGAIN, NULL)) {', refs: ['x-w'] },
      zero: { has: 'sem->count = 0;', refs: ['x-c'] },
    } })
  .p(`和 give 用同一個 <code>z_sched_wake</code>，差別只在回傳值：give 寫 0，reset 寫 ${r('x-w', '<code>-EAGAIN</code>')}。迴圈叫到隊伍空為止，再把 ${r('x-c', 'count 歸零')}。`)
  .fig(tbl('rst', '等待者醒來看到的回傳值', ['被誰叫醒', '回傳值', 'count'], [
    ['x-g', ['<code>k_sem_give</code>', '0：拿到名額', '不變'], 'ok'],
    ['x-w', ['<code>k_sem_reset</code>', '<code>-EAGAIN</code>（-11）：沒拿到', '—'], 'bad'],
    ['x-c', ['reset 之後', '—', '0']],
  ]))
  .aside('<code>z_sched_wake</code> 內部拿排程器的鎖，取出排頭、取消他的逾時計時、寫好回傳值、放回 ready queue。', { kind: 'deep' })
  .conclude('reset 把等待者逐一叫醒並給他們 -EAGAIN，最後把 count 設成 0。', { proof: '輸出 <code>sem_reset: waiter=-11 count=0</code>；GDB 在呼叫 reset 時看到排頭 <code>state=0x2</code>（正在等）', cite: [KS, 'static ALWAYS_INLINE bool z_sched_wake(', 368] })

  .verify('<p>四個行為都在序列埠上看得到：</p>', { fig: tbl('v', 'B11 的輸出', ['輸出', '說明'], [
    ['v1', ['<code>sem: count=2 take=0,0,-16</code>', '上限 2；拿 3 次，第 3 次失敗']],
    ['v2', ['<code>sem_reset: waiter=-11 count=0</code>', 'reset 叫醒等待者']],
  ]) })
  .next('semaphore 不在乎誰拿、誰還。要保護一段「只能一個人做」的程式時，我們希望<b>只有拿的人能放</b>。下一回看 mutex 多記了什麼。')
  .emit();
