// 第 5 回：把舊執行緒的暫存器存起來
const S = require('/Users/robert/.claude/skills/code-story/scripts/story-lib.js');
const P = S.project({ root: '/Users/robert/zephyrproject',
                      config: '/Users/robert/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;
const st = (s, h) => `<span data-state="${s}">${h}</span>`;

const CPU = 'zephyr/include/zephyr/arch/arm/cortex_m/cpu.h';
const EXC = 'zephyr/include/zephyr/arch/arm/cortex_m/exception.h';
const SWH = 'zephyr/arch/arm/core/cortex_m/swap_helper.S';
const OFS = 'zephyr/kernel/include/offsets_short.h';
const SVC = 'zephyr/arch/arm/core/cortex_m/svc.S';

// main 堆疊在 PSP 附近（低位址在左），frame 8 格
const FR = [
  ['f-r0', 'r0', '0x0'], ['f-r1', 'r1', '0x10000000'], ['f-r2', 'r2', '0x0'], ['f-r3', 'r3', '0x2000021c'],
  ['f-r12', 'r12', '0x20001088'], ['f-lr', 'lr', '0x12c9'], ['f-pc', 'pc', '0xfce'], ['f-psr', 'xPSR', '0x41000000'],
];
const stackBefore = [
  { id: 'f-free', label: '⋯ 空的', sub: '往下長', w: 6, cls: 'free' },
  { id: 'f-used', label: 'main 用過的堆疊', sub: '0x20001018 以上', w: 8, cls: 'data' },
];
const stackAfter = [
  { id: 'f-free', label: '⋯', sub: '空的', w: 2, cls: 'free' },
  ...FR.map(([id, l, v]) => ({ id, label: l, sub: v, w: 3, cls: id === 'f-pc' ? 'hot' : 'meta' })),
  { id: 'f-used', label: '用過的', sub: '更高位址', w: 3, cls: 'data' },
];

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，main 結束時，<code>update_cache</code> 把 <code>_kernel.ready_q.cache</code> 改成 idle；<code>arch_swap</code> 在 main 的 <code>arch</code> 存下 BASEPRI key 0 和 <code>-EAGAIN</code>，寫 ICSR 掛號 PendSV，BASEPRI 一歸 0，PendSV 就進來了。' +
          '現在 CPU 停在 <code>z_arm_pendsv</code> 的第一條指令。')

  // ── 1 ────────────────────────────────────────────────
  .section('讓硬體先替被打斷的執行緒存一半', {
    goal: '進入 PendSV 的第一條指令之前，main 的 8 個暫存器已經在 main 自己的堆疊上。',
    problem: '例外處理函式也是程式，它一跑就會用到 r0–r3、r12、lr，還會改 pc 和狀態旗標。如果這些值不先存起來，被打斷的執行緒就回不去了。' +
      'Cortex-M 的做法是讓<b>硬體</b>在跳進例外之前，自動把這幾個暫存器推進目前的堆疊。' })
  .p('這是 ARM 架構規定的行為，不是 Zephyr 的程式碼，但 Zephyr 的標頭檔寫下了它的格式：')
  .code({
    file: CPU, fn: '/* Basic hardware-saved exception stack frame (no FPU context):', end: '#define _EXC_HW_SAVED_BASIC_SF_XPSR_OFFSET',
    focus: {
      r03:   { has: 'R0-R3', refs: ['f-r0', 'f-r1', 'f-r2', 'f-r3'] },
      ret:   { has: 'Return address', refs: ['f-pc'] },
      psr:   { has: 'RETPSR', refs: ['f-psr'] },
      total: { has: 'Total: 32 bytes' },
    },
  })
  .p(`8 個暫存器、共 32 B，由低位址往高位址依序是 ${r('f-r0', 'r0')}–r3、${r('f-r12', 'r12')}、${r('f-lr', 'lr')}、${r('f-pc', '返回位址（pc）')}、${r('f-psr', 'xPSR')}。` +
     'Zephyr 在 <code>exception.h</code> 用 <code>struct __basic_sf</code> 描述同一個格式，fault 處理程式就是用它讀這塊 frame。',
     { cite: [EXC, 'struct __basic_sf {', 125] })
  .p(`推到哪一個堆疊？main 是執行緒，用的是 PSP，所以 frame 推進 <b>main 自己的堆疊</b>，PSP 跟著往下移 32 B。按下圖的按鈕看 ${st('fr:before', '進 PendSV 前')} 和 ${st('fr:after', '進 PendSV 後')}。`)
  .fig({
    type: 'memory', id: 'fr', title: 'main 堆疊（低位址在左）',
    states: [
      { name: 'before', note: 'arch_swap 正在執行：PSP = 0x20001018', regions: stackBefore,
        ptrs: [ { id: 'p-psp', label: 'PSP 0x20001018', at: 'f-used' } ] },
      { name: 'after', note: '進入 z_arm_pendsv：PSP = 0x20000ff8，硬體推了 8 格', regions: stackAfter,
        ptrs: [ { id: 'p-psp', label: 'PSP 0x20000ff8', at: 'f-r0' } ] },
    ],
    caption: 'pc 那一格是 0xfce：上一回看到的 isb 指令。lr 那一格是 0x12c9：arch_swap 返回後要回到 z_thread_halt 的位址。',
  })
  .p('這裡要先看懂兩個堆疊指標在 PendSV 期間的分工，才會明白為什麼後面的組語怎麼跑都不會弄亂執行緒的堆疊：')
  .fig({
    type: 'table', id: 'spmap', title: 'PendSV 換人時的 MSP vs PSP 分工',
    cols: ['時間點', '用哪支堆疊指標', '指在哪裡', '為什麼不會踩到對方'],
    rows: [
      { cells: ['① 被打斷前（Thread mode）', '<b>PSP</b>', '舊執行緒（main）堆疊 <code>0x20001018</code>', '一般執行緒固定用 PSP'] },
      { cells: ['② 硬體進入 PendSV', '硬體推入 <b>PSP</b>，再切去 <b>MSP</b>', 'PSP 降到 <code>0x20000ff8</code>；MSP 在 <code>0x20000b58</code>', '8 個暫存器留在舊執行緒自己的堆疊頂'], cls: 'hot' },
      { cells: ['③ PendSV 執行期間（Handler mode）', '<b>MSP</b>（<code>z_interrupt_stacks</code>）', 'MSP 供例外或巢狀中斷使用', '<b>PSP 完全靜止不動</b>：第 3 節讀出的 PSP 必是 ② 剛推完的位置'] },
      { cells: ['④ <code>msr PSP, ip</code> → <code>bx lr</code>', '硬體從新 <b>PSP</b> 彈出，切回 Thread mode', '新執行緒（idle）堆疊 <code>0x20000c28</code> → <code>0x20000c48</code>', '依 <code>EXC_RETURN</code> bit 2 = 1 選新 PSP 彈出 8 格'] },
    ],
    caption: '口訣：PendSV 自己站在 MSP 上工作，把 PSP 當成純粹的資料指標——先讀出舊執行緒的 PSP 存好，再換成新執行緒的 PSP。',
  })
  .p('硬體在 ② 切去 MSP 的同時，還把一個特殊值放進 lr，叫做 EXC_RETURN，記錄「返回時要回到哪一種模式、用哪一個堆疊」。進入 PendSV 時 lr 是 <code>0xfffffffd</code>。' +
     '把它想成一張「返回票」：它長得像位址，但不是程式位址。之後 <code>bx lr</code> 跳向它時，CPU 認出這張票，就做例外返回（彈出 8 個字），而不是跳到那個位址。',
     { cite: [['zephyr/arch/arm/include/cortex_m/exception.h', '* It is used to perform an exception return and to detect possible state'], ['zephyr/arch/arm/include/cortex_m/exception.h', '#define EXC_RETURN_INDICATOR_PREFIX            (0xFFU << 24)']] })
  .fig({
    type: 'table', id: 'excret',
    cols: ['位元', '<code>0xfffffffd</code> 的值', '意思'],
    rows: [
      { cells: ['bit 31–24', '<code>0xff</code>', '前綴：表示「這是 EXC_RETURN」'] },
      { cells: ['bit 4', '1', '標準 frame（8 個字，沒有浮點暫存器）'] },
      { cells: ['bit 3', '1', '返回 Thread mode（執行緒模式）'] },
      { cells: ['bit 2', '1', '返回後用 PSP：frame 在執行緒的堆疊上'], cls: 'hot' },
    ],
    caption: '各位元的定義見 exception.h 的 EXC_RETURN_* 註解。其他位元本章用不到。',
  })
  .aside('<code>cpu.h</code> 的 <code>_EXC_RETURN_SPSEL_Msk</code> 就是 bit 2。<code>svc.S</code> 用這個位元判斷 frame 在 MSP 還是 PSP 上。這個值第 6 回會被 <code>bx lr</code> 用到。',
     { kind: 'deep' })
  .conclude('進入 PendSV 時，硬體已把 main 的 r0–r3、r12、lr、pc、xPSR 共 32 B 推進 main 的堆疊，PSP 從 0x20001018 降到 0x20000ff8。',
    { proof: '<code>0xfc6</code> 時 <code>psp 0x20001018</code>；停在 <code>z_arm_pendsv</code> 第一行：<code>psp 0x20000ff8</code>、<code>lr 0xfffffffd</code>、<code>x/8wx $psp</code> → <code>0x0 0x10000000 0x0 0x2000021c 0x20001088 0x12c9 0xfce 0x41000000</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('找到被換下的執行緒', {
    goal: 'PendSV 拿到 main 的 struct k_thread 位址，知道剩下的暫存器要存到哪裡。',
    problem: 'r4–r11 還在 CPU 裡，要存進 main 的 <code>callee_saved</code>（第 1 回）。PendSV 被呼叫時沒有任何參數，它怎麼知道「被換下的是誰」？' +
      '答案很簡單：此刻 <code>_kernel.cpus[0].current</code> 還沒改，它就是被換下的那一個。' })
  .p('先說兩條組語指令。<code>ldr r1, =_kernel</code> 是把 <code>_kernel</code> 的<b>位址</b>載入 r1；<code>ldr r2, [r1, #off]</code> 是讀 <code>r1 + off</code> 那個位址的<b>內容</b>到 r2。')
  .code({
    file: SWH, fn: 'SECTION_FUNC(TEXT, z_arm_pendsv)', end: 'bx lr',
    from: '/* load _kernel into r1 and current k_thread into r2 */', to: 'add r0, r2',
    focus: {
      k:   { has: 'ldr r1, =_kernel', near: 72, refs: ['g-k'] },
      cur: { has: 'ldr r2, [r1, #_kernel_offset_to_current]', refs: ['g-cur'] },
      off: { has: 'ldr r0, =_thread_offset_to_callee_saved', near: 83, refs: ['g-cs'] },
      add: { has: 'add r0, r2', refs: ['g-cs'] },
    },
  })
  .p(`r1 = ${r('g-k', '<code>_kernel</code> 的位址')}；r2 = ${r('g-cur', '<code>_kernel.cpus[0].current</code>')}，也就是 <code>&amp;z_main_thread</code>。` +
     `接著 r0 = r2 + ${r('g-cs', '<code>callee_saved</code> 在 <code>struct k_thread</code> 裡的 offset')}。第 1 回量過，這個 offset 是 48。`)
  .p('<code>_kernel_offset_to_current</code> 與 <code>_thread_offset_to_callee_saved</code> 這些偏移常數是 build 時從 C 結構算出來、再給組語用的，所以組語不必自己知道結構長什麼樣子。',
     { cite: [OFS, '#define _kernel_offset_to_current \\'] })
  .fig({
    type: 'struct', id: 'reg', name: 'PendSV 前 4 條指令之後的暫存器（objdump 對照）',
    fields: [
      { id: 'g-k', name: 'r1', val: '0x2000021c', note: '&_kernel（0x808 ldr r1, [pc, #64]）' },
      { id: 'g-cur', name: 'r2', val: '0x200000d0', note: '[r1 + 8] = current = &z_main_thread', cls: 'hot' },
      { id: 'g-cs', name: 'r0', val: '0x20000100', note: 'r2 + 48 = &z_main_thread.callee_saved（0x80c mov.w r0, #48）', cls: 'hot' },
    ],
    caption: 'objdump 把兩個 offset 顯示成立即數：current 在 _kernel 的 offset 8，callee_saved 在 k_thread 的 offset 48（0x30）。',
  })
  .aside('這段裡的 <code>CONFIG_SLOW_FLASH_DATA</code>、<code>CONFIG_ARM_STORE_EXC_RETURN</code> 沒有列在 <code>B1</code> 的 <code>.config</code>，產生器判為未知而不灰掉，兩者在 <code>B1</code> 都沒開。開了 <code>ARM_STORE_EXC_RETURN</code> 時，這裡會多一條 <code>strb lr, ...</code>，把 EXC_RETURN 的低位元組存進執行緒。', { kind: 'deep' })
  .conclude('PendSV 從 _kernel.cpus[0].current 取得被換下的執行緒，再加上 offset 48，得到它的 callee_saved 位址。',
    { proof: 'objdump：<code>0x80a ldr r2, [r1, #8]</code>、<code>0x80c mov.w r0, #48</code>、<code>0x810 add r0, r2</code>；停在 <code>z_arm_pendsv</code> 時 <code>p/x _kernel.cpus[0].current</code> → <code>0x200000d0</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('用一條指令存下另一半', {
    goal: 'r4–r11 和 main 的 PSP 存進 z_main_thread.callee_saved。',
    problem: '硬體只自動存 caller-saved 那一組（第 1 回），r4–r11 還在 CPU 裡。換人之後，另一個執行緒會用這幾個暫存器，所以這裡必須自己存。' +
      'PSP 也要存：它現在指著剛剛那塊硬體 frame，沒有它，之後找不回 r0–r3 那一半。' })
  .code({
    file: SWH, fn: 'SECTION_FUNC(TEXT, z_arm_pendsv)', end: 'bx lr',
    from: '/* save callee-saved + psp in thread */', to: '#endif /* CONFIG_ARMV6_M_ARMV8_M_BASELINE */', toNear: 116,
    skip: [['#ifdef CONFIG_FPU_SHARING', '#endif /* CONFIG_FPU_SHARING */']],
    focus: {
      mrs:  { has: 'mrs ip, PSP', refs: ['s-psp'] },
      stm:  { has: 'stmia r0, {r4-r11, ip}', refs: ['s-r', 's-psp'] },
    },
  })
  .p(`<code>mrs ip, PSP</code>：<code>mrs</code> 是「讀特殊暫存器」，把 ${r('s-psp', 'PSP')} 的值讀進 ip（就是 r12）。PendSV 在 MSP 上跑，PSP 不會被它改到，所以讀到的正好是 main 推完 frame 之後的位置。`)
  .p(`<code>stmia r0, {r4-r11, ip}</code>：<code>stmia</code> 是「從 r0 指的位址開始，一次存多個暫存器，位址遞增」。9 個暫存器依序寫進 ${r('s-r', '<code>v1</code>…<code>v8</code>')} 和 <code>psp</code>，正好是第 1 回看過的 <code>struct _callee_saved</code> 的順序。`)
  .p('<code>B1</code> 是 ARMv7-M（Cortex-M3），<code>.config</code> 有 <code>CONFIG_ARMV7_M_ARMV8_M_MAINLINE=y</code>，所以走下方的 <code>#elif</code> 分支（上方 ARMv6-M 分支已灰掉，<code>B1</code> 不編譯），只有這一條指令。ARMv6-M 分支則要拆成好幾條：先存 r4–r7，再把 r8–r12 搬到 r3–r7 才能存。',
     { cite: [SWH, '/* Store current r4-r7 */'] })
  .fig({
    type: 'struct', id: 'cs', name: 'z_main_thread.callee_saved（GDB：stmia 執行後）',
    fields: [
      { id: 's-r', name: 'v1 … v8（r4–r11）', val: '0x0, 0x200000d0, 0x0, 0x0, 0x0, 0x8, 0x0, 0x0', note: 'v2 = r5 = &z_main_thread；v6 = r9 = 8' },
      { id: 's-psp', name: 'psp', val: '0x20000ff8', note: '指向剛被硬體推進去的 frame', cls: 'hot' },
    ],
    caption: '這 9 個值和進入 PendSV 時 GDB 讀到的 r4–r11、PSP 完全一樣。',
  })
  .conclude('一條 stmia 把 r4–r11 和 PSP 寫進 z_main_thread.callee_saved；psp 欄位是 0x20000ff8，指向硬體 frame。',
    { proof: '停在 <code>0x81a</code>（<code>stmia</code> 之後）：<code>p/x z_main_thread.callee_saved</code> → <code>v2 = 0x200000d0, v6 = 0x8, psp = 0x20000ff8</code>，其餘 0；與進入 PendSV 時的 <code>r5</code>、<code>r9</code>、<code>psp</code> 相同' })

  // ── 4 ────────────────────────────────────────────────
  .section('把被換下的狀態拼成一張完整的圖', {
    goal: '能指出 main 被換下時，每一個暫存器和每一項狀態存在哪一個位址。',
    problem: '前三節的資料分散在三個地方：main 的堆疊、<code>callee_saved</code>、還有上一回 <code>arch_swap</code> 寫的 <code>arch</code>。' +
      '這一章開頭的問題是「一個執行緒被換下 CPU 時，它的狀態存在哪裡？」現在可以把它們拼起來，完整回答。' })
  .p(`從 <code>struct k_thread</code> 出發，順著指標就能找回一切：${r('w-cs', '<code>callee_saved</code>')} 有 r4–r11，它的 ${r('w-psp', '<code>psp</code>')} 指向堆疊上的 ${r('w-frame', '硬體 frame')}，frame 裡有 r0–r3、r12、lr、pc、xPSR。` +
     `${r('w-arch', '<code>arch</code>')} 記著換下前的中斷遮罩，${r('w-state', '<code>thread_state</code>')} 記著它還能不能跑。`)
  .fig({
    type: 'memory', id: 'whole', title: 'main 被換下時的完整狀態（B1，寬度是示意）',
    regions: [
      { id: 'w-state', label: 'thread_state', sub: '0x08', w: 4, cls: 'meta' },
      { id: 'w-cs', label: 'callee_saved', sub: 'r4–r11', w: 4, cls: 'hot' },
      { id: 'w-psp', label: 'psp', sub: '0x20000ff8', w: 3, cls: 'hot' },
      { id: 'w-arch', label: 'arch', sub: 'basepri 0 · -11', w: 4, cls: 'info' },
      { id: 'w-gap', label: '⋯', sub: 'RAM', w: 1, cls: 'dim' },
      { id: 'w-frame', label: '硬體 frame', sub: '0x20000ff8 · 32 B', w: 5, cls: 'hot' },
      { id: 'w-stk', label: '堆疊其餘', sub: '到 0x20001048', w: 4, cls: 'data' },
    ],
    ptrs: [ { id: 'w-ptr', label: 'psp 指到這裡', at: 'w-frame' } ],
    spans: [
      { id: 'w-kt', label: 'z_main_thread（0x200000d0）', from: 'w-state', to: 'w-arch', side: 'bottom' },
      { id: 'w-ms', label: 'z_main_stack', from: 'w-frame', to: 'w-stk', side: 'bottom' },
    ],
    caption: '左半是 z_main_thread（.bss），右半是 z_main_stack（noinit）。硬體 frame 裡依序是 r0–r3、r12、lr、pc、xPSR。callee_saved.psp 這一格是兩邊之間唯一的連結。',
  })
  .p('換句話說，<b>一個被換下的執行緒，在 CPU 上沒有留下任何東西</b>。要讓它回來，只需要 <code>struct k_thread</code> 的位址。下一回 PendSV 對 idle 做的，就是反過來的動作。')
  .aside('main 這次是 abort，存下的狀態不會再被用到。換成一般情況，例如執行緒呼叫 <code>k_sleep</code> 被換下，這張圖完全一樣：PendSV 不知道、也不在乎它為什麼被換下。', { kind: 'note' })
  .conclude('main 的狀態分成三處：r4–r11 和 PSP 在 callee_saved，r0–r3、r12、lr、pc、xPSR 在 PSP 指向的堆疊 frame，中斷遮罩和回傳值在 arch。',
    { proof: '<code>&amp;z_main_thread.callee_saved</code> = <code>0x200000d0</code> + 48 = <code>0x20000100</code>；<code>callee_saved.psp</code> = <code>0x20000ff8</code>；<code>x/8wx 0x20000ff8</code> 的 pc 格 = <code>0xfce</code>；<code>arch.basepri</code> = 0' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>z_arm_pendsv</code> 第一行和 <code>0x81a</code>（<code>stmia</code> 之後），對照本回的完成狀態：</p>' +
    '<ol><li>進 PendSV 前 PSP=<code>0x20001018</code>，進入後 PSP=<code>0x20000ff8</code>：硬體推了 32 B。</li>' +
    '<li><code>x/8wx $psp</code> 依序是 r0–r3、r12、lr、pc、xPSR，pc=<code>0xfce</code>。</li>' +
    '<li><code>p/x _kernel.cpus[0].current</code> → <code>0x200000d0</code>：PendSV 存的是 main。</li>' +
    '<li><code>p/x z_main_thread.callee_saved</code> → r4–r11 與進入時相同，<code>psp = 0x20000ff8</code>。</li></ol>' +
    '<p><b>main 的每一個暫存器都有了存放的位置。</b></p>')
  .next('main 已經完整存好了，但 CPU 上還是 main 的 PSP，<code>current</code> 也還指著 main。' +
        '下一回看 <code>z_arm_pendsv</code> 的後半：讀 <code>ready_q.cache</code>、換上 idle 的 TLS 和 BASEPRI、載入它的 r4–r11 和 PSP，最後用一條 <code>bx lr</code> 讓硬體把 idle 的 frame 彈出來。')
  .emit();
