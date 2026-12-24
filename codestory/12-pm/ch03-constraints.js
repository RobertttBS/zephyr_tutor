// 第 3 回：不准睡太深的兩種說法
const { P, series, r, PM, POL, LOCK, LAT, APP } = require('./common.js');
const EV = 'zephyr/subsys/pm/policy/policy_events.c';

P.chapter({ series, n: 3 })
  .recall('上回說到，policy 由淺到深比較門檻，回傳最後一個通過的狀態。迴圈裡還有一行 <code>pm_policy_state_is_available</code>，這一回看它擋下什麼。')
  // ── 1 ──
  .section('直接指名某個狀態現在不能用', {
    goal: '在一段時間內，讓 policy 跳過指定的狀態。',
    problem: '晶片進入很深的狀態時，某些周邊的時脈會停。驅動正在傳資料時，需要說「傳完之前別用那個狀態」，而且可能有好幾個驅動同時這樣說，先說完的那個不能把別人的要求撤掉。' })
  .aside('<p>一扇門上掛著名牌架，要用房間的人各掛一張牌，離開時拿走自己的。架上還有任何一張牌，清潔的人就不能關燈。</p>', { kind: 'analogy', title: '像掛牌子', limit: '名牌看得出是誰掛的；這裡只是一個數字，核心不知道是誰上的鎖，少解一次就永遠鎖著。' })
  .code({ file: APP, fn: 'int main(void)', from: 'pm_policy_state_lock_get(PM_STATE_STANDBY', to: 'pm_policy_state_lock_put(PM_STATE_STANDBY', title: '範例：鎖住 standby 後睡 800 ms' })
  .code({ file: LOCK, fn: 'void pm_policy_state_lock_get(enum pm_state state, uint8_t substate_id)',
    focus: { m: { has: 'unlock_mask &= ~BIT(i);', refs: ['m-un'] }, c: { has: 'lock_cnt[i]++;', refs: ['m-cnt'] } } })
  .p(`每個狀態有一個${r('m-cnt', '計數器 <code>lock_cnt[i]</code>')}。上鎖加 1，解鎖（<code>put</code>）減 1，回到 0 才算解除，所以好幾個使用者不會互相干擾。外層的 <code>for</code> 在找「狀態名稱和子編號都相符」的那一格；<code>substate_id</code> 用來分辨同一名稱下的多個變體，傳 <code>PM_ALL_SUBSTATES</code> 代表全部。整段修改用 spinlock 包住。<code>unlock_mask</code> 是同一件事的摘要：一個 bit 代表一個狀態，${r('m-un', '第一次上鎖時清掉那個 bit')}。查詢時只看計數器：`)
  .code({ file: LOCK, fn: 'bool pm_policy_state_is_available(enum pm_state state, uint8_t substate_id)', title: 'policy 迴圈裡問的那個函式',
    focus: { a: { has: 'return (atomic_get(&lock_cnt[i]) == 0) &&' }, b: { has: '(atomic_get(&latency_mask) & BIT(i));' } } })
  .fig({ type: 'table', id: 'mask', title: '鎖住 standby 時（GDB，B15）',
    cols: ['變數', 'nap', 'doze', 'deep'],
    rows: [ { id: 'm-cnt', cells: ['<code>lock_cnt</code>', '0', '0', '<b>1</b>'], cls: 'hot' },
            { id: 'm-un', cells: ['<code>unlock_mask</code> = <code>0x3</code>', '1', '1', '0'] } ] })
  .p('看範例的順序：<code>lock_get</code>、睡覺、<code>lock_put</code>。鎖住的期間 <code>main</code> 在睡，真正查詢鎖的是 idle thread。也就是說，鎖的人和檢查的人不是同一個執行緒，資料要放在兩邊都看得到的全域變數。')
  .conclude('鎖是每個狀態一個計數器；standby 的計數是 1 時 policy 跳過它，剩 81 個 tick 也只選到 suspend-to-idle。',
    { proof: 'GDB：<code>lock_cnt=0,0,1 unlock_mask=0x3 … state=2</code>；序列埠 <code>E lock sleep 800 ms -&gt; suspend-to-idle</code>（<code>verify/ch12-lock.gdb</code>）' })

  // ── 2 ──
  .section('改用醒來速度提出要求', {
    goal: '使用者只說「最多能等多久」，由核心推出哪些狀態不合格。',
    problem: '指名狀態需要知道晶片有哪些狀態。應用程式通常只知道自己的需求，例如「事件來了，5 ms 內要能反應」。要能用時間表達，再換算成狀態清單。' })
  .p('<b>latency</b>（延遲）在這裡指「事件發生到系統能開始處理之間隔多久」。睡得越深，這段時間越長。<code>pm_policy_latency_request_add</code> 的第二個參數單位是微秒（µs），5000 µs 就是 5 ms。要求物件 <code>req</code> 由呼叫者自己保管，撤銷時交回同一個。')
  .code({ file: APP, fn: 'int main(void)', from: 'pm_policy_latency_request_add(&req, 5000);', to: 'pm_policy_latency_request_remove(&req);', title: '範例：要求醒來延遲不超過 5000 µs' })
  .p('兩種限制可以同時存在，狀態要<b>兩邊都通過</b>才可用。')
  .p('兩種限制各有各的撤銷方式，忘了撤銷，較深的狀態就一直用不到，系統照常執行、只是比較耗電，不會出現任何錯誤訊息。所以深睡沒有發生時，先查有沒有人鎖住或提出了延遲要求。')
  .p('範例先提出要求，睡完再撤銷，所以只有 F 那一次睡眠受影響。')
  .p('每個要求掛在一條串列上，核心取<b>最小值</b>當作目前的限制，值有變時通知訂閱者。state lock 那一支程式訂閱了它：',
     { cite: [[LAT, 'static void update_max_latency(void)'], [LAT, '((int32_t)req->value_us < new_max_latency_us)) {']] })
  .code({ file: LOCK, fn: 'static void pm_policy_latency_update_locked(int32_t max_latency_us)', title: '限制改變時重算 mask',
    focus: { c: { has: 'if (substates[i].exit_latency_us > max_latency_us) {', refs: ['l-doze', 'l-deep'] }, k: { has: 'latency_mask &= ~BIT(i);', refs: ['l-mask'] } } })
  .fig({ type: 'table', id: 'lat', title: '限制 5000 µs 時（GDB，B15）',
    cols: ['狀態', '醒來延遲', '超過 5000？', 'latency_mask 的 bit'],
    rows: [ { id: 'l-nap', cells: ['nap', '0', '否', '1'], cls: 'ok' },
            { id: 'l-doze', cells: ['doze', '10000', '是', '0'], cls: 'bad' },
            { id: 'l-deep', cells: ['deep', '20000', '是', '0'], cls: 'bad' },
            { id: 'l-mask', cells: ['整體', '', '', '<code>0x1</code>'] } ] })
  .p('<code>mask</code> 是用一個整數的各個 bit 當開關：<code>0x1</code> 的二進位是 <code>001</code>，只有最右邊（第 0 個狀態 nap）是開的。沒有任何要求時，限制是 -1（<code>SYS_FOREVER_US</code>），比較時被當成很大的無號數，三個 bit 全開。')
  .aside('<p>state lock 和 latency request 解決同一類問題，差在誰需要知道晶片細節。寫驅動的人通常知道哪個狀態會關掉自己的時脈，適合指名狀態。寫應用程式的人通常只知道反應時間，適合提延遲上限；換一顆晶片，程式不用改。</p>', { kind: 'note', title: '什麼時候用哪一種' })
  .conclude('latency 要求比的是 exit-latency-us；超過限制的狀態在 latency_mask 裡被清掉。',
    { proof: 'GDB：<code>latency_mask=0x1 … max_latency_us=5000 state=1</code>；序列埠 <code>F latency sleep 800 ms -&gt; runtime-idle</code>（<code>verify/ch12-lock.gdb</code>）' })

  // ── 3 ──
  .section('在挑選之前先做兩個快速檢查', {
    goal: '看懂 policy 被呼叫前，PM 核心先處理的兩件事。',
    problem: '如果所有狀態都被禁止，走訪清單是白做工。另外，idle 給的 tick 只來自核心的 timeout；有些事件（例如某裝置固定時間要醒）核心的 timeout 串列裡沒有。' })
  .code({ file: PM, fn: 'bool pm_system_suspend(int32_t kernel_ticks)', from: 'if (!pm_policy_state_any_active()', to: 'ticks = ticks_expiring_sooner(kernel_ticks, events_ticks);',
    title: 'pm_system_suspend（開頭）',
    focus: { a: { has: 'if (!pm_policy_state_any_active() && (z_cpus_pm_forced_state[id] == NULL)) {', refs: ['q-any'] },
             e: { has: 'events_ticks = pm_policy_next_event_ticks();', refs: ['q-ev'] },
             m: { has: 'ticks = ticks_expiring_sooner(kernel_ticks, events_ticks);', refs: ['q-min'] } } })
  .p(`${r('q-any', '第一個檢查')}只看兩個 mask，沒有任何可用的狀態就直接回傳 <code>false</code>。接著${r('q-ev', '問有沒有預先登記的事件')}（<code>pm_policy_event_register</code> 登記的），和核心的 tick ${r('q-min', '取比較早的那個')}。「沒有事件」用 -1 表示，取較早者時會略過。範例沒有登記事件，所以結果就是 idle 給的數字。`,
     { cite: [[PM, 'if (ticks1 < 0) {'], [EV, 'int64_t ticks = -1;']] })
  .fig({ type: 'flow', id: 'quick', title: '挑狀態之前',
    nodes: [ { id: 'q-any', label: '還有狀態可用？', sub: 'pm_policy_state_any_active', kind: 'note', col: 0, row: 0 },
             { id: 'q-ev', label: '預定事件', sub: '沒有 = -1', kind: 'mem', col: 1, row: 0 },
             { id: 'q-min', label: '取較早者', sub: 'ticks', kind: 'code', col: 2, row: 0 },
             { id: 'q-no', label: 'return false', kind: 'bad', col: 0, row: 1 } ],
    edges: [ { from: 'q-any', to: 'q-ev', kind: 'pass', label: '有' }, { from: 'q-ev', to: 'q-min', kind: 'data' }, { from: 'q-any', to: 'q-no', kind: 'drop', label: '沒有' } ] })
  .p('舉例：核心的 timeout 說還有 81 個 tick，某驅動登記了一個 20 個 tick 後的事件，policy 拿到的就是 20，於是最多選 suspend-to-idle。事件只影響「選多深」，它本身不會設定鬧鐘。這是依原始碼讀出的行為，範例沒有跑這條路。')
  .conclude('PM 核心先排除「全部不可用」，再把核心 timeout 和預定事件取較早者，才交給 policy。',
    { proof: '範例沒有登記事件，policy 收到的 tick 跟 idle 給的相同：剩 81 個 tick 選到第 3 個狀態（<code>verify/ch12-policy.gdb</code>）。事件路徑只讀原始碼，未確認；確認方法：在範例呼叫 <code>pm_policy_event_register</code>，再停在 <code>pm_policy_next_state</code> 看 <code>ticks</code>' })

  .verify('<p>三次睡一樣久，限制不同，結果不同：</p>', { fig: { type: 'table', id: 'v', title: '同樣睡 800 ms（B15 序列埠）',
    cols: ['行', '限制', '結果'],
    rows: [ { cells: ['D', '無', 'standby'] }, { cells: ['E', '鎖住 standby', 'suspend-to-idle'] }, { cells: ['F', '延遲上限 5000 µs', 'runtime-idle'] } ] } })
  .next('狀態選好了。接下來要真的睡下去，醒來後還要把時鐘和通知收拾好。順序錯了，中斷服務程式可能在系統還沒醒完時就執行。')
  .emit();
