// 第 2 回：mutex 的主人
const { chapter, r, tbl, APP, H, MUT } = require('./lib.js');

chapter(2)
  .recall('上回的 semaphore 只記數量：誰都可以 give，不管他有沒有拿過。')
  .section('記住現在是誰拿著', {
    goal: '知道 mutex 比 semaphore 多了哪兩個欄位。',
    problem: '要保護一段「一次只能一個人做」的程式。如果別人也能幫你解鎖，保護就沒意義了。要檢查「是不是本人」，鎖得記住什麼？' })
  .code({ file: H, fn: 'struct k_mutex {', to: 'sys_snode_t held_node;',
    focus: { w: { has: '_wait_q_t wait_q;', refs: ['m-w'] }, o: { has: 'struct k_thread *owner;', refs: ['m-o'] }, c: { has: 'uint32_t lock_count;', refs: ['m-c'] }, h: { has: 'sys_snode_t held_node;', refs: ['m-h'] } } })
  .p(`<b>mutex</b>（mutual exclusion，互斥）是一把有主人的鎖。${r('m-o', '<code>owner</code>')} 記主人，${r('m-c', '<code>lock_count</code>')} 記主人鎖了幾層。${r('m-h', '<code>held_node</code>')} 是第 4 回才會用到的串列節點。`)
  .fig({ type: 'struct', id: 'mx', name: 'struct k_mutex（B11：20 B）', fields: [
    { id: 'm-w', name: 'wait_q', type: '_wait_q_t', note: '等這把鎖的人' },
    { id: 'm-o', name: 'owner', type: 'struct k_thread *', note: 'NULL 表示沒人拿', cls: 'hot' },
    { id: 'm-c', name: 'lock_count', type: 'uint32_t', note: '重複上鎖的層數' },
    { id: 'm-h', name: 'held_node', type: 'sys_snode_t', note: '掛在主人的「我拿著哪些鎖」串列上', cls: 'dim' },
  ] })
  .p('所有 mutex 共用一把核心內部的 spinlock，名字就叫 <code>mutex_lock</code>。原始碼註解說明理由：處理優先級時要讀寫別的 mutex 的欄位。', { cite: [MUT, 'static struct k_spinlock mutex_lock;', 75] })
  .aside('像只有一把的廁所鑰匙：拿到鑰匙的人進去，出來後交給下一位。', { kind: 'analogy', limit: '真的鑰匙可以被別人撿走歸還；mutex 只接受主人本人解鎖。鑰匙也不會讓拿著它的人走得更快，mutex 會（第 3 回）。' })
  .p('和 semaphore 比一比：兩者都有一條等待隊伍，差別在「自己的資料」。semaphore 記的是「還剩幾個」，mutex 記的是「在誰手上」。有了後者，核心才能檢查解鎖的人、讓同一人重複上鎖，以及知道等待者其實是在等哪一個執行緒。')
  .p('因此 mutex 只能在執行緒裡用。中斷處理函式不是任何執行緒，沒有辦法當主人，原始碼在上鎖和解鎖開頭都用 assert 檢查這件事。assert 是除錯用的檢查，B11 沒有開啟，所以這裡不會替你擋下。', { cite: [MUT, '__ASSERT(!arch_is_in_isr(), "mutexes cannot be used inside ISRs");', 209] })
  .conclude('mutex 是 wait_q 加上 owner 和 lock_count，B11 上共 20 B。', { proof: 'GDB：<code>sizeof(k_mutex)=20</code>（<code>verify/ch08-sem.gdb</code>）' })

  .section('讓主人可以重複上鎖', {
    goal: '看懂 lock 和 unlock 怎麼數層數。',
    problem: '函式 A 上鎖後呼叫函式 B，B 也要同一把鎖。如果 B 只看到「已經有人拿了」就去睡，它等的正是自己，永遠醒不來。' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_lock(struct k_mutex *mutex, k_timeout_t timeout)',
    from: 'key = k_spin_lock(&mutex_lock);', to: 'mutex->owner = _current;',
    title: '上鎖的快路',
    focus: { cond: { has: 'if (likely((mutex->lock_count == 0U) || (mutex->owner == _current))) {', refs: ['l-1', 'l-2'] }, inc: { has: 'mutex->lock_count++;', refs: ['l-1', 'l-2'] } } })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'if (mutex->lock_count > 1U) {', to: 'goto k_mutex_unlock_return;',
    title: '解鎖：還有外層就只減 1', focus: { dec: { has: 'mutex->lock_count--;', refs: ['l-3'] } } })
  .p('上鎖的條件是「沒人拿」<b>或</b>「拿的人就是我」。兩種情況都只是層數加 1、寫下主人，立刻回傳 0。解鎖時層數大於 1 就只減 1，鎖還是你的。')
  .fig(tbl('lv', 'main 鎖兩次、解兩次', ['動作', 'owner', 'lock_count'], [
    ['l-1', ['第 1 次 lock', 'main', '1']],
    ['l-2', ['第 2 次 lock', 'main', '2'], 'hot'],
    ['l-3', ['第 1 次 unlock', 'main', '1']],
    ['l-4', ['第 2 次 unlock', '交給等待者或 NULL', '交接時是 1']],
  ], '最後一列在「解開時直接交給排頭」那一節解釋。'))
  .p('每一次 lock 都要對應一次 unlock。少解一次，<code>lock_count</code> 停在 1，其他等的人永遠拿不到。這個計數器沒有上限檢查，正常程式的巢狀深度遠低於它的範圍。')
  .conclude('主人重複上鎖只讓 lock_count 加 1；要解同樣多次才真的放開。', { proof: 'GDB：<code>locked twice: lock_count=2</code>；解一次後 <code>owner is main=1 count=1</code>' })

  .section('擋掉不是主人的解鎖', {
    goal: '看到別人呼叫 unlock 會得到什麼。',
    problem: '另一個執行緒呼叫 <code>k_mutex_unlock</code> 去解一把不屬於它的鎖。核心要怎麼回應？' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'CHECKIF(mutex->owner == NULL) {', to: 'return -EPERM;',
    focus: { n: { has: 'return -EINVAL;', refs: ['c-1'] }, p: { has: 'CHECKIF(mutex->owner != _current) {', refs: ['c-2'] } } })
  .p('<code>CHECKIF</code> 是 Zephyr 的檢查巨集，B11 的設定下它就是一般的 <code>if</code>。兩種情況都直接回傳錯誤碼，什麼都不改。', { cite: ['zephyr/include/zephyr/sys/check.h', '#define CHECKIF(expr)', 30] })
  .code({ file: APP, fn: 'static void other_entry(void *p1, void *p2, void *p3)', title: '範例：不是主人的執行緒先試著解鎖，再排隊',
    focus: { u: { has: 'other_unlock_ret = k_mutex_unlock(&own_mutex);', refs: ['c-2'] } } })
  .fig(tbl('perm', 'unlock 的檢查', ['情況', '回傳'], [
    ['c-1', ['鎖沒有主人', '<code>-EINVAL</code>']],
    ['c-2', ['主人是別人', '<code>-EPERM</code>（-1）'], 'bad'],
    ['c-3', ['主人是自己', '0'], 'ok'],
  ]))
  .p('這裡回傳錯誤碼，而不是讓系統停下來，所以呼叫端<b>要自己看回傳值</b>。忽略它的話，程式會以為鎖已經放開，實際上沒有。範例的 <code>other_entry</code> 試完之後接著呼叫 <code>k_mutex_lock</code>，因為鎖還在 main 手上，它就排進 <code>wait_q</code> 睡著，下一節看它怎麼被叫醒。')
  .conclude('不是主人的 unlock 回傳 -EPERM，鎖維持原狀。', { proof: '輸出 <code>mutex: … other_unlock=-1 still_mine=1 …</code>' })

  .section('解開時直接交給排頭', {
    goal: '知道最後一層解開時，鎖怎麼換主人。',
    problem: '鎖解開時有人在排隊。如果只把 owner 清成 NULL 再叫醒他，他還沒跑到之前，第三個人可能先把鎖搶走。' })
  .code({ file: MUT, fn: 'int z_impl_k_mutex_unlock(struct k_mutex *mutex)', from: 'LOCK_SCHED_SPINLOCK {', to: 'mutex->lock_count = 0U;',
    skip: [['LOG_DBG("new owner of mutex %p', 'mutex, new_owner, new_owner'], ['/*', '*/', 483]],
    focus: {
      t: { has: 'new_owner = z_unpend_first_thread_locked(&mutex->wait_q);', refs: ['h-1'] },
      o: { has: 'mutex->owner = new_owner;', refs: ['h-2'] },
      r: { has: 'z_sched_ready_locked(new_owner);', refs: ['h-3'] },
      z: { has: 'mutex->lock_count = 0U;', refs: ['h-4'] },
    } })
  .p(`做法是<b>先換主人、再叫醒</b>。${r('h-1', '取出排頭')}後立刻把 ${r('h-2', '<code>owner</code> 寫成他')}，再${r('h-3', '放回 ready queue')}。他醒來時鎖已經是他的，不用再搶。<code>lock_count</code> 沒有歸零，保持 1。`)
  .fig(tbl('hand', '交接（範例：等待者是 t_mid）', ['步驟', 'owner', '等待者'], [
    ['h-1', ['取出排頭', 'main', '離開 wait_q']],
    ['h-2', ['換主人', 't_mid', '還沒跑'], 'hot'],
    ['h-3', ['放回 ready queue', 't_mid', '可以排程'], 'ok'],
    ['h-4', ['（沒人排隊時）', 'NULL，count 0', '—']],
  ]))
  .p('注意 <code>lock_count > 1</code> 那條路不需要拿 <code>mutex_lock</code>：層數只有主人自己會改。走到最後一層才需要上鎖，因為接下來要動 wait queue 和 <code>owner</code>。取出排頭和寫好回傳值都在排程器的鎖裡完成，避免他的逾時計時同時把他叫醒。')
  .conclude('解開最後一層時，核心直接把排頭設成新主人再叫醒他，中間沒有無主的空檔。', { proof: 'GDB：unlock 返回時 <code>owner is waiter=1 count=1 head empty=1</code>' })

  .section('選對工具：數量還是主人', {
    goal: '知道什麼情況用 semaphore，什麼情況用 mutex。',
    problem: '兩者都能讓「第二個人等一下」。寫程式時面對一個需要保護或等待的情況，要用哪一個？' })
  .p('問自己兩個問題。第一個：<b>一次只能一個人用嗎？</b>可以好幾個人同時用，就用 semaphore 數名額，例如上一回的 2 個 DMA 通道。只能一個人用，再問第二個：<b>放開的人一定是拿的人嗎？</b>是的話，這是在保護一段程式，用 mutex。不是的話，這是一方通知另一方，用 semaphore，例如中斷處理函式 give、工作執行緒 take。')
  .fig(tbl('pick', 'semaphore 和 mutex', ['問題', 'k_sem', 'k_mutex'], [
    ['p-1', ['記什麼', '剩幾個名額', '主人和層數']],
    ['p-2', ['誰能放', '任何人', '只有主人']],
    ['p-3', ['中斷裡能放嗎', '能', '不能']],
    ['p-4', ['同一人拿兩次', '扣掉兩個名額', '層數變 2']],
    ['p-5', ['會提高拿著的人的優先級嗎', '不會', '會（第 3 回）'], 'hot'],
  ]))
  .p('如果用初始值 1、上限 1 的 semaphore 當鎖，上面的第 2、4、5 列都沒有保護：別人可以替你解開、自己拿兩次會卡死、重要的人可能被不相干的人拖住。')
  .conclude('保護一段程式用 mutex；通知事件或管理數量用 semaphore。', { proof: '對照第 1、2 回的輸出：semaphore 由 main 直接 give，mutex 由非主人 unlock 得到 <code>-1</code>' })

  .verify('<p>GDB 追同一次執行（<code>verify/ch08-sem.gdb</code>）：</p>', { fig: tbl('v', 'own_mutex 的變化', ['時間點', 'owner', 'lock_count'], [
    ['v1', ['main 鎖兩次後', 'main', '2']],
    ['v2', ['main 解一次後', 'main', '1']],
    ['v3', ['main 解兩次後', 't_mid', '1'], 'ok'],
  ]) })
  .next('mutex 知道主人是誰，就能做一件 semaphore 做不到的事：當重要的人在等時，<b>讓主人暫時變重要</b>。下一回先看不這麼做會出什麼事。')
  .emit();
