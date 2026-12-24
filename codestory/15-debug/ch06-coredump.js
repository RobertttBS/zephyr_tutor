const { project, r, APP, CD, CDLOG, CDARM, FAT } = require('./common.js');
const P = project('build-debug');

P.chapter({ series: __dirname + '/series.json', n: 6 })
  .recall('上回說到，<code>z_fatal_error</code> 在停機前呼叫 <code>coredump()</code>。停住的晶片沒辦法再回答問題，所以要趁現在把需要的內容送出去。')

  // 1
  .section('決定要送出哪些東西', {
    goal: '知道一份 coredump 由哪幾段組成。',
    problem: '電腦上的 GDB 要重建現場，至少要知道：出事原因、CPU 暫存器、相關的記憶體。送出順序固定，另一端才解得開。' })
  .p('先建立直覺：coredump 就是替停住的晶片拍一張「記憶體快照」。快照裡沒有函式名稱，只有位址和值；名稱要靠當初 build 出的 ELF 檔對照。所以兩樣要一起保存，而且必須是<b>同一次</b> build。')
  .p('要開這個功能，範例的 <code>prj.conf</code> 有這幾行：')
  .p('<pre style="white-space:pre-wrap;overflow-wrap:anywhere">CONFIG_DEBUG_COREDUMP=y\nCONFIG_DEBUG_COREDUMP_MEMORY_DUMP_THREADS=y\nCONFIG_EXTRA_EXCEPTION_INFO=y   # 多收 r4–r11</pre>')
  .code({ file: CD, fn: 'void coredump(unsigned int reason, const struct arch_esf *esf,',
    from: 'dump_header(reason);', to: 'process_memory_region_list(thread);',
    focus: {
      h: { has: 'dump_header(reason);', refs: ['p-h'] },
      a: { has: 'arch_coredump_info_dump(esf);', refs: ['p-a'] },
      t: { has: 'dump_threads_metadata();', refs: ['p-t'] },
      m: { has: 'process_memory_region_list(thread);', refs: ['p-m'] },
    } })
  .fig({ type: 'table', id: 'parts', title: '依送出順序', cols: ['段落', '內容', '用途'],
    rows: [
      { id: 'p-h', cells: ['標頭', '<code>ZE</code>、版本、CPU 種類、指標大小、原因', '知道怎麼解讀後面的資料'] },
      { id: 'p-a', cells: ['架構段', 'r0–r12、sp、lr、pc、xpsr', 'GDB 的暫存器'] },
      { id: 'p-t', cells: ['執行緒資訊', '<code>_kernel</code> 結構', '找出執行緒清單'] },
      { id: 'p-m', cells: ['記憶體段', '一段一段的位址和內容', '變數和呼叫堆疊'] },
    ] })
  .aside('<code>coredump_owner</code> 保證同時只有一份 dump 在跑。倒資料途中又出錯時，第二次直接返回，不重入。', { kind: 'deep', title: '進階（可跳過）：倒到一半又當機' })
  .conclude('coredump 依序送出標頭、暫存器、執行緒資訊，最後是記憶體。',
    { proof: '原始碼 <code>coredump()</code> 的呼叫順序，和輸出的第一行 <code>#CD:5a45…</code>（<code>5a 45</code> 是字元 <code>ZE</code>）' })

  // 2
  .section('只挑看得懂現場的記憶體', {
    goal: '知道哪些記憶體被送出、哪些沒有。',
    problem: '整個 RAM 有 64 KB，用文字經由序列埠送出很慢。大部分要查的東西在各執行緒的堆疊和控制結構裡。' })
  .p('<code>B6</code> 選 <code>MEMORY_DUMP_THREADS</code>。每個執行緒送兩段：<code>struct k_thread</code>（核心管理它用的結構）和整塊堆疊。')
  .code({ file: CD, fn: 'static void dump_thread(struct k_thread *thread, bool is_current)',
    from: 'start_addr = POINTER_TO_UINT(thread);', to: 'coredump_memory_dump(start_addr, end_addr);', toNear: 260,
    focus: { s: { has: 'start_addr = POINTER_TO_UINT(thread);', refs: ['z-s'] }, k: { has: 'select_stack_region(thread, is_current, &start_addr, &end_addr);', refs: ['z-k'] } } })
  .p('執行緒清單走完後，再送一段<b>中斷堆疊</b>（中斷和例外執行時用的堆疊）。', { cite: [CD, 'coredump_memory_dump(isr_start, POINTER_TO_UINT(irq_sp));'] })
  .fig({ type: 'table', id: 'regs', title: 'B6 一次 dump 的 9 段記憶體（GDB 實測）', cols: ['起始位址', '大小', '內容'],
    rows: [
      { id: 'z-s', cells: ['<code>0x20000068</code> 等 4 段', '各 208 B', 'crasher、worker、idle、main 的 <code>k_thread</code>'] },
      { id: 'z-k', cells: ['<code>0x200006c8</code>', '768 B', 'crasher 堆疊'], cls: 'hot' },
      { cells: ['<code>0x200009c8</code>', '512 B', 'worker 堆疊'] },
      { cells: ['<code>0x200013c8</code>', '256 B', 'idle 堆疊'] },
      { cells: ['<code>0x200014c8</code>', '1024 B', 'main 堆疊'] },
      { cells: ['<code>0x20000bc8</code>', '2048 B', '中斷堆疊'] },
    ] })
  .p('全域變數不在清單上。範例的 <code>dbg_sem</code> 就<b>沒有</b>被送出，最後一節會看到後果。')
  .conclude('這次送出 4 個 k_thread、4 塊執行緒堆疊和 1 塊中斷堆疊，全域變數不送。',
    { proof: 'GDB 在 <code>coredump_memory_dump</code> 記下 9 組位址（<code>verify/ch15-fatal.gdb</code>）' })

  // 3
  .section('把二進位資料印成文字', {
    goal: '讓資料能經由序列埠完整帶走。',
    problem: '開發板通常只有一條印文字的序列埠。直接送原始 byte，會被終端機當控制字元，也分不清哪裡開始、哪裡結束。' })
  .code({ file: CDLOG, title: 'coredump_logging_backend_buffer_output()（節錄）', fn: 'static void coredump_logging_backend_buffer_output(uint8_t *buf, size_t buflen)',
    from: 'while (remaining > 0) {', to: 'log_ptr = 0;', toNear: 90,
    focus: {
      h: { has: 'if (hex2char(buf[i] >> 4, &log_buf[log_ptr]) < 0) {', refs: ['hdr'] },
      l: { has: 'LOG_ERR(COREDUMP_PREFIX_STR "%s", log_buf);', refs: ['hdr'] },
    } })
  .p(`每個 byte 印成${r('hdr', '兩個十六進位字元')}，每 32 byte 換一行，行首加 ${r('hdr', '<code>#CD:</code>')}。開頭和結尾另有 <code>#CD:BEGIN#</code>、<code>#CD:END#</code>。所以混在一般訊息裡也能挑出來。`)
  .fig({ type: 'table', id: 'hdr', title: '第一行 5a450200030005001e000000 拆開看', cols: ['byte', '欄位', '值'],
    rows: [
      { id: 'hdr-ze', cells: ['<code>5a 45</code>', '開頭字元', 'ZE'] },
      { id: 'hdr-v', cells: ['<code>02 00</code>', '版本', '2'] },
      { id: 'hdr-t', cells: ['<code>03 00</code>', 'CPU 種類', 'Cortex-M'] },
      { id: 'hdr-s', cells: ['<code>05</code>', '指標大小', '2 的 5 次方 = 32 位元'] },
      { id: 'hdr-f', cells: ['<code>00</code>', '旗標', '0'] },
      { id: 'hdr-reason', cells: ['<code>1e 00 00 00</code>', '原因', '30'], cls: 'hot' },
    ],
    caption: '多 byte 的數字低位在前（little-endian），所以 1e 00 00 00 是 30。' })
  .p('每一段前面都有一個小標頭。暫存器段開頭是字元 <code>A</code>（<code>41</code>），記憶體段開頭是 <code>M</code>，裡面先寫起始和結束位址，再接內容。所以解讀的一方不需要知道晶片的記憶體配置。', { cite: [CD, 'm.id = COREDUMP_MEM_HDR_ID;'] })
  .conclude('logging 後端把每個 byte 印成兩個十六進位字元，用 #CD: 標記；第一行就看得出原因是 30。',
    { proof: '序列埠：<code>E: #CD:5a450200030005001e000000</code>' })

  // 4
  .section('在電腦上用 GDB 重看現場', {
    goal: '不接開發板，查出錯的函式、參數和其他執行緒。',
    problem: '手上有一份序列埠紀錄和當初 build 出的 <code>zephyr.elf</code>（含函式名稱、型別、行號）。GDB 讀不懂序列埠上的這種文字格式，它習慣向一個「停住的目標」發問。' })
  .p('Zephyr 附兩個 Python 腳本。第一個把 <code>#CD:</code> 行還原成二進位檔；第二個假裝自己是一顆停住的晶片，回答 GDB 的讀取要求。（<b>GDB</b> 是除錯器；GDB server 是「被它詢問」的那一端。）')
  .p('<pre style="white-space:pre-wrap;overflow-wrap:anywhere">cd ~/zephyrproject\n# 先存下序列埠輸出；看到 Halting system 後按 Ctrl+A 再按 X\nwest build -d build-debug -t run | tee serial.log\nP=.venv/bin/python\nS=zephyr/scripts/coredump\nELF=build-debug/zephyr/zephyr.elf\n$P $S/coredump_serial_log_parser.py serial.log core.bin\n$P $S/coredump_gdbserver.py $ELF core.bin --port 25507\n# 另一個終端機（上一個指令會停在那裡等 GDB）\ncd ~/zephyrproject\nBIN=~/zephyr-sdk-1.0.1/gnu/arm-zephyr-eabi/bin\n$BIN/arm-zephyr-eabi-gdb build-debug/zephyr/zephyr.elf\n(gdb) target remote :25507\n(gdb) bt</pre>')
  .fig({ type: 'table', id: 'gdb', title: '實際查到的結果', cols: ['指令', '結果'],
    rows: [
      { id: 'g-bt', cells: ['<code>bt</code>（呼叫堆疊）', '<code>average (total=51966, count=0)</code> ← <code>handle_packet</code> ← <code>z_thread_entry</code>'], cls: 'hot' },
      { id: 'g-th', cells: ['<code>info threads</code>', '4 個：crasher、worker、idle、main'] },
      { id: 'g-lo', cells: ['<code>frame 1</code> 後 <code>p samples</code>', '<code>0</code>'] },
      { id: 'g-gl', cells: ['<code>p dbg_sem.count</code>', '<code>Cannot access memory</code>：沒有送出'], cls: 'bad' },
    ] })
  .p(`${r('g-bt', '呼叫堆疊')}直接指到除法那一行和兩個參數。${r('g-gl', '全域變數查不到')}，因為第 2 節的清單裡沒有它。想查全域變數，改用預設的 <code>MEMORY_DUMP_LINKER_RAM</code>，代價是資料量大很多。`)
  .aside('GDB 怎麼知道其他睡著的執行緒停在哪？它讀每個 <code>k_thread</code> 裡存下的堆疊指標，從那塊堆疊裡取回暫存器。所以堆疊和結構兩段缺一不可。', { kind: 'deep', title: '進階（可跳過）：其他執行緒的呼叫堆疊' })
  .fig({
    type: 'flow', id: 'all', title: '這一章的當機路徑',
    nodes: [
      { id: 'e1', label: 'usage fault', sub: 'count = 0', kind: 'bad', col: 0, row: 0 },
      { id: 'e2', label: 'z_fatal_error', sub: '原因 30', kind: 'code', col: 0, row: 1 },
      { id: 'e3', label: 'coredump', sub: '#CD: 文字', kind: 'code', col: 0, row: 2 },
      { id: 'e4', label: 'GDB', sub: '電腦上重看', kind: 'ok', col: 0, row: 3 },
    ],
    edges: [{ from: 'e1', to: 'e2', kind: 'pass' }, { from: 'e2', to: 'e3', kind: 'call' }, { from: 'e3', to: 'e4', kind: 'data' }] })
  .conclude('coredump 加上 ELF，GDB 能重建呼叫堆疊、參數、區域變數和每個執行緒；沒送出的記憶體查不到。',
    { proof: '本機實跑：<code>#0 average (total=51966, count=0)</code>，<code>p samples</code> 得 <code>0</code>，資料共 5957 byte' })

  .verify('<p>整條路：除以 0 → usage fault → 代號 30 → <code>#CD:</code> 文字 → <code>core.bin</code> → GDB 停在 <code>average</code>。</p>')
  .emit();
