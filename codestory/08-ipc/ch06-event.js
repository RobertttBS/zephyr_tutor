// 第 6 回：event
const { chapter, r, tbl, APP, H, EV } = require('./lib.js');

chapter(6)
  .recall('condvar 只能通知「有事發生」，發生什麼事要自己記。')
  .section('用 32 個位元記住發生過哪些事', {
    goal: '知道 k_event 裡存了什麼。',
    problem: '一個執行緒要等「網路好了」和「感測器好了」兩件事。每件事只需要記「發生了沒」，而且要記得住：先發生、後來才去等，也要看得到。' })
  .code({ file: H, fn: 'struct k_event {', to: 'struct k_spinlock lock;',
    focus: { w: { has: '_wait_q_t         wait_q;', refs: ['e-w'] }, e: { has: 'uint32_t          events;', refs: ['e-e'] } } })
  .p(`<b>event</b> 物件有一個 ${r('e-e', '32 位元的 <code>events</code>')}，每個位元代表一件事，由你定義。例如位元 0 是網路（值 <code>0x1</code>）、位元 1 是感測器（值 <code>0x2</code>），${r('e-w', '等的人')}用 <code>0x3</code> 表示兩件都有興趣。`)
  .fig({ type: 'queue', id: 'bits', title: 'events 的低 4 個位元（post 0x1 之後）', slots: [
    { id: 'e-w', label: '0', idx: 'bit 3', cls: 'dim' }, { id: 'bit2', label: '0', idx: 'bit 2', cls: 'dim' },
    { id: 'bit1', label: '0', idx: 'bit 1' }, { id: 'e-e', label: '1', idx: 'bit 0', cls: 'hot' } ] })
  .p('<b>位元運算</b>只需要記兩個：<code>a | b</code> 把兩邊的 1 合起來，<code>a &amp; b</code> 只留下兩邊都是 1 的位元。')
  .p('和 semaphore 的差別：semaphore 記「次數」，give 兩次可以 take 兩次。event 只記「有或沒有」，同一個位元 post 兩次和一次沒有差別。需要數次數時不能用 event。')
  .aside('像一排指示燈：每盞代表一件事，亮了就一直亮，路過的人看一眼就知道。', { kind: 'analogy', limit: '指示燈只能用眼睛看；event 還能讓人睡著等某些燈亮，亮的那一刻核心主動叫醒他。' })
  .conclude('k_event 是一條等待隊伍加上一個記錄事件的 32 位元整數。', { proof: 'GDB：第一次 post 前 <code>events=0x0</code>（<code>verify/ch08-cvev.gdb</code>）' })

  .section('讓每個等的人說清楚要什麼', {
    goal: '看懂 wait 怎麼判斷要不要睡。',
    problem: '兩個執行緒都關心 <code>0x3</code>：一個「任一個發生就好」，一個「兩個都要」。事件發生時，核心要替睡著的人判斷，所以睡之前要留下什麼？' })
  .code({ file: EV, fn: 'static uint32_t are_wait_conditions_met(uint32_t desired, uint32_t current,',
    focus: { m: { has: 'uint32_t match = current & desired;', refs: ['c-m'] }, all: { has: 'if ((wait_condition == K_EVENT_WAIT_ALL) && (match != desired)) {', refs: ['c-a'] } } })
  .fig(tbl('cond', 'events = 0x1、desired = 0x3 時', ['等法', '結果'], [
    ['c-m', ['任一個（any）', 'match = 0x1，條件成立'], 'ok'],
    ['c-a', ['全部（all）', 'match 不等於 0x3，回傳 0'], 'bad'],
  ]))
  .code({ file: EV, fn: 'static uint32_t k_event_wait_internal(struct k_event *event, uint32_t events,', from: 'thread->events = events;', to: 'if (z_pend_curr(&event->lock, key, &event->wait_q, timeout) == 0) {',
    skip: [['SYS_PORT_TRACING_OBJ_FUNC_BLOCKING(k_event, wait, event, events,', 'options, timeout);']],
    focus: { sv: { has: 'thread->events = events;', refs: ['c-s'] }, op: { has: 'thread->event_options = options;', refs: ['c-s'] } } })
  .p(`條件已經成立就直接回傳。不成立且願意等，就把「想要的位元」和「任一或全部」${r('c-s', '寫在自己的執行緒結構上')}，再睡。`)
  .fig(tbl('store', '兩個睡著的人（GDB）', ['執行緒', 'events', 'event_options'], [
    ['c-s', ['t_mid（any）', '0x3', '0x0']],
    ['c-s2', ['t_low（all）', '0x3', '0x1']],
  ]))
  .p('判斷用的 <code>match</code> 是「我想要的」和「目前有的」交集。any 只要交集不是 0；all 要求交集等於我想要的全部。回傳的就是這個交集，所以呼叫者能知道到底是哪幾件事讓他醒來。回傳 0 代表逾時或沒有等到。')
  .conclude('睡之前把想要的位元和條件種類寫在自己的 thread 上，讓發事件的人代為判斷。', { proof: 'GDB：<code>mid wants=0x3 opt=0x0 low wants=0x3 opt=0x1</code>' })

  .section('發事件時逐一檢查每個等的人', {
    goal: '看到一次 post 只叫醒條件成立的人。',
    problem: '前面的物件叫醒人只看排頭。event 不行：排頭的條件不成立，後面的人可能成立。' })
  .code({ file: EV, fn: 'static uint32_t k_event_post_internal(struct k_event *event, uint32_t events,', from: 'previous_events = event->events & events_mask;', to: 'z_reschedule(&event->lock, key);',
    skip: [['/*', '*/', 195], ['#ifdef CONFIG_WAITQ_SCALABLE', '#endif /* CONFIG_WAITQ_SCALABLE */']],
    focus: {
      or: { has: 'events = (event->events & ~events_mask) |', refs: ['p-1'] },
      wk: { has: 'z_sched_waitq_walk(&event->wait_q, event_walk_op, EVENT_POST_WALK_OP_FN, &data);', refs: ['p-2'] },
      kp: { has: 'event->events = data.events & ~data.clear_events;', refs: ['p-3'] },
    } })
  .code({ file: EV, fn: 'static int event_walk_op(struct k_thread *thread, void *data)', from: 'match = are_wait_conditions_met(thread->events, event_data->events,', to: 'z_sched_wake_thread_locked(thread);',
    skip: [['/*', '*/', 150], ['/*', '*/', 163]],
    focus: { st: { has: 'thread->events = match;', refs: ['p-4'] } } })
  .p(`post 先${r('p-1', '把新位元併進舊的')}，再${r('p-2', '走完整條隊伍')}。每個條件成立的人，${r('p-4', '收到的位元寫回他的 <code>thread-&gt;events</code>')}並叫醒。事件本身${r('p-3', '保留下來')}，除非某人要求取走。`)
  .fig(tbl('post', '兩次 post（B11）', ['呼叫', 'events', 'any（t_mid）', 'all（t_low）'], [
    ['p-1', ['post 0x1', '0x1', '醒，拿到 0x1', '繼續睡'], 'hot'],
    ['p-2', ['post 0x2', '0x3', '已結束', '醒，拿到 0x3'], 'ok'],
    ['p-3', ['之後', '0x3（還在）', '—', '—']],
    ['p-4', ['寫回的值', '—', '0x1', '0x3']],
  ]))
  .p('因為走訪時持有排程器的鎖，所有符合條件的人在同一時刻變成 ready，不會出現「先醒的人已經跑起來、後面的還沒檢查」。之後誰先執行，由優先級決定。走訪時間和等待人數成正比，這是「一次叫多個人」必須付的代價。')
  .p('post 可以從中斷處理函式呼叫。另外還有 <code>k_event_set</code>（整個覆蓋）和 <code>k_event_clear</code>（清掉指定位元），三者都走同一個內部函式，只差 <code>events_mask</code>。')
  .p('範例的順序值得注意：main 建立兩個等待者後先睡 10 ms，讓它們真的排進隊伍。如果 main 一建立完就 post，位元會先記在 <code>events</code>，等待者後來執行 wait 時發現條件已成立，根本不會睡。兩種時序都能拿到事件，這是 event 和 condvar 最大的不同。')
  .conclude('post 走訪所有等待者，只叫醒條件成立的人，事件位元留著。', { proof: '輸出 <code>event: after_1 any=0x1 all=0x0 after_2 all=0x3 left=0x3</code>' })

  .section('小心 reset 參數清掉舊事件', {
    goal: '看到帶 reset 的 wait 會先把記錄歸零。',
    problem: '事件留著不清，下一輪 wait 會立刻成立。那用 <code>reset = true</code> 清掉如何？它清的時機在哪裡？' })
  .code({ file: EV, fn: 'static uint32_t k_event_wait_internal(struct k_event *event, uint32_t events,', from: 'if (options & K_EVENT_OPTION_RESET) {', to: 'event->events = 0;',
    focus: { z: { has: 'event->events = 0;', refs: ['z-1'] } } })
  .p(`清除發生在${r('z-1', '檢查條件之前')}。所以呼叫前已經發生、還沒處理的事件也會一起丟掉。需要「取走收到的那幾個位元」時，API 另有 <code>k_event_wait_safe</code>，它只清掉符合的位元。`, { cite: [H, '__syscall uint32_t k_event_wait_safe(struct k_event *event, uint32_t events,', 3057] })
  .fig(tbl('rs', 'events = 0x3 時呼叫 wait(0x1, reset=true, 10 ms)', ['步驟', 'events', '結果'], [
    ['z-0', ['呼叫前', '0x3', '—']],
    ['z-1', ['先清除', '0x0', '舊事件消失'], 'bad'],
    ['z-2', ['檢查、等待', '0x0', '逾時，回傳 0']],
  ]))
  .p('一個常見寫法是：醒來處理完之後，用 <code>k_event_clear</code> 清掉自己處理過的位元。如果清除和下一次 post 中間沒有保護，仍可能清掉一個還沒看到的新事件，這也是 <code>_safe</code> 版本存在的理由：在同一次上鎖裡回傳並清除。')
  .conclude('reset=true 是「先丟掉舊的，只等之後新的」。', { proof: '輸出 <code>event_reset: got=0x0 left=0x0</code>' })

  .verify('<p>B11 的兩行輸出：</p>', { fig: tbl('v', '序列埠輸出', ['輸出', '說明'], [
    ['v1', ['<code>event: after_1 any=0x1 all=0x0 after_2 all=0x3 left=0x3</code>', '各自判斷；事件保留']],
    ['v2', ['<code>event_reset: got=0x0 left=0x0</code>', 'reset 丟掉舊事件']],
  ]) })
  .next('通知和保護講完了。接下來要<b>傳資料</b>。第一個問題：不配置記憶體，怎麼排一串資料？')
  .emit();
