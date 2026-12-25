const { project, r, APP, SEM, TM, TH, THR } = require('./common.js');
const P = project('build-debug');

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // 1
  .section('先找到一個追蹤點', {
    goal: '認出核心原始碼裡的追蹤點長什麼樣子。',
    problem: '想知道「誰在什麼時候呼叫了 <code>k_sem_give</code>」，就得在核心函式裡插一段程式。但大部分產品不需要這種紀錄，多出來的程式會佔 flash、拖慢速度。核心要怎麼插，才能讓不需要的人一點都不用付？' })
  .p('範例程式做的事很簡單：<code>main</code> 呼叫 3 次 <code>k_sem_give</code>，一個叫 <code>worker</code> 的執行緒每次拿走一個。<b>執行緒</b>（thread）是一段可以被暫停、之後再繼續的程式；semaphore 是一個「名額計數器」，give 是放回一個名額（Ch8）。')
  .code({ file: SEM, fn: 'void z_impl_k_sem_give(struct k_sem *sem)',
    focus: {
      a: { has: 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem);', refs: ['f-in'] },
      b: { has: 'SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_sem, give, sem);', refs: ['f-out'] },
    } })
  .p(`函式開頭有 ${r('f-in', '進入點')}，結尾有 ${r('f-out', '離開點')}。這兩行全大寫的名字是<b>巨集</b>（macro）：編譯器真正編譯之前，前置處理器會先把它換成另一段文字。換成什麼，看設定而定。`)
  .fig({ type: 'flow', id: 'pts', title: 'k_sem_give 裡的兩個追蹤點',
    nodes: [
      { id: 'f-in', label: '進入點', sub: 'ENTER(k_sem, give, sem)', kind: 'code', col: 0, row: 0 },
      { id: 'f-mid', label: '原本的工作', sub: '叫醒人或 count+1', kind: 'code', col: 0, row: 1 },
      { id: 'f-out', label: '離開點', sub: 'EXIT(k_sem, give, sem)', kind: 'code', col: 0, row: 2 },
    ],
    edges: [{ from: 'f-in', to: 'f-mid', kind: 'call' }, { from: 'f-mid', to: 'f-out', kind: 'call' }] })
  .p('名字怎麼讀：<code>SYS_PORT_TRACING_</code> 是固定開頭；<code>OBJ_FUNC</code> 表示「某個核心物件的某個函式」；<code>ENTER</code> 是進入點。括號裡依序是物件種類、動作、物件本身。')
  .p('先猜一下最直覺的做法：放一個全域開關，每次寫成 <code>if (tracing_on) { 記錄(); }</code>。這樣即使開關是關的，晶片每次都得讀一次變數、做一次判斷，記錄函式也還是佔著 flash（存放程式的記憶體）。下一節的做法讓這三項成本都是零。')
  .fig({ type: 'table', id: 'ways', title: '兩種做法的比較',
    cols: ['做法', '關掉時，晶片執行什麼', '能不能開著電源時切換'],
    rows: [
      { cells: ['執行時的 <code>if</code>', '讀開關、判斷、跳過', '能'] },
      { cells: ['編譯前換掉巨集', '什麼都沒有', '不能，要重新 build'], cls: 'hot' },
    ] })
  .conclude('追蹤點是寫在核心函式裡的全大寫巨集，名字裡帶著物件種類（k_sem）和動作（give）。',
    { proof: '原始碼 <code>sem.c</code> 的 <code>z_impl_k_sem_give</code> 有 ENTER 和 EXIT 兩個巨集；同一個檔案的 take 也有這兩個，init 和 reset 用的是不分進出的 <code>SYS_PORT_TRACING_OBJ_FUNC</code>。', cite: [[SEM, 'SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, take, sem, timeout);'], [SEM, 'SYS_PORT_TRACING_OBJ_FUNC(k_sem, reset, sem);']] })

  // 2
  .section('讓它換成一段什麼都不做的文字', {
    goal: '看懂 CONFIG_TRACING 沒開時，巨集被換成什麼。',
    problem: '追蹤點寫死在原始碼裡，每個版本都看得到。要讓它「不存在」，只能靠前置處理器在編譯前換掉。換成什麼文字，才不會讓周圍的 C 語法壞掉，也不會多出任何指令？' })
  .p('一個 <code>.c</code> 檔要經過三步才變成晶片上的程式。巨集在<b>第一步</b>就處理完，後面的步驟根本看不到它原本的名字。')
  .fig({ type: 'flow', id: 'build', title: '原始碼到晶片',
    nodes: [
      { id: 'b-pre', label: '前置處理', sub: '換巨集、刪掉 #if 不成立的段落', kind: 'code', col: 0, row: 0 },
      { id: 'b-cc', label: '編譯', sub: '產生機器指令', kind: 'code', col: 0, row: 1 },
      { id: 'b-ld', label: '連結', sub: '接成 zephyr.elf', kind: 'code', col: 0, row: 2 },
    ],
    edges: [{ from: 'b-pre', to: 'b-cc', kind: 'data' }, { from: 'b-cc', to: 'b-ld', kind: 'data' }] })
  .p('Zephyr 用 <code>.config</code> 裡的設定開關功能。<code>B6</code> 沒有開 <code>CONFIG_TRACING</code>，前置處理器因此只看得到下面這一段。')
  .code({ file: TM, title: 'tracing_macros.h：tracing 關閉時的定義（節錄）', fn: '#if !defined(CONFIG_TRACING) && !defined(__DOXYGEN__)', end: '#else',
    focus: {
      e: { has: '#define SYS_PORT_TRACING_OBJ_FUNC_ENTER(obj_type, func, obj, ...) do { } while (false)', refs: ['t-e'] },
      x: { has: '#define SYS_PORT_TRACING_OBJ_FUNC_EXIT(obj_type, func, obj, ...) do { } while (false)', refs: ['t-x'] },
    } })
  .p('<code>do { } while (false)</code> 是一個執行 0 件事的迴圈。它的用途是讓 <code>XXX(a, b);</code> 換完之後仍然是一個完整的 C 敘述，放在 <code>if</code> 底下也不會出錯。編譯器看到它，不會產生任何指令。')
  .p('注意參數 <code>obj</code> 和 <code>...</code> 在右邊完全沒有出現。所以傳進去的式子<b>不會被計算</b>，不是「算了但沒用到」。')
  .fig({ type: 'table', id: 'sub', title: '前置處理器做的替換（B6）',
    cols: ['原始碼寫的', '編譯器看到的'],
    rows: [
      { id: 't-e', cells: ['<code>SYS_PORT_TRACING_OBJ_FUNC_ENTER(k_sem, give, sem);</code>', '<code>do { } while (false);</code>'] },
      { id: 't-x', cells: ['<code>SYS_PORT_TRACING_OBJ_FUNC_EXIT(k_sem, give, sem);</code>', '<code>do { } while (false);</code>'] },
    ] })
  .aside('<code>k_thread</code> 的切換追蹤是另一條路：<code>z_thread_mark_switched_in</code> 這類函式裡，用 <code>#ifdef CONFIG_TRACING</code> 直接把呼叫包起來。效果相同。', { kind: 'deep', title: '進階（可跳過）：另一種寫法' })
  .conclude('CONFIG_TRACING 沒開時，追蹤巨集整個換成 do { } while (false)，連參數都不計算。',
    { proof: '<code>build-debug/zephyr/.config</code> 寫著 <code># CONFIG_TRACING is not set</code>' })

  // 3
  .section('到機器碼裡確認', {
    goal: '用實際產出的機器碼證明追蹤點不佔任何指令。',
    problem: '巨集的定義只說明「應該」沒有成本。要確認的是最後燒進晶片的內容：函式裡有沒有多出呼叫、大小有沒有變。' })
  .p('<b>反組譯</b>是把編譯好的機器碼翻回組合語言。下表拿兩個版本的 <code>z_impl_k_sem_give</code> 比較：<code>B6</code> 沒開 tracing，<code>B18</code> 開了（下一回說明）。<code>bl</code> 是「呼叫函式」的指令。')
  .fig({ type: 'table', id: 'asm', title: 'k_sem_give 的機器碼（arm-zephyr-eabi-objdump -d）',
    cols: ['位置', 'B6（關）', 'B18（開）'],
    rows: [
      { id: 'a-lock', cells: ['上鎖之後', '直接讀 wait queue：<code>ldr r4, [r0]</code>', '<code>bl sys_trace_k_sem_give_enter</code>，才讀 wait queue'], cls: 'hot' },
      { id: 'a-end', cells: ['解鎖之後', '<code>pop</code> 返回', '跳到 <code>sys_trace_k_sem_give_exit</code>'], cls: 'hot' },
      { id: 'a-size', cells: ['函式大小', '<b>100</b> byte', '<b>112</b> byte'] },
    ] })
  .p('這 12 byte 不只是兩個呼叫指令。打開後，函式要在呼叫前後保住 <code>sem</code> 這個參數，所以多用了暫存器（CPU 裡的高速儲存格）。')
  .p('想自己看，執行下面的指令。<code>objdump -d</code> 印反組譯；<code>nm</code> 列出程式裡每個函式和變數的名字（稱為<b>符號</b>）。')
  .p('<pre style="white-space:pre-wrap;overflow-wrap:anywhere">cd ~/zephyrproject\nBIN=~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin\n$BIN/arm-zephyr-eabi-objdump -d \\\n  build-debug/zephyr/zephyr.elf |\n  grep -A40 \'&lt;z_impl_k_sem_give&gt;:\'</pre>')
  .conclude('在 B6，k_sem_give 是 100 byte，裡面沒有任何追蹤呼叫；打開 tracing 才變成 112 byte。',
    { proof: 'GDB：<code>sizeof give=100</code>（B6）和 <code>sizeof give=112</code>（B18），見 <code>verify/ch15-hook-off.gdb</code>、<code>ch15-hook-on.gdb</code>' })

  .verify('<p>用 <code>verify/run.sh ch15-hook-off</code> 量 B6。<code>B6</code> 的 ELF 裡也找不到任何 <code>sys_trace_</code> 開頭的符號：</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">arm-zephyr-eabi-nm build-debug/zephyr/zephyr.elf | grep sys_trace_   # 沒有輸出</pre>', { fig: {
    type: 'table', id: 'vt', title: '結果',
    cols: ['檢查', 'B6', 'B18'],
    rows: [
      { id: 'v1', cells: ['k_sem_give 大小', '100', '112'] },
      { id: 'v2', cells: ['<code>sys_trace_</code> 符號', '沒有', '有'] },
    ] } })
  .next('追蹤點關掉時什麼都不剩。下一回把它打開，看看一個全大寫的巨集怎麼一路走到你自己寫的函式。')
  .emit();
