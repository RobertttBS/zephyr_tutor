// 第 3 回：優先級反轉與升高
const { chapter, r, tbl, APP, MUT, SCH } = require('./lib.js');

chapter(3)
  .recall('上回的 mutex 記住了主人。這代表有人在等的時候，核心知道他<b>其實在等哪一個執行緒</b>。')
  .section('看見重要的人被不相干的人擋住', {
    goal: '用同一段情節跑兩次，看到只用 semaphore 時 high 等了多久。',
    problem: '三個執行緒：<code>low</code>（8）、<code>mid</code>（6）、<code>high</code>（4），數字越小越重要。low 拿著鎖做事，high 要同一把鎖，只好睡著。這時 mid 醒來，它不需要鎖，但要算很久。CPU 會給誰？high 什麼時候拿得到鎖？' })
  .code({ file: APP, fn: 'void ipc_pi_demo(bool use_mutex)', from: 'start_low(pi_low_entry, 8);', to: 'pi_low_prio_seen = k_thread_priority_get(&t_low);',
    title: '出場順序',
    focus: { l: { has: 'start_low(pi_low_entry, 8);', refs: ['i-1'] }, h: { has: 'start_high(pi_high_entry, 4);', refs: ['i-2'] }, m: { has: 'start_mid(pi_mid_entry, 6);', refs: ['i-3'] } } })
  .code({ file: APP, fn: 'static void pi_low_entry(void *p1, void *p2, void *p3)', title: 'low：拿鎖、做 50 ms 的事、放鎖' })
  .p('<code>work_ms(50)</code> 代表 low 自己要花 50 ms 的 CPU 時間；<code>pi_mid_entry</code> 則做 100 ms，完全不碰鎖。<code>pi_take</code> 依旗標決定用 <code>k_sem_take</code> 還是 <code>k_mutex_lock</code>，其他一模一樣。')
  .fig(tbl('inv', '用 semaphore 當鎖時（B11）', ['順序', '誰在跑', '原因'], [
    ['i-1', ['①', 'low 拿到鎖，開始做事', '只有它能跑']],
    ['i-2', ['②', 'high 要鎖 → 睡著', '鎖在 low 手上']],
    ['i-3', ['③', '<b>mid 跑 100 ms</b>', 'mid（6）比 low（8）重要'], 'bad'],
    ['i-4', ['④', 'low 做完剩下的事、放鎖', 'mid 做完才輪到它']],
    ['i-5', ['⑤', 'high 終於拿到鎖', '等了約 130～140 ms']],
  ]))
  .p('high 比 mid 重要，卻要等 mid 做完。這就是<b>優先級反轉</b>（priority inversion）：重要程度在實際執行時倒過來了。問題不在 mid，而在 low 太不重要，排不到 CPU，放不了鎖。')
  .aside('像急診醫師在等一間手術室，裡面的實習生正要收尾，卻一直被叫去處理別的比較急的小事，醫師只能乾等。', { kind: 'analogy', limit: '現實中可以請實習生讓出房間；鎖不能搶走，只能讓拿鎖的人快點做完。' })
  .p('注意 main 的角色。它的優先級是 0，比三個人都重要，所以建立 high 和 mid 之後，它們不會立刻執行，要等 main 呼叫 <code>k_msleep</code> 讓出 CPU。這時 ready queue 裡同時有 high、mid、low，排程器先選最重要的 high。high 一碰到鎖就睡，下一個輪到 mid，low 排最後。')
  .p('這個問題特別難抓，因為每一段程式單獨看都沒有錯：low 有放鎖，mid 沒有碰鎖，high 也只是正常地等。只有三者在特定時間點湊在一起才會出現，而 high 被拖多久，取決於 mid 要算多久，和鎖本身無關。')
  .conclude('用 semaphore 當鎖時，跟鎖無關的 mid 能插在 low 前面，讓 high 一起被拖住。', { proof: '輸出 <code>pi_sem: low_prio=8 order=MH high_waited=130ms</code>。毫秒值受 10 ms tick 和電腦負載影響，每次跑不一定相同，只看大小' })

  .section('記下自己在等哪一把鎖', {
    goal: '知道 high 睡著之前留下了什麼線索。',
    problem: '要幫 high 解套，得先找到擋住它的人。mutex 有 <code>owner</code>。可是主人自己也可能正在等另一把鎖，那就得再往下找。每個執行緒要記住什麼，才能一路追下去？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: '_current->mutex_pended_on = mutex;', to: 'struct k_thread *chain_owner = mutex->owner;', skip: [['/*', '*/', 260]],
    focus: {
      on: { has: '_current->mutex_pended_on = mutex;', refs: ['w-1'] },
      bp: { has: 'int32_t boost_prio = new_prio_for_inheritance(', refs: ['w-2'] },
      ow: { has: 'struct k_thread *chain_owner = mutex->owner;', refs: ['w-3'] },
    } })
  .p(`${r('w-1', '<code>mutex_pended_on</code>')} 寫的是「我正在等這把鎖」。接著算出 ${r('w-2', '<code>boost_prio</code>')}：我和主人兩個優先級裡比較重要的那個，也就是主人應該升到的值。最後從 ${r('w-3', '主人')} 開始追。`)
  .code({ file: MUT, fn: 'static int32_t new_prio_for_inheritance(int32_t target, int32_t limit)',
    focus: { max: { has: 'int new_prio = z_is_prio_higher(target, limit) ? target : limit;', refs: ['w-2'] } } })
  .fig(tbl('who', 'high 睡著前的資料', ['欄位', '值', '意思'], [
    ['w-1', ['<code>t_high.mutex_pended_on</code>', '<code>&amp;pi_mutex</code>', '我在等它'], 'hot'],
    ['w-2', ['<code>boost_prio</code>', '4', 'high(4) 和 low(8) 取較重要']],
    ['w-3', ['<code>pi_mutex.owner</code>', '<code>&amp;t_low</code>', '要幫的人']],
  ]))
  .p('<code>z_get_new_prio_with_ceiling</code> 會套用 <code>CONFIG_PRIORITY_CEILING</code>，限制最多能升到多重要。B11 的值是 -128，等於沒有限制。')
  .p('這兩步都在 <code>mutex_lock</code> 這把 spinlock 保護下進行，追蹤的過程中別人不能改主人或等待紀錄。到這裡還沒有任何人睡覺，high 仍然是正在執行的執行緒。')
  .conclude('等鎖前先記下 mutex_pended_on，再算出主人應該升到的優先級。', { proof: 'GDB：<code>high.pended_on is m=1</code>、<code>owner is low=1</code>（<code>verify/ch08-pi.gdb</code>）' })

  .section('把主人的優先級提高', {
    goal: '看到 low 的優先級從 8 變成 4。',
    problem: 'low 現在在 ready queue 裡，依優先級 8 排隊。只改它的數字不夠，排隊位置也要跟著變。如果 low 自己也在等別的鎖呢？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'while (chain_owner != NULL) {', to: 'chain_owner = chain_mutex->owner;',
    skip: [['#if defined(CONFIG_MUTEX_DEADLOCK_DETECT)', '#endif /* CONFIG_MUTEX_DEADLOCK_DETECT */', 279], ['/*', '*/', 310], ['/*', '*/', 323]],
    focus: {
      up: { has: 'resched = adjust_owner_prio(chain_mutex, boost_prio)', refs: ['b-1', 'b-2'] },
      stop: { has: 'if (chain_owner->mutex_pended_on == NULL ||', refs: ['b-3'] },
      next: { has: 'chain_mutex = chain_owner->mutex_pended_on;', refs: ['b-4'] },
    } })
  .code({ file: SCH, fn: 'bool z_thread_prio_set(struct k_thread *thread, int prio)', from: 'need_sched = z_is_thread_ready(thread);', to: 'queue_thread(thread);', toNear: 426,
    title: '改優先級：拿出來、改數字、放回去', focus: { dq: { has: 'dequeue_thread(thread);', refs: ['b-1'] }, set: { has: 'thread->base.prio = prio;', refs: ['b-2'] } } })
  .p(`<code>adjust_owner_prio</code> 最後呼叫 <code>z_thread_prio_set</code>。已經 ready 的執行緒要${r('b-1', '先從 ready queue 拿出')}，${r('b-2', '改完數字')}再放回去，排序才正確。主人如果正睡在某條 wait queue 裡，改完值也會在那條隊伍裡重新排位置。`)
  .p(`然後看主人${r('b-3', '是不是也在睡著等鎖')}。是的話，沿著 ${r('b-4', '它的 <code>mutex_pended_on</code>')} 找到下一個主人，繼續提高。這叫<b>順著等待鏈傳遞</b>。走完之後，high 才呼叫 <code>z_pend_curr</code> 睡下去。`)
  .fig(tbl('boost', 'B11 的情況：鏈長只有 1', ['步驟', 'low 的 prio', '說明'], [
    ['b-1', ['拿出 ready queue', '8', '暫時不在任何佇列']],
    ['b-2', ['改值後放回', '<b>4</b>', '現在比 mid(6) 重要'], 'hot'],
    ['b-3', ['low 沒在等鎖', '4', '迴圈結束'], 'ok'],
    ['b-4', ['（若 low 在等鎖）', '—', '換下一個主人重複']],
  ]))
  .aside('<code>MUTEX_CHAIN_WALK_MAX_HOPS</code> 是 16：最多追 16 層，避免在持有鎖時走太久。超過的主人不會被提高。死結偵測那段 <code>#if</code> 在 B11 沒有開啟。', { kind: 'deep' })
  .p('優先級繼承<b>只改排隊的順序</b>，不改誰擁有鎖。low 仍然要自己跑到 unlock 那一行，high 才拿得到。所以臨界區越長，high 等越久，繼承只保證「中間不會再被 mid 插隊」。實測時，high 用 mutex 只等約 30～40 ms，大約就是 low 剩下要做的那段工作。用 semaphore 等了約 130～140 ms，多出來的 100 ms 就是 mid 插隊的時間。')
  .aside('改了優先級之後，<code>resched</code> 會記下「需要重新選人」。不過 high 接著就在 <code>z_pend_curr</code> 睡著，換人本來就會發生。', { kind: 'deep' })
  .p('<code>adjust_owner_prio</code> 只在新值和目前值不同時才動作；迴圈裡另外用 <code>z_is_prio_higher</code> 擋掉「反而變不重要」的情況，所以繼承只會往高處走。如果之後又有一個更重要的人來等同一把鎖，同樣的流程會再跑一次，把主人再往上提。')
  .conclude('high 睡著之前把 low 從 8 提高到 4，並順著等待鏈一路往下做。', { proof: 'GDB：停在 <code>z_pend_curr</code> 時 <code>low prio=4 orig=8</code>；輸出 <code>pi_mutex: low_prio=4 order=HM</code>' })

  .verify('<p>同一段情節，只換鎖的種類：</p>', { fig: tbl('v', 'B11 的序列埠輸出', ['鎖', 'low 被看到的優先級', '完成順序', 'high 等了'], [
    ['v-s', ['semaphore', '8', 'mid 先', '約 130～140 ms'], 'bad'],
    ['v-m', ['mutex', '4', 'high 先', '約 30～40 ms'], 'ok'],
  ]) })
  .next('low 現在是 4。放掉鎖之後它必須退回原本的重要程度。如果它同時拿著兩把鎖，該退到哪裡？')
  .emit();
