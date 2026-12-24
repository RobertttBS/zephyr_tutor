// 第 4 回：CPU1 叫醒一個人
const { P, r, APP, SCHED, KSCHED, SSMP, IPI, ASMP, GIC, SEM } = require('./lib');

P.chapter({ series: __dirname + '/series.json', n: 4 })
  .recall('上回說到，共用資料靠鎖保護：<code>k_spinlock</code> 一份資料一把，<code>irq_lock</code> 全系統一把。第 1 回看到 ready queue 只有一份，各 CPU 正在跑的執行緒不在裡面。現在用這些回答本章的問題。')

  // ── 1 ────────────────────────────────────────────────
  .section('先擺好這一幕的三個角色', {
    goal: '知道誰在哪個 CPU、誰在睡，叫醒之後期待什麼結果。',
    problem: '要看一次跨 CPU 的叫醒，需要一個結果不會靠運氣的場景：被叫醒的人<b>只有</b>另一個 CPU 能接手。' })
  .p('<code>B17</code> 的第三段建三個執行緒（數字越小越優先）。<code>k_thread_cpu_pin</code> 把 <code>low</code> 固定在 CPU0、<code>waker</code> 固定在 CPU1；<code>high</code> 不固定，先在 <code>wake_sem</code> 上睡覺。')
  .code({
    file: APP, fn: 'static void waker_entry(void *p1, void *p2, void *p3)',
    focus: { give: { has: 'k_sem_give(&wake_sem);', refs: ['r-w'] }, hold: { has: 'while (!high_done) {', refs: ['r-w'] } },
  })
  .fig({
    type: 'table', id: 'roles', title: 'waker 呼叫 give 之前',
    cols: ['執行緒', '優先級', '狀態', '位置'],
    rows: [
      { id: 'r-w', cells: ['<code>waker</code>', '1（最重要）', '執行中', 'CPU1'], cls: 'hot' },
      { id: 'r-h', cells: ['<code>high</code>', '5', '<code>0x2</code> PENDING，排在 <code>wake_sem</code>', '沒有在任何 CPU'] },
      { id: 'r-l', cells: ['<code>low</code>', '10', '執行中（空轉）', 'CPU0'] },
    ],
    caption: 'waker 比 high 重要而且不讓出 CPU1，所以 high 只能去 CPU0，把 low 換下來。',
  })
  .conclude('high 醒來後只有 CPU0 能接手，前提是 CPU0 被通知去換人。',
    { proof: 'GDB 停在 give：<code>cpu=1 current=waker cpu0=low</code>、<code>high state=0x2</code> 且 <code>pended_on</code> 是 <code>wake_sem</code>（<code>verify/ch14-wake.gdb64</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('把醒來的人放回共用清單', {
    goal: 'high 從 wake_sem 的隊伍搬到 ready queue。',
    problem: '這一步和單核（Ch7 第 6 回）相同的地方是取隊伍排頭、放回 ready queue。不同的是現在有另一個 CPU 可能同時在改 ready queue，而且「放回去」之後沒有任何 CPU 自動知道。' })
  .p('<code>k_sem_give</code> 呼叫 <code>z_sched_wake</code>。第 2 回看過，多核時 <code>LOCK_SCHED_SPINLOCK</code> 會真的拿排程器的鎖：')
  .code({
    file: KSCHED, fn: 'static ALWAYS_INLINE bool z_sched_wake(_wait_q_t *wait_q, int swap_retval, void *swap_data)',
    focus: {
      lk: { has: 'LOCK_SCHED_SPINLOCK {' },
      un: { has: 'thread = z_unpend_first_thread_locked(wait_q);', refs: ['m-h'] },
      rdy: { has: 'z_sched_ready_locked(thread);', refs: ['m-h'] },
    },
  })
  .p('<code>z_sched_ready_locked</code> 是 <code>ready_thread</code> 的別名：')
  .code({
    file: SCHED, fn: 'static inline void ready_thread(struct k_thread *thread)',
    skip: [['#ifdef CONFIG_KERNEL_COHERENCE', '#endif /* CONFIG_KERNEL_COHERENCE */'], ['/* If thread is queued', '*/']],
    focus: {
      q: { has: 'queue_thread(thread);', refs: ['m-h'] },
      c: { has: 'update_cache(0);', refs: ['m-ok'] },
      f: { has: 'flag_ipi(ipi_mask_create(thread));', refs: ['m-p'] },
    },
  })
  .p(`單核的 <code>update_cache</code> 會立刻算出下一個要跑誰。多核沒有這個快取，它只寫下${r('m-ok', '這個 CPU 的 <code>swap_ok = 0</code>')}；挑人延到換人的那一刻。最後一行就是新東西：${r('m-p', '記下要通知誰')}。`,
    { cite: [SCHED, '/* There is no ready queue cache on SMP: the next thread is selected'] })
  .fig({
    type: 'struct', id: 'm', structs: [
      { name: 'ready_q.runq（共用）', fields: [{ id: 'm-h', name: '排頭', val: 'high', cls: 'hot' }] },
      { name: 'high', fields: [{ id: 'm-st', name: 'thread_state', val: '0x2 → 0x80（QUEUED）', cls: 'hot' }] },
      { name: '_kernel', fields: [{ id: 'm-p', name: 'pending_ipi', val: '0（下一節改）' }, { id: 'm-ok', name: 'cpus[1].swap_ok', val: '0' }] },
    ],
  })
  .conclude('high 進了兩個 CPU 共用的 ready queue，狀態從 0x2 變成 0x80，但 CPU0 還完全不知道。',
    { proof: 'GDB 停在 <code>flag_ipi</code>：<code>high_state=0x80</code>、ready queue 排頭是 <code>high</code>、<code>pending_ipi=0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('記下要敲哪些 CPU', {
    goal: '把「需要重新挑人的 CPU」記成一個位元圖。',
    problem: '要通知的對象在這裡就能決定，可是叫醒還沒做完：現在拿著排程器的鎖，CPU1 自己要跑誰也還沒挑。核心在這裡不發中斷，只留一筆紀錄。' })
  .code({
    file: IPI, fn: 'atomic_val_t ipi_mask_create(struct k_thread *thread)', from: 'if (!IS_ENABLED(CONFIG_IPI_OPTIMIZE)) {', to: 'return (CONFIG_MP_MAX_NUM_CPUS > 1) ? IPI_ALL_CPUS_MASK : 0;',
    title: 'ipi_mask_create 節錄（B17 走到的部分）',
    focus: { all: { has: 'return (CONFIG_MP_MAX_NUM_CPUS > 1) ? IPI_ALL_CPUS_MASK : 0;', refs: ['b-0', 'b-1'] } },
  })
  .p('<b>IPI</b>（inter-processor interrupt，處理器間中斷）是一個 CPU 主動對另一個 CPU 發出的中斷。<code>B17</code> 沒開 <code>CONFIG_IPI_OPTIMIZE</code>，所以答案很粗略：<b>所有 CPU</b>，包含自己。兩個 CPU 時是二進位 <code>11</code>，也就是 3。')
  .code({
    file: IPI, fn: 'void flag_ipi(uint32_t ipi_mask)',
    focus: { or: { has: 'atomic_or(&_kernel.pending_ipi, (atomic_val_t)ipi_mask);', refs: ['b-0', 'b-1'] } },
  })
  .fig({
    type: 'table', id: 'bits', title: 'pending_ipi = 3 的兩個位元',
    cols: ['位元', '代表', '值'],
    rows: [
      { id: 'b-1', cells: ['bit 1', 'CPU1', '1'], cls: 'hot' },
      { id: 'b-0', cells: ['bit 0', 'CPU0', '1'], cls: 'hot' },
    ],
    caption: 'atomic_or 是「把這些位元設成 1」，而且不會和另一個 CPU 的改動互相蓋掉。',
  })
  .aside('開了 <code>CONFIG_IPI_OPTIMIZE</code> 時，<code>ipi_mask_create</code> 會看每個 CPU 正在跑誰，只挑真的需要換人的。這個 build 沒開，灰掉的部分不在機器碼裡。', { kind: 'deep', title: '進階（可跳過）：只敲需要的 CPU' })
  .conclude('叫醒只在 _kernel.pending_ipi 設位元；B17 上是 0 → 3，還沒有任何中斷發出去。',
    { proof: 'GDB：進入 <code>flag_ipi</code> 時 <code>ipi_mask=0x3</code>、<code>pending_before=0</code>；返回後 <code>pending_ipi=3</code>' })

  // ── 4 ────────────────────────────────────────────────
  .section('等自己這邊挑完人再發', {
    goal: '知道 IPI 是在 waker 自己的 CPU 重新排程的路上送出的。',
    problem: 'give 的最後要重新排程：CPU1 自己也許要換人。如果要換，舊執行緒得先放回清單，才能通知別人來挑。所以發 IPI 的時機要放在挑人之後。' })
  .p('<code>k_sem_give</code> 發現有人被叫醒，呼叫 <code>z_reschedule</code>。多核時只要呼叫端不在 ISR、中斷原本沒關，就一定走進換人函式，在排程器的鎖裡挑人：')
  .code({
    file: SSMP, fn: 'struct k_thread *z_swap_next_thread(void)',
    skip: [['/* When not swapping', '*/']],
    focus: {
      up: { has: 'struct k_thread *ret = next_up();', refs: ['c-up'] },
      same: { has: 'if (ret == _current) {', refs: ['c-up'] },
      sig: { has: 'signal_pending_ipi();', refs: ['c-sig'] },
    },
  })
  .p(`${r('c-up', '<code>next_up</code>')} 在 CPU1 上挑的結果是 <code>waker</code> 自己（它比 <code>high</code> 重要），所以不換人，直接${r('c-sig', '送出記下的 IPI')}。要換人的話，IPI 會延到舊執行緒放回清單之後才送。`,
    { cite: [[SSMP, '* _current gets requeued.'], [SCHED, 'return arch_irq_unlocked(key) && !arch_is_in_isr();']] })
  .fig({
    type: 'chain', id: 'bt', items: [
      { id: 'c-w', fn: 'waker_entry()', depth: 0, note: 'apps/smp' },
      { id: 'c-g', fn: 'z_impl_k_sem_give()', depth: 1, note: 'z_sched_wake → flag_ipi，接著 z_reschedule' },
      { id: 'c-d', fn: 'do_swap()', depth: 2, note: '放掉 sem 的鎖，拿 _sched_spinlock' },
      { id: 'c-up', fn: 'z_swap_next_thread()', depth: 3, note: 'next_up 挑到自己' },
      { id: 'c-sig', fn: 'signal_pending_ipi()', depth: 4, note: '拿著 _sched_spinlock 送 IPI', cls: 'hot' },
    ],
    caption: 'GDB 在 signal_pending_ipi 的 backtrace（略去 inline 的層）。',
  })
  .conclude('CPU1 確認自己不用換人後，在仍拿著 _sched_spinlock 的情況下呼叫 signal_pending_ipi。',
    { proof: 'GDB <code>bt</code>：<code>signal_pending_ipi ← z_swap_next_thread ← … ← z_impl_k_sem_give ← waker_entry</code>；此時 <code>_sched_spinlock.locked=1</code>', cite: [SEM, 'z_reschedule(lock, key);', 132] })

  // ── 5 ────────────────────────────────────────────────
  .section('只敲別人，不敲自己', {
    goal: '把 pending_ipi 裡「別人的位元」變成硬體中斷送出去。',
    problem: '位元圖裡有自己。自己已經在排程裡了，不需要中斷；但如果把自己的位元一起清掉，之後別的 CPU 記給你的要求可能就不見了。' })
  .code({
    file: IPI, fn: 'void signal_pending_ipi(void)', from: 'uint32_t self_bit = BIT(_current_cpu->id);', to: 'arch_sched_directed_ipi(cpu_bitmap);',
    title: 'signal_pending_ipi（節錄）',
    focus: {
      self: { has: 'uint32_t self_bit = BIT(_current_cpu->id);', refs: ['s-self'] },
      and: { has: 'cpu_bitmap = (uint32_t)atomic_and(&_kernel.pending_ipi,', refs: ['s-after'] },
      clr: { has: 'cpu_bitmap &= ~self_bit;', refs: ['s-send'] },
      send: { has: 'arch_sched_directed_ipi(cpu_bitmap);', refs: ['s-send'] },
    },
  })
  .p('<code>atomic_and</code> 把 <code>pending_ipi</code> 和自己的位元做 AND（只留下自己那一位），同時<b>回傳改之前的值</b>。一步完成「拿走別人的要求、留下自己的」。',
    { cite: [IPI, '* would silently drop an IPI destined for us, because'] })
  .fig({
    type: 'table', id: 'calc', title: 'CPU1 上的計算',
    cols: ['變數', '二進位', '值'],
    rows: [
      { id: 's-self', cells: ['<code>self_bit</code>', '<code>10</code>', '2'] },
      { cells: ['<code>atomic_and</code> 回傳的舊值', '<code>11</code>', '3'] },
      { id: 's-after', cells: ['之後的 <code>pending_ipi</code>', '<code>10</code>', '2（CPU1 自己那位留著）'], cls: 'hot' },
      { id: 's-send', cells: ['<code>cpu_bitmap &amp; ~self_bit</code>', '<code>01</code>', '1：只送給 CPU0'], cls: 'hot' },
    ],
  })
  .p('arm64 用中斷控制器 <b>GIC</b> 送這個中斷。GIC 有一類叫 <b>SGI</b>（software generated interrupt，軟體產生的中斷）的編號 0–15，寫一個系統暫存器就能發給指定的 CPU。Zephyr 用 0 號當排程 IPI：')
  .code({
    file: ASMP, fn: 'static void send_ipi(unsigned int ipi, uint32_t cpu_bitmap)',
    skip: [['#else', '#endif']],
    focus: {
      me: { has: 'if (mpidr == target_mpidr || target_mpidr == INV_MPID) {', refs: ['s-send'] },
      sgi: { has: 'gic_raise_sgi(ipi, target_mpidr, 1 << aff0);', refs: ['s-send'] },
    },
    title: 'send_ipi（節錄）',
    note: 'MPIDR 是硬體給每個 CPU 的編號，cpu_map 把 0、1 對應到它。',
  })
  .code({
    file: GIC, fn: 'void gic_raise_sgi(unsigned int sgi_id, uint64_t target_aff, uint16_t target_list)', from: 'sgi_val = GICV3_SGIR_VALUE(aff3, aff2, aff1, sgi_id, SGIR_IRM_TO_AFF, target_list);', to: 'write_sysreg(sgi_val, ICC_SGI1R);',
    title: 'gic_raise_sgi 的最後：寫一個系統暫存器',
    focus: { w: { has: 'write_sysreg(sgi_val, ICC_SGI1R);' } },
  })
  .conclude('CPU1 寫一次 ICC_SGI1R，對 CPU0 發出 0 號 SGI；自己的位元留在 pending_ipi。',
    { proof: 'GDB 停在 <code>gic_raise_sgi</code>：<code>sgi_id=0 target_list=0x1</code>、<code>pending_ipi=2</code>', cite: [ASMP, '#define SGI_SCHED_IPI'] })

  .verify('<p>整段路（<code>verify/ch14-wake.gdb64</code>，全部在 <code>cpu=1</code>）：</p>' +
    '<ol><li><code>high</code>：<code>0x2</code> → <code>0x80</code>，排在 ready queue 排頭。</li>' +
    '<li><code>pending_ipi</code>：0 → 3 → 2。</li>' +
    '<li><code>gic_raise_sgi(sgi_id=0, target_list=0x1)</code>：只送給 CPU0。</li></ol><p>重跑方法：<code>west build -b qemu_cortex_a53/qemu_cortex_a53/smp &lt;repo&gt;/apps/smp -d build-smp-app</code>（在 <code>~/zephyrproject</code>），再於 repo 根目錄執行 <code>verify/ch14-run.sh ch14-wake</code>。</p>')
  .next('中斷飛到 CPU0 了。CPU0 正在跑 low 的空迴圈。處理 IPI 的函式裡會寫「換到 high」嗎？下一回打開它，結果幾乎什麼都沒有。')
  .emit();
