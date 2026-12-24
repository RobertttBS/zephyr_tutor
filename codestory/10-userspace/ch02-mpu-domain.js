// 第 2 回：劃出它能碰的記憶體
const { P, r, F, SER } = require('./common');

P.chapter({ series: SER, n: 2 })
  .recall('上回說到，user thread 在執行你的函式之前會先放下特權。bob 寫 <code>kernel_secret</code> 被硬體擋下，alice 寫 <code>shared_count</code> 卻成功。')

  // ── 1 ────────────────────────────────────────────────
  .section('把要分享的變數集中成一塊', {
    goal: '讓要分享的變數排在一起，成為硬體能單獨開放的一段記憶體。',
    problem: '管權限的硬體叫 <b>MPU</b>（記憶體保護單元）。它不認識變數，只認得「一段位址範圍」，一段叫一個 <b>region</b>，數量很少。' +
      '這顆 CPU 只有 8 個。所以不能一個變數用一格，要先把同一群人用的變數<b>排成連續的一塊</b>。連結器決定變數的位址，怎麼叫它排在一起？' })
  .code({
    file: F.APP, fn: 'K_APPMEM_PARTITION_DEFINE(app_part);', end: 'volatile uint32_t kernel_secret = 42;', title: '範例宣告一個分割區',
    focus: {
      def: { has: 'K_APPMEM_PARTITION_DEFINE(app_part);', refs: ['m-app'] },
      sh:  { has: 'K_APP_BMEM(app_part) volatile uint32_t shared_count;', refs: ['m-app'] },
      sec: { has: 'volatile uint32_t kernel_secret = 42;', refs: ['m-sec'] },
    },
  })
  .p('<code>K_APP_BMEM(app_part)</code> 把變數放進名字帶 <code>app_part</code> 的 <b>section</b>（目的檔裡的一個分區，連結器以它為單位擺放）。<code>BMEM</code> 是「開機時清成 0」的那種，有初值的用 <code>K_APP_DMEM</code>。<code>K_APPMEM_PARTITION_DEFINE</code> 則建立一個 <code>struct k_mem_partition</code>，記這一塊的起點、大小和權限：')
  .code({
    file: F.AMD, fn: '#define K_APPMEM_PARTITION_DEFINE(name)', near: 116, title: 'K_APPMEM_PARTITION_DEFINE（節錄）',
    from: 'struct k_mem_partition name = {', to: '.attr = K_MEM_PARTITION_P_RW_U_RW', end: 'Z_APPMEM_PLACEHOLDER(name)',
    focus: { a: { has: '.attr = K_MEM_PARTITION_P_RW_U_RW', refs: ['m-app'] } },
    note: '<code>P_RW_U_RW</code>：特權（P）可讀寫，非特權（U）也可讀寫。行尾的反斜線表示巨集還沒結束。',
  })
  .p('連結器腳本是建置時產生的。它在每一塊的前後插入對齊指令，讓起點和大小符合 MPU 的限制。',
     { cite: ['build-user-app/zephyr/include/generated/app_smem_aligned.ld', 'z_data_smem_app_part_part_start = .;'] })
  .fig({
    type: 'memory', id: 'smem', title: 'B14 的 RAM 開頭（nm 讀到的位址）',
    regions: [
      { id: 'm-malloc', label: 'malloc 分割區', sub: '2048 B', w: 4, cls: 'dim' },
      { id: 'm-libc', label: 'libc 分割區', sub: '64 B', w: 3, cls: 'meta' },
      { id: 'm-app', label: 'app_part', sub: '32 B', w: 3, cls: 'data' },
      { id: 'm-gap', label: '…', w: 1, cls: 'dim' },
      { id: 'm-sec', label: 'kernel_secret', sub: '4 B', w: 3, cls: 'bad' },
    ],
    ptrs: [
      { id: 'p0', label: '0x20000000', at: 'm-malloc' },
      { id: 'p1', label: '0x20000800', at: 'm-libc' },
      { id: 'p2', label: '0x20000840', at: 'm-app' },
      { id: 'p3', label: '0x20000868', at: 'm-sec', side: 'bottom' },
    ],
    caption: '寬度不按比例。app_part 只放了一個 4 B 的 shared_count，仍占 32 B。kernel_secret 在分享區之外。',
  })
  .conclude('分享的變數集中在大小是 2 的次方的區塊裡：app_part 在 0x20000840，32 B；kernel_secret 在 0x20000868，不在裡面。',
    { proof: 'GDB：<code>part[0] start=0x20000840 size=0x20</code>（<code>verify/ch10-kobj.gdb</code>）；<code>nm</code>：<code>20000840 D shared_count</code>、<code>20000868 D kernel_secret</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('把區塊交給指定的執行緒', {
    goal: '讓 alice 和 bob 拿到同一份通行清單，main 用另一份。',
    problem: '有了區塊，還要說「誰能用」。Zephyr 把一組區塊叫做 <b>memory domain</b>（記憶體網域）：一份清單，裡面是幾個分割區；每個執行緒屬於剛好一個網域。怎麼建立清單、怎麼把執行緒放進去？' })
  .code({
    file: F.APP, fn: 'int main(void)', title: 'main 建網域、放執行緒（節錄）',
    from: 'struct k_mem_partition *parts[] = { &app_part, &z_libc_partition };', to: 'k_mem_domain_add_thread(&app_domain, &alice_thread);',
    skip: [['k_thread_create(&alice_thread', 'k_thread_name_set(&alice_thread, "alice");']],
    focus: {
      p: { has: 'struct k_mem_partition *parts[] = { &app_part, &z_libc_partition };', refs: ['t-app'] },
      i: { has: 'k_mem_domain_init(&app_domain, ARRAY_SIZE(parts), parts);', refs: ['t-app'] },
      a: { has: 'k_mem_domain_add_thread(&app_domain, &alice_thread);', refs: ['t-al'] },
    },
  })
  .p('<code>z_libc_partition</code> 是 C 函式庫自己的全域變數那一塊，user thread 呼叫函式庫時需要它。<code>k_mem_domain_init</code> 把每個分割區的內容<b>複製</b>進網域的陣列：')
  .code({
    file: F.MD, fn: 'int k_mem_domain_init(struct k_mem_domain *domain, uint8_t num_parts,', title: 'k_mem_domain_init（節錄）',
    from: 'for (uint32_t i = 0U; i < num_parts; i++) {', to: 'domain->num_partitions++;', end: 'return ret;',
    focus: {
      chk: { has: 'CHECKIF(!check_add_partition(domain, parts[i])) {' },
      cp:  { has: 'domain->partitions[i] = *parts[i];', refs: ['t-app'] },
    },
    note: '<code>check_add_partition</code> 拒絕大小是 0、和別塊重疊，或同時可寫又可執行的分割區。',
  })
  .p('沒有指定的執行緒，建立時沿用建立者的網域。main 在預設網域 <code>k_mem_domain_default</code>，裡面只有 libc 那一塊。', { cite: [F.MD, 'ret = add_thread_locked(parent->mem_domain_info.mem_domain, thread);'] })
  .fig({
    type: 'table', id: 'dom', title: '兩份清單（B14）',
    cols: ['執行緒', '網域', '分割區'],
    rows: [
      { id: 't-main', cells: ['main', '<code>k_mem_domain_default</code>', 'libc（64 B）'] },
      { id: 't-al', cells: ['alice', '<code>app_domain</code>', 'app_part（32 B）、libc（64 B）'], cls: 'ok' },
      { id: 't-app', cells: ['bob', '<code>app_domain</code>', '和 alice 相同'] },
    ],
    caption: '網域只是記在記憶體裡的清單。到這裡，硬體還什麼都不知道。',
  })
  .conclude('alice 和 bob 屬於有 2 個分割區的 app_domain，main 留在預設網域。',
    { proof: 'GDB：<code>domain partitions=2 alice_domain_is_app=1 main_domain_is_default=1</code>（<code>verify/ch10-kobj.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('換人時把清單寫進硬體', {
    goal: '看到 alice 執行時，MPU 裡實際開了哪些範圍。',
    problem: 'MPU 只有一套，執行緒卻有很多個。清單要在<b>換到某個執行緒的那一刻</b>寫進 MPU，上一個執行緒的範圍要收掉。' })
  .code({
    file: F.SW, fn: 'SECTION_FUNC(TEXT, z_arm_pendsv)', end: 'msr PSP, ip',
    title: 'PendSV 換人的尾段（ARMv7-M，節錄）',
    from: 'mov r0, r2 /* _current thread */',  to: 'msr CONTROL, r3', toNear: 315,
    
    focus: {
      b: { has: 'bl z_arm_configure_dynamic_mpu_regions', near: 305, refs: ['g-2'] },
      c: { has: 'msr CONTROL, r3', near: 315 },
    },
  })
  .p('<code>r2</code> 是新執行緒的 <code>struct k_thread</code> 指標。PendSV 先依它重寫 MPU，再依它的 <code>arch.mode</code> 設定特權等級。')
  .code({
    file: F.MPU, fn: 'void z_arm_configure_dynamic_mpu_regions(struct k_thread *thread)', title: '收集這個執行緒的範圍（節錄）',
    from: 'struct k_mem_domain *mem_domain = thread->mem_domain_info.mem_domain;', to: 'region_num++;', toNear: 261,
    end: 'num_partitions--;',
    focus: { d: { has: 'struct k_mem_domain *mem_domain', refs: ['g-2', 'g-3'] } },
  })
  .p('這段走過網域的分割區，一塊記一筆。接著，user thread 再多記一筆：<b>自己的堆疊</b>。')
  .code({
    file: F.MPU, fn: 'void z_arm_configure_dynamic_mpu_regions(struct k_thread *thread)', title: '加上 user stack，寫進硬體（節錄）',
    from: 'if (thread->arch.priv_stack_start) {', to: 'region_num++;', toNear: 283,
    focus: {
      s: { has: 'dynamic_regions[region_num].start = base;', refs: ['g-4'] },
      w: { has: 'dynamic_regions[region_num].attr = K_MEM_PARTITION_P_RW_U_RW;', refs: ['g-4'] },
    },
    note: '<code>priv_stack_start</code> 只有 user thread 不是 0。收集完後交給 <code>arm_core_mpu_configure_dynamic_mpu_regions</code> 寫進暫存器，剩下的 region 全部停用。',
  })
  .p('固定不變的範圍在開機時就設好，排在前兩格：整塊 flash 和整塊 SRAM。兩個範圍重疊時，<b>編號大的說了算</b>。', { cite: [['zephyr/arch/arm/core/mpu/arm_mpu_regions.c', 'MPU_REGION_ENTRY("SRAM_0",'], [F.MPU7, 'For ARM MPU, higher region number takes priority.']] })
  .fig({
    type: 'table', id: 'mpu', title: 'alice 執行時的 MPU（GDB 讀暫存器，B14）',
    cols: ['region', '範圍', '大小', '特權', '非特權（alice）'],
    rows: [
      { id: 'g-0', cells: ['0', 'flash <code>0x0</code>', '4 MB', '唯讀', '唯讀'] },
      { id: 'g-1', cells: ['1', 'SRAM <code>0x20000000</code>', '4 MB', '讀寫', '<b>不准</b>'], cls: 'bad' },
      { id: 'g-2', cells: ['2', 'app_part <code>0x20000840</code>', '32 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-3', cells: ['3', 'libc <code>0x20000800</code>', '64 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-4', cells: ['4', 'alice_stack <code>0x20002c00</code>', '1024 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-5', cells: ['5–7', '停用', '—', '—', '—'], cls: 'dim' },
    ],
    caption: 'main 執行時只開到 region 2（libc 64 B）；它是特權模式，靠 region 1 就能讀寫整塊 SRAM。',
  })
  .aside('暫存器原始值（<code>verify/ch10-kobj.expected</code>）：<code>RASR</code> 的 bit 0 是啟用；bit 1–5 是大小欄位 S，大小 = 2^(S+1)；bit 24–26 是權限欄位 AP，1 = 只有特權可讀寫、3 = 兩者可讀寫、6 = 兩者唯讀。region 2 的 <code>RASR=0x130b0009</code>：S=4 所以是 32 B，AP=3。<code>MPU_TYPE=0x800</code> 表示有 8 個 region，<code>CTRL=0x5</code> 表示啟用，且沒有 region 涵蓋的位址只有特權能用。', { title: '進階（可跳過）：從暫存器讀出這張表', kind: 'deep' })
  .conclude('alice 的 MPU 開了 5 個 region，她能寫的只有 32 B、64 B、1024 B 三塊；其餘 SRAM 由 region 1 擋住。',
    { proof: 'GDB：<code>mpu alice [2] RBAR=0x20000842 RASR=0x130b0009</code> 到 <code>[4] RBAR=0x20002c04 RASR=0x130b0013</code>（<code>verify/ch10-kobj.gdb</code>）' })

  .verify('<p>拿上一回的 <code>0x20000868</code> 對照表格：它只落在 region 1，非特權不准，所以 bob 寫入時觸發 fault。<code>0x20000840</code> 落在 region 2（編號比 1 大），所以 alice 寫得進去。</p>', { fig: {
    type: 'table', id: 'vt', title: '兩個位址，兩種結果',
    cols: ['位址', '最大編號的 region', 'user 寫入'],
    rows: [
      { id: 'v-s', cells: ['<code>0x20000840</code> shared_count', '2（app_part）', '成功'], cls: 'ok' },
      { id: 'v-k', cells: ['<code>0x20000868</code> kernel_secret', '1（整塊 SRAM）', '<code>CFSR=0x82</code>，MPU fault'], cls: 'bad' },
    ],
  } })
  .next('alice 只碰得到這三塊，可是 semaphore 在核心的記憶體裡。那 <code>k_sem_give</code> 怎麼可能成功？下一回跟著它走進核心。')
  .emit();
