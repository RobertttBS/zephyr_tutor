// 第 5 回：condition variable
const { chapter, r, tbl, APP, CV, MUT } = require('./lib.js');

chapter(5)
  .recall('前四回的 semaphore 和 mutex 都是「拿到就能走」。有時候拿到鎖之後，才發現要等的<b>條件</b>還沒成立。')
  .section('拿著鎖發現條件不成立', {
    goal: '看懂等待條件的固定寫法。',
    problem: '兩個執行緒要等旗標 <code>cv_ready</code> 變成 1。旗標由 mutex 保護。如果拿著鎖睡覺，改旗標的人拿不到鎖，永遠改不了。要怎麼等？' })
  .code({ file: APP, fn: 'static void cv_waiter(void *p1, void *p2, void *p3)', title: '等待的一方',
    focus: { lk: { has: 'k_mutex_lock(&cv_mutex, K_FOREVER);', refs: ['a-1'] }, wh: { has: 'while (!cv_ready) {', refs: ['a-2', 'a-5'] }, wt: { has: 'k_condvar_wait(&cv, &cv_mutex, K_FOREVER);', refs: ['a-3', 'a-4'] } } })
  .p('<b>condition variable</b>（簡稱 condvar）是一個「等通知」的地方。它自己不記任何條件，條件是你的變數。<code>k_condvar_wait</code> 的約定是：呼叫時你拿著鎖；睡覺期間鎖是放開的；回來時鎖又是你的。這個約定的前提是你只鎖了一層。<code>k_condvar_wait</code> 只呼叫一次 <code>k_mutex_unlock</code>；重複上鎖時只會讓層數減 1，你會拿著鎖睡著，通知的人拿不到鎖。')
  .fig(tbl('life', '一個等待者的一生', ['步驟', '鎖在誰手上', '做什麼'], [
    ['a-1', ['①', '我', '上鎖']],
    ['a-2', ['②', '我', '檢查旗標：是 0']],
    ['a-3', ['③', '<b>沒人</b>', '睡著'], 'hot'],
    ['a-4', ['④', '我', '被叫醒，重新拿到鎖']],
    ['a-5', ['⑤', '我', '再檢查旗標，是 1 才往下']],
  ]))
  .p('用 <code>while</code> 而不是 <code>if</code>：醒來只代表「有人通知過」，不代表條件現在成立。可能有另一個人比你先拿到鎖，又把條件改掉了。')
  .aside('像在餐廳櫃台領號後坐下：你把櫃台前的位置讓出來，叫號時回到櫃台，再確認餐點是不是真的好了。', { kind: 'analogy', limit: '餐廳叫號會記在螢幕上，晚到也看得到；condvar 不記錄通知，沒在等的人就是錯過。' })
  .p('為什麼不乾脆輪詢，一直「上鎖、看一眼、解鎖」？那樣等的人一直佔著 CPU，比它不重要的通知方可能永遠排不到，旗標永遠不會變。睡在 condvar 上的執行緒不在 ready queue，不花任何 CPU 時間。')
  .p('通知方的寫法是對稱的：先上同一把 mutex，改旗標，再 signal 或 broadcast，最後解鎖。改旗標一定要在鎖裡做，否則等待方可能正好在「檢查完、還沒睡」時看漏了這次修改。')
  .p('範例裡有兩個這樣的等待者，優先級 5 和 6。它們依序上鎖、看到旗標是 0、呼叫 wait。第一個 wait 會放開鎖，第二個才進得去。所以同一把 mutex 可以同時有好幾個「睡在 condvar 上」的人，而鎖本身是空的。')
  .conclude('等條件的寫法是：上鎖、while 檢查、wait、解鎖。', { proof: 'GDB 停在 broadcast 時，兩個等待者都在 <code>cv</code> 的隊伍裡：<code>head is mid=1 next is low=1</code>（<code>verify/ch08-cvev.gdb</code>）' })

  .section('放鎖和睡覺之間不能有空檔', {
    goal: '看懂 k_condvar_wait 怎麼做到「放鎖」和「睡著」連在一起。',
    problem: '如果先解鎖、再睡覺，通知的人可能剛好在中間拿到鎖、改旗標、發出通知。那時你還沒睡，通知就落空了。' })
  .code({ file: CV, fn: 'int z_impl_k_condvar_wait(struct k_condvar *condvar, struct k_mutex *mutex,', from: 'key = k_spin_lock(&condvar_lock);', to: 'k_mutex_lock(mutex, K_FOREVER);',
    skip: [['/*', '*/', 128]],
    focus: {
      lk: { has: 'key = k_spin_lock(&condvar_lock);', refs: ['s-1'] },
      ul: { has: 'k_mutex_unlock(mutex);', refs: ['s-2'] },
      pd: { has: 'ret = z_pend_curr(&condvar_lock, key, &condvar->wait_q, timeout);', refs: ['s-3'] },
      re: { has: 'k_mutex_lock(mutex, K_FOREVER);', refs: ['s-4'] },
    } })
  .p(`${r('s-1', '先拿 condvar 自己的 spinlock')}（中斷關掉），${r('s-2', '再解開你的 mutex')}，${r('s-3', '帶著 spinlock 睡著')}。通知的一方也要先拿同一把 spinlock 才能叫人，所以它最早也要等你排進隊伍。這就是上一章 <code>z_pend_curr</code> 的交接手法。`)
  .p('解開 mutex 時如果有更重要的人在等，不是會換人嗎？不會在這裡換：<code>k_mutex_unlock</code> 內部的 <code>z_reschedule</code> 看到中斷本來就關著，就不切換。', { cite: [MUT, 'z_reschedule(&mutex_lock, key);', 503] })
  .fig(tbl('gap', '沒有空檔的原因', ['步驟', '手上拿著', '通知的人能插進來嗎'], [
    ['s-1', ['拿 condvar_lock', 'spinlock + mutex', '不能']],
    ['s-2', ['解開 mutex', 'spinlock', '不能'], 'hot'],
    ['s-3', ['排進隊伍、睡著', '（換人時放開）', '能，而且找得到你'], 'ok'],
    ['s-4', ['醒來後', '重新 lock mutex', '—']],
  ]))
  .p('回來時一定持有 mutex，逾時也一樣。原始碼在 <code>z_pend_curr</code> 之後無條件呼叫 <code>k_mutex_lock(mutex, K_FOREVER)</code>，所以呼叫端的解鎖程式不必分兩種寫法。代價是：就算 timeout 很短，重新拿鎖仍可能等更久。')
  .conclude('spinlock 蓋住「解 mutex」到「排進隊伍」，通知不會落在兩者之間。', { proof: '輸出 <code>condvar: unlocked_while_waiting=1 …</code>：等待期間 mutex 沒有主人' })

  .section('叫醒一個，或叫醒全部', {
    goal: '分清楚 signal 和 broadcast。',
    problem: '有兩個人在等。條件成立時，可能只夠一個人用，也可能大家都能走。' })
  .code({ file: CV, fn: 'int z_impl_k_condvar_signal(struct k_condvar *condvar)', focus: { w: { has: 'if (z_sched_wake(&condvar->wait_q, 0, NULL)) {', refs: ['b-1'] }, z: { has: 'return 0;', refs: ['b-1'] } } })
  .code({ file: CV, fn: 'int z_impl_k_condvar_broadcast(struct k_condvar *condvar)', focus: { w: { has: 'while (z_sched_wake(&condvar->wait_q, 0, NULL)) {', refs: ['b-2'] }, n: { has: 'return woken;', refs: ['b-2'] } } })
  .fig(tbl('sig', '兩個函式的差別', ['函式', '叫醒', '回傳值'], [
    ['b-1', ['<code>k_condvar_signal</code>', '排頭 1 個', '固定 0'], 'hot'],
    ['b-2', ['<code>k_condvar_broadcast</code>', '全部', '叫醒的人數'], 'ok'],
  ]))
  .p('被叫醒的人還要回去搶 mutex。broadcast 叫醒 2 人時，它們一個一個拿到鎖、檢查條件。')
  .p('選哪一個？如果任何一個等待者都能處理這次的條件，例如佇列多了一件工作，用 signal。如果條件改變後可能有好幾個人能走，或每個人等的條件不同，用 broadcast，讓大家自己檢查。多叫醒只是浪費時間，少叫醒則可能有人永遠睡著。')
  .conclude('signal 叫醒一個並回傳 0；broadcast 全部叫醒並回傳人數。', { proof: '輸出 <code>woken=2 done=2</code>' })

  .section('沒人在等的通知不會留下來', {
    goal: '看到太早的 signal 直接消失。',
    problem: '如果通知方先發通知，等待方後來才去等，會怎樣？' })
  .code({ file: APP, fn: 'void ipc_condvar_demo(void)', from: 'k_condvar_signal(&cv);', to: 'bool mine = cv_mutex.owner == k_current_get();', title: '範例：先通知，再等 20 ms',
    focus: { sg: { has: 'k_condvar_signal(&cv);', refs: ['e-1'] }, wt: { has: 'int ret = k_condvar_wait(&cv, &cv_mutex, K_MSEC(20));', refs: ['e-2'] } } })
  .p(`${r('e-1', 'signal 時隊伍是空的')}，<code>z_sched_wake</code> 找不到人，什麼都沒記。semaphore 會把它記在 <code>count</code>，condvar 沒有這種欄位。所以${r('e-2', '後面的 wait 只能等到逾時')}。真正的狀態要記在你自己的變數裡，也就是前面的 <code>cv_ready</code>。`)
  .fig(tbl('early', '太早的通知', ['時刻', 'cv 的隊伍', '結果'], [
    ['e-1', ['signal', '空的', '沒有任何效果'], 'bad'],
    ['e-2', ['wait 20 ms', 'main', '逾時，回傳 -11，鎖仍拿回']],
  ]))
  .p('逾時回來時 mutex 一樣會重新拿到。另外，如果 timeout 是 <code>K_NO_WAIT</code>，函式一開頭就回傳 <code>-EAGAIN</code>，完全不碰 mutex。', { cite: [CV, 'if (unlikely(K_TIMEOUT_EQ(timeout, K_NO_WAIT))) {', 113] })
  .p('和 semaphore 對照最清楚：<code>k_sem_give</code> 沒人等時把名額存進 <code>count</code>，之後的 take 立刻成功；<code>k_condvar_signal</code> 沒人等時什麼都不留。要「先通知、後等待也有效」，就得自己用變數記下來，或改用 semaphore 或 event。')
  .conclude('condvar 沒有記憶：沒人在等時的通知消失，wait 逾時後仍持有 mutex。', { proof: '輸出 <code>condvar_early_signal: ret=-11 owner_is_me=1</code>' })

  .verify('<p>B11 的兩行輸出對應本回的四件事：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>unlocked_while_waiting=1 woken=2 done=2</code>', '睡覺時不佔鎖；broadcast 叫醒全部']],
    ['v2', ['<code>ret=-11 owner_is_me=1</code>', '通知不保留；回來時鎖仍是自己的']],
  ]) })
  .next('condvar 一次只等「一件事」。如果一個執行緒要等好幾件事，其中任一件或全部發生，怎麼辦？')
  .emit();
