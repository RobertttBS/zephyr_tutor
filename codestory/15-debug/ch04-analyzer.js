const { project, r, APP, THR, TA } = require('./common.js');
const P = project('build-debug');

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回的記號只在堆疊已經寫爆後有反應。調整堆疊大小時，需要的是「最多用到多深」。<code>B6</code> 開了 <code>CONFIG_THREAD_ANALYZER</code>，範例呼叫一次 <code>thread_analyzer_print</code>。')

  // 1
  .section('先把整塊堆疊塗上顏色', {
    goal: '讓「沒用過」的位置事後認得出來。',
    problem: '堆疊用了又退回，事後目前的深度看不出曾經多深。而且沒用過的記憶體內容不固定，分不出是舊資料還是從沒寫過。' })
  .p('先建立直覺：想知道一杯水最高裝到哪裡，可以先在杯壁塗滿粉筆，水位到過的地方粉筆會被洗掉。事後看粉筆從哪裡開始消失，就知道最高水位。thread analyzer 對堆疊做的就是這件事。這個比喻的限制：堆疊是從高位址往低位址用，而且寫入的值如果剛好和「粉筆」一樣，就看不出來。')
  .p('使用它只需要一行 <code>thread_analyzer_print(0)</code>（參數是 CPU 編號），或開 <code>CONFIG_THREAD_ANALYZER_AUTO</code> 讓它定期自己印。', { cite: [TA, 'k_sleep(K_SECONDS(CONFIG_THREAD_ANALYZER_AUTO_INTERVAL));'] })
  .code({ file: THR, fn: 'static inline void fill_init_stack(char *buf_start, size_t buf_size)',
    focus: { m: { has: 'memset(buf_start, 0xaa, buf_size);', refs: ['f-all'] } } })
  .p(`<code>CONFIG_THREAD_ANALYZER</code> 會一併打開 <code>INIT_STACKS</code>。建立執行緒時，${r('f-all', '整塊堆疊')}先填成 <code>0xAA</code>。之後函式呼叫用到的位置會被覆蓋，而且退回後<b>不會還原</b>。`, { cite: ['zephyr/subsys/debug/thread_analyzer/Kconfig', 'select INIT_STACKS'] })
  .fig({ type: 'memory', id: 'fill', title: 'worker 的 512 byte 堆疊（左邊是低位址）',
    states: [
      { name: '剛建立', note: '全部是 0xAA。',
        regions: [{ id: 'f-all', label: '0xAA', sub: '512 B', w: 16, cls: 'free' }], ptrs: [], spans: [] },
      { name: '跑過之後', note: '高位址端被函式呼叫蓋掉；低的 160 byte 還是 0xAA。',
        regions: [
          { id: 'f-all', label: '0xAA', sub: '160 B', w: 5, cls: 'free' },
          { id: 'f-used', label: '寫過的內容', sub: '352 B', w: 11, cls: 'data' },
        ], ptrs: [], spans: [] },
    ] })
  .p('堆疊區的兩個邊界記在 <code>k_thread</code> 的 <code>stack_info</code>：<code>start</code> 是最低位址，<code>size</code> 是長度。分析時只靠這兩個值就能找到整塊堆疊。', { cite: ['zephyr/include/zephyr/kernel/thread.h', 'struct _thread_stack_info {'] })
  .p('為什麼是「退回後不會還原」：函式返回只是把堆疊指標移回去，原本寫進去的內容還留在記憶體裡。下一次呼叫才會再覆蓋。所以高水位的痕跡會一直保留。')
  .fig({ type: 'table', id: 'mark', title: '同一塊堆疊在三個時間點', cols: ['時間點', '堆疊指標', '最低端的 0xAA'],
    rows: [
      { cells: ['剛建立', '在最高端', '整塊'] },
      { cells: ['呼叫到最深', '下移很多', '只剩底部'], cls: 'hot' },
      { cells: ['全部返回之後', '回到高端', '仍然只剩底部'] },
    ] })
  .conclude('建立執行緒時整塊堆疊填 0xAA，用過的地方就不再是 0xAA。',
    { proof: 'GDB：<code>worker</code> 堆疊第一個不是 <code>0xAA</code> 的位置在 offset 160，值是 <code>0x18</code>' })

  // 2
  .section('從最底端數還剩多少顏色', {
    goal: '算出歷史最深用量。',
    problem: '塗好顏色之後，「最深到哪裡」等於「從最低位址往上，第一個被改過的位置」。要怎麼數？' })
  .code({ file: THR, fn: 'int z_stack_space_get(const uint8_t *stack_start, size_t size, size_t *unused_ptr)',
    from: 'for (size_t i = 0; i < size; i++) {', to: '*unused_ptr = unused;',
    focus: {
      c: { has: 'if ((checked_stack[i]) == 0xaaU) {', refs: ['cnt-u'] },
      b: { has: 'break;', refs: ['cnt-s'] },
    } })
  .p('函式開頭先取兩個值：要檢查的起點和長度。起點就是 <code>stack_info.start</code>，也就是最低位址。開了 sentinel 時，最低 4 byte 是記號不是塗料，程式會跳過它們再數。', { cite: ['zephyr/kernel/thread.c', 'checked_stack += 4;'] })
  .p(`一個 byte 一個 byte 往高位址看，${r('cnt-u', '是 0xAA 就加 1')}，${r('cnt-s', '遇到第一個不是的就停')}。結果是 <b>unused</b>；<b>used</b> 等於堆疊大小減掉它。`)
  .fig({ type: 'queue', id: 'cnt', slots: [
    { id: 'cnt-u', label: '0xAA', idx: '0', cls: 'free' },
    { id: 'cnt-1', label: '0xAA', idx: '1', cls: 'free' },
    { id: 'cnt-2', label: '…', idx: '', cls: 'free' },
    { id: 'cnt-3', label: '0xAA', idx: '159', cls: 'free' },
    { id: 'cnt-s', label: '0x18', idx: '160', cls: 'hot' },
    { id: 'cnt-4', label: '…', idx: '', cls: 'data' },
  ], ptrs: [{ id: 'cnt-p', label: '停在這裡', at: 4 }] })
  .aside('這是「看到的」深度。某個函式在堆疊上保留空間卻沒寫入，或寫入的值剛好是 <code>0xAA</code>，數出來會比實際少。沒執行到的程式路徑也量不到。', { kind: 'warn', title: '讀數字時要記得' })
  .p('為什麼從低往高數，不從高往低找：堆疊的使用是<b>不連續</b>的。函式可能保留一大塊空間卻只寫幾個 byte，中間會夾著沒被改過的 <code>0xAA</code>。從最低端數，只要遇到第一個改過的 byte 就停，中間的空洞不影響結果。')
  .fig({ type: 'memory', id: 'gap', title: '中間有空洞時', regions: [
      { id: 'g-free', label: '0xAA', sub: '數到這裡', w: 5, cls: 'free' },
      { id: 'g-a', label: '寫過', w: 3, cls: 'data' },
      { id: 'g-hole', label: '0xAA', sub: '空洞', w: 3, cls: 'dim' },
      { id: 'g-b', label: '寫過', w: 5, cls: 'data' },
    ], ptrs: [{ id: 'g-p', label: 'start', at: 'g-free' }],
    caption: '左邊是低位址。空洞算在 used 裡。' })
  .conclude('unused 是最低端連續的 0xAA 個數；worker 是 160，所以 used 是 512 − 160 = 352。',
    { proof: 'GDB：<code>worker size=512 unused=160 used=352</code>（<code>verify/ch15-analyzer.gdb</code>）' })

  // 3
  .section('把每個執行緒走一遍', {
    goal: '看懂分析器怎麼得到整張表。',
    problem: '單一執行緒會數了。系統裡有幾個執行緒，應用程式不一定知道（核心自己會建 idle）。還有中斷用的堆疊，它不屬於任何執行緒。' })
  .p('要走訪執行緒，核心得維護一份清單。這是 <code>CONFIG_THREAD_MONITOR</code> 做的事：每個執行緒建立時串進 <code>_kernel.threads</code>。analyzer 的設定會自動打開它。', { cite: ['zephyr/subsys/debug/thread_analyzer/Kconfig', 'select THREAD_MONITOR'] })
  .code({ file: TA, fn: 'static void thread_analyzer_internal(struct ta_cb_user_data *ta_ctx)',
    focus: {
      f: { has: 'k_thread_foreach_unlocked(thread_analyze_cb, ta_ctx);', refs: ['r-w', 'r-i', 'r-m'] },
      s: { has: 'isr_stacks(ta_ctx);', refs: ['r-isr'] },
    } })
  .p(`<code>k_thread_foreach_unlocked</code> 沿著核心的執行緒清單，對每個呼叫一次回呼（作為參數傳入、由別人呼叫的函式）。回呼裡取得名稱和 unused。最後另外量${r('r-isr', '中斷堆疊')}。`, { cite: [TA, 'err = k_thread_stack_space_get(thread, &unused);'] })
  .code({ file: TA, title: 'thread_analyze_cb()（節錄）', fn: 'static void thread_analyze_cb(const struct k_thread *cthread, void *user_data)',
    from: 'name = k_thread_name_get((k_tid_t)thread);', to: 'name = hexname;', focus: { n: { has: 'name = k_thread_name_get((k_tid_t)thread);', refs: ['r-w'] } } })
  .p('每個執行緒先拿名字。沒有名字時改用它的位址當名字，所以開 <code>CONFIG_THREAD_NAME</code> 表格才好讀。')
  .fig({ type: 'table', id: 'rows', title: 'B6 實際輸出（west build -t run）', cols: ['名稱', 'unused', 'used / size', '百分比'],
    rows: [
      { id: 'r-w', cells: ['worker', '160', '352 / 512', '68'], cls: 'hot' },
      { id: 'r-i', cells: ['idle', '192', '64 / 256', '25'] },
      { id: 'r-m', cells: ['main', '508', '516 / 1024', '50'] },
      { id: 'r-isr', cells: ['ISR0', '1880', '168 / 2048', '8'] },
    ],
    caption: '原輸出另有 CPU 使用率和週期數，這裡省略。' })
  .p('回呼裡算的式子很簡單：<code>stack_used = size - unused</code>，百分比是 <code>stack_used * 100 / size</code>。', { cite: [TA, 'info.stack_used = size - unused;'] })
  .p('怎麼用這張表：百分比接近 100 的要加大；很低的可以縮小省 RAM。但要先讓程式跑過最深的情況（例如錯誤處理路徑），否則量到的只是平常的深度。')
  .p('表格裡另外的 <code>CPU:</code> 欄來自執行時間統計（<code>THREAD_RUNTIME_STATS</code>，analyzer 預設打開）。它是這個執行緒的週期數除以全部週期數。B6 的 idle 占 97 %，表示這個範例大部分時間沒事做。', { cite: [TA, 'info.utilization = (info.usage.execution_cycles * 100U) /'] })
  .fig({ type: 'table', id: 'cols', title: '一列裡的欄位', cols: ['欄位', '意思', '怎麼算'],
    rows: [
      { cells: ['unused', '從沒用過的 byte', '最低端連續的 0xAA 個數'] },
      { cells: ['usage', '最多用到的 byte', 'size − unused'] },
      { cells: ['百分比', '用掉的比例', 'usage × 100 ÷ size，整數除法'] },
      { cells: ['CPU', '占用 CPU 的比例', '自己的週期 × 100 ÷ 全部週期'] },
    ] })
  .aside('中斷堆疊的 <code>ISR0</code> 那一列沒有執行緒結構，analyzer 直接拿中斷堆疊陣列的起點和大小呼叫同一個數法。', { kind: 'deep', title: '進階（可跳過）：中斷堆疊怎麼量' })
  .conclude('分析器走過核心的執行緒清單逐一量，再量中斷堆疊；idle 這種你沒建立的執行緒也在表上。',
    { proof: '序列埠：<code>worker : STACK: unused 160 usage 352 / 512 ( 68 %)</code>，和 GDB 數的相同' })

  .verify('<p>序列埠表格的 <code>worker</code> 那一列（160 / 352 / 512），和 <code>verify/ch15-analyzer.gdb</code> 自己逐 byte 數出的結果相同。</p>')
  .next('前三回都是預防。下一回讓程式真的出事：一行除以 0。')
  .emit();
