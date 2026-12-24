// 第 2 回：挑最深、又來得及回來的狀態
const { P, series, r, PM, POL, DTS } = require('./common.js');
const ST = 'zephyr/include/zephyr/pm/state.h';
const TBL = { type: 'table', id: 'st', title: '範例的 3 個狀態（教材自製的數字）',
  cols: ['節點', '狀態名稱', '最短停留', '醒來延遲', '門檻'],
  rows: [ { id: 's-nap', cells: ['<code>nap</code>', 'runtime-idle', '30000 µs', '0 µs', '<b>3 tick</b>'] },
          { id: 's-doze', cells: ['<code>doze</code>', 'suspend-to-idle', '100000 µs', '10000 µs', '<b>11 tick</b>'] },
          { id: 's-deep', cells: ['<code>deep</code>', 'standby', '500000 µs', '20000 µs', '<b>52 tick</b>'] } ] };

P.chapter({ series, n: 2 })
  .recall('上回說到，idle thread 關中斷，算出離下一個 timeout 還有幾個 tick，交給 <code>pm_system_suspend</code>。現在輪到 PM 挑狀態。')
  // ── 1 ──
  .section('列出這顆晶片能睡的幾種深度', {
    goal: '讓核心在編譯時就有一份由淺到深的狀態清單。',
    problem: '每顆晶片能睡的方式不一樣，核心不可能寫死。需要有人用固定格式告訴核心：有哪幾種、各要停多久才划算、醒來要多久。Zephyr 用 devicetree（Ch2 的硬體描述檔）來寫。' })
  .code({ file: DTS, fn: 'power-states {', end: 'cpu-power-states = <&nap &doze &deep>;', title: '範例的 overlay',
    focus: { a: { has: 'min-residency-us = <30000>;', refs: ['s-nap'] },
             b: { has: 'min-residency-us = <100000>;', refs: ['s-doze'] },
             c: { has: 'min-residency-us = <500000>;', refs: ['s-deep'] },
             o: { has: 'cpu-power-states = <&nap &doze &deep>;' } } })
  .p('<b>overlay</b> 是疊加在板子 devicetree 上的修改檔。<code>min-residency-us</code> 是「進去之後至少要待多久才划算」，<code>exit-latency-us</code> 是「醒來要花多久」。最後一行把 3 個狀態依<b>淺到深</b>掛到 CPU 上。狀態名稱是 Zephyr 定義的固定字串，時間數字是範例為了實驗選的。')
  .p('逐行看其中一個節點：<code>nap: nap</code> 的前一個 <code>nap</code> 是標籤（讓別處用 <code>&amp;nap</code> 指到它），後一個是節點名稱。<code>compatible = "zephyr,power-state"</code> 說明這個節點的格式。<code>&amp;{/cpus/cpu@0}</code> 是用路徑指到板子已經定義好的 CPU 節點，只替它補一個屬性。')
  .aside('<p><b>runtime-idle</b>、<b>suspend-to-idle</b>、<b>standby</b> 依序是越來越深的睡眠。名稱只告訴系統「這大概是哪一級」，實際關掉哪些時脈和電源，由各晶片的 <code>pm_state_set</code> 決定。</p>', { kind: 'note', title: '三個名稱代表什麼' })
  .fig(TBL)
  .p('編譯時，一個巨集把每個節點變成 C 結構的初始值，執行期不需要解析任何文字：')
  .code({ file: ST, fn: '#define PM_STATE_INFO_DT_INIT(node_id)', end: '}', from: '#define PM_STATE_INFO_DT_INIT(node_id)', to: '.pm_device_disabled = DT_PROP(node_id, zephyr_pm_device_disabled),',
    title: '一個節點變成一個 struct pm_state_info（節錄）' })
  .conclude('3 個狀態在編譯期變成一個 struct pm_state_info 陣列，順序跟 cpu-power-states 一樣，由淺到深。',
    { proof: 'GDB 印出陣列：<code>min_us=30000,100000,500000 exit_us=0,10000,20000</code>（<code>verify/ch12-policy.gdb</code>）' })

  // ── 2 ──
  .section('由淺到深挑出最深的那一個', {
    goal: '從清單裡選出「時間夠用」的最深狀態。',
    problem: '剩 31 個 tick 時，淺睡夠用，深睡也許省更多但會超時。規則要同時滿足兩件事：停留得夠久才划算，而且來得及在 timeout 到期前醒來。所以要比較的是<b>兩個時間相加</b>。' })
  .code({ file: POL, fn: 'const struct pm_state_info *pm_policy_next_state(uint8_t cpu, int32_t ticks)',
    focus: { sum: { has: 'uint32_t min_residency_us = state->min_residency_us + state->exit_latency_us;', refs: ['s-nap', 's-doze', 's-deep'] },
             conv: { has: 'min_residency_ticks = k_us_to_ticks_ceil32(min_residency_us);' },
             brk: { has: 'if (ticks < min_residency_ticks) {' },
             av: { has: 'if (!pm_policy_state_is_available(state->state, state->substate_id)) {' },
             out: { has: 'out_state = state;' } } })
  .p('迴圈由淺到深走。每個狀態把停留時間加醒來延遲，換成 tick（無條件進位），這就是<b>門檻</b>。剩下的 tick 比門檻少，就 <code>break</code>：更深的門檻只會更高，不用看了。通過的狀態先記在 <code>out_state</code>，下一圈有更深的就蓋掉它。<code>is_available</code> 那行是「有沒有人不准用」，留到下一回。')
  .fig(TBL)
  .fig({ type: 'table', id: 'res', title: '剩下的 tick 決定結果（GDB，B15）',
    cols: ['剩下', '3 tick 門檻', '11 tick 門檻', '52 tick 門檻', '結果'],
    rows: [ { id: 'r2', cells: ['2', '不夠', '', '', '沒有狀態'] },
            { id: 'r6', cells: ['6', '過', '不夠', '', 'runtime-idle'], cls: 'ok' },
            { id: 'r31', cells: ['31', '過', '過', '不夠', 'suspend-to-idle'], cls: 'ok' },
            { id: 'r81', cells: ['81', '過', '過', '過', 'standby'], cls: 'ok' } ] })
  .aside('<p>這段 <code>break</code> 依賴清單由淺到深。把深的狀態寫在前面，剩下時間較短時會在第一個就跳出，淺狀態永遠看不到。</p>', { kind: 'warn', title: '順序寫反會怎樣' })
  .p('用 C 行走一次：剩 31 個 tick。第 1 圈比 <code>nap</code>，31 不小於 3，<code>out_state = nap</code>。第 2 圈比 <code>doze</code>，31 不小於 11，<code>out_state</code> 改成 <code>doze</code>。第 3 圈比 <code>deep</code>，31 小於 52，跳出。回傳 <code>doze</code>。這裡的 100 ms 加 10 ms 是 110 ms，每個 tick 10 ms，所以是 11 個 tick。')
  .conclude('門檻是最短停留加醒來延遲；policy 由淺到深走訪，回傳最後一個通過的狀態。',
    { proof: 'GDB：<code>ticks=6</code> 後 <code>state=1</code>、<code>ticks=31</code> 後 <code>state=2</code>、<code>ticks=81</code> 後 <code>state=3</code>（<code>verify/ch12-policy.gdb</code>）。<code>enum pm_state</code> 的 1、2、3 是 runtime-idle、suspend-to-idle、standby' })

  // ── 3 ──
  .section('沒有一個划算時放棄', {
    goal: '剩下時間太短時，乾脆告訴 idle 自己處理。',
    problem: '剩 2 個 tick 時，連最淺的狀態門檻（3）都不到。PM 不能硬選一個，要有辦法說「這次不做」。' })
  .code({ file: PM, fn: 'bool pm_system_suspend(int32_t kernel_ticks)', from: 'key = k_spin_lock(&pm_forced_state_lock);', to: 'return false;', toNear: 242,
    title: 'pm_system_suspend（挑狀態的部分）（節錄）',
    focus: { f: { has: 'if (z_cpus_pm_forced_state[id] != NULL) {' },
             p: { has: 'z_cpus_pm_state[id] = pm_policy_next_state(id, ticks);', refs: ['sm-pick'] },
             n: { has: 'if (z_cpus_pm_state[id] == NULL) {', refs: ['sm-no'] } } })
  .p(`正常情況呼叫${r('sm-pick', ' policy')}，結果記在 <code>z_cpus_pm_state</code>。沒有挑到就是 <code>NULL</code>，${r('sm-no', '回傳 <code>false</code>')}，idle 走 <code>k_cpu_idle</code>。上面的 <code>if</code> 是另一條路：應用程式可以用 <code>pm_state_force</code> 指定下一次要進哪個狀態，指定了就不問 policy。範例沒有用。`,
     { cite: [PM, 'bool pm_state_force(uint8_t cpu, const struct pm_state_info *info)'] })
  .fig({ type: 'flow', id: 'sm', title: '挑狀態的結果',
    nodes: [ { id: 'sm-in', label: '剩下的 tick', kind: 'mem', col: 0, row: 0 },
             { id: 'sm-pick', label: 'policy', sub: 'pm_policy_next_state', kind: 'code', col: 1, row: 0 },
             { id: 'sm-yes', label: '記下狀態', sub: 'z_cpus_pm_state', kind: 'ok', col: 2, row: 0 },
             { id: 'sm-no', label: 'return false', sub: 'idle 走 k_cpu_idle', kind: 'bad', col: 1, row: 1 } ],
    edges: [ { from: 'sm-in', to: 'sm-pick', kind: 'call' }, { from: 'sm-pick', to: 'sm-yes', kind: 'pass' }, { from: 'sm-pick', to: 'sm-no', kind: 'drop', label: 'NULL' } ] })
  .aside('<p>Zephyr 也可以換掉整個規則：選 <code>CONFIG_PM_POLICY_CUSTOM</code> 後，由你自己實作 <code>pm_policy_next_state</code>。這個 build 用預設的 <code>CONFIG_PM_POLICY_DEFAULT</code>。</p>',
     { kind: 'deep', title: '進階（可跳過）：自己寫規則', })
  .p('注意 <code>false</code> 不是錯誤。它只代表「這次不值得」，下一次 idle 迴圈會拿新的 tick 數重新問一次。<code>pm_forced_state_lock</code> 這把 spinlock 保護「指定狀態」那個變數，因為別的執行緒可能正在寫它。')
  .conclude('沒有任何狀態通過門檻時 policy 回傳 NULL，pm_system_suspend 回傳 false。',
    { proof: '序列埠 <code>A sleep 10 ms -&gt; k_cpu_idle</code>；GDB：<code>ticks=2</code> 後 <code>-&gt; k_cpu_idle</code>（<code>verify/ch12-policy.gdb</code>）' })

  .verify('<p>同一份清單，4 個不同的剩餘時間得到 4 種結果：</p><pre>A sleep 10 ms -&gt; k_cpu_idle\nB sleep 50 ms -&gt; runtime-idle\nC sleep 300 ms -&gt; suspend-to-idle\nD sleep 800 ms -&gt; standby</pre><p>這是 <code>B15</code> 的序列埠輸出。三個名稱只說明核心選了誰；範例的 <code>pm_state_set</code> 對三者都只執行 <code>WFI</code>。</p>')
  .next('時間夠就選最深的。但有時候時間夠，仍然不該睡那麼深：某個裝置正在收資料，或應用程式要求很快回應。怎麼表達？')
  .emit();
