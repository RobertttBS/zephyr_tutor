// 第 1 回：把一個執行緒裝進一個結構
const S = require('../../tools/code-story/scripts/story-lib.js');
const P = S.project({ root: require('os').homedir() + '/zephyrproject',
                      config: require('os').homedir() + '/zephyrproject/build/zephyr/.config' });
const r = (id, h) => `<span data-ref="${id}">${h}</span>`;

const TH = 'zephyr/include/zephyr/kernel/thread.h';
const ATH = 'zephyr/include/zephyr/arch/arm/thread.h';
const INIT = 'zephyr/kernel/init.c';
const SWH = 'zephyr/arch/arm/core/cortex_m/swap_helper.S';

P.chapter({ series: __dirname + '/series.json', n: 1 })

  // ── 1 ────────────────────────────────────────────────
  .section('讓排程器能把執行緒排隊並比較先後', {
    goal: '每個執行緒都帶著排隊用的節點、優先級和狀態，排程器不必另外配置記憶體就能排隊和比較。',
    problem: '排程器要做三件事：把能跑的執行緒串成佇列、比較誰的優先級高、知道誰現在不能跑。' +
      '如果這些資料放在別處，每次排隊都要另外找地方放。最簡單的做法，是<b>預先放在執行緒自己身上</b>。' +
      '你可以先猜：結構裡應該有一個串列節點、一個優先級數字、一個狀態欄位。' })
  .p('Zephyr 用 <code>struct k_thread</code> 代表一個執行緒。它的第一個成員是 <code>struct _thread_base</code>，裡面就是排程器要用的資料。我們看它的前半段：')
  .code({
    file: TH, fn: 'struct _thread_base {',
    from: "/* this thread's entry in a ready/wait queue */", to: 'uint8_t thread_state;',
    skip: [['* scheduler lock count and thread priority', '* 0x0080.']],
    focus: {
      node:  { has: 'sys_dnode_t qnode_dlist;', refs: ['b-q'] },
      pend:  { has: '_wait_q_t *pended_on;', refs: ['b-pend'] },
      opt:   { has: 'uint16_t user_options;', refs: ['b-opt'] },
      prio:  { has: 'int8_t prio;', near: 82, refs: ['b-prio'] },
      lock:  { has: 'uint8_t sched_locked;', near: 83, refs: ['b-lock'] },
      state: { has: 'uint8_t thread_state;', refs: ['b-state'] },
    },
  })
  .p(`第一個成員是 ${r('b-q', '排隊用的節點')}。<code>sys_dnode_t</code> 是雙向串列的節點，<code>rbnode</code> 是紅黑樹的節點，兩者放在 <code>union</code> 裡共用同一塊記憶體，因為能跑的執行緒排在 ready queue，等東西的執行緒排在 wait queue，同一時間只會在其中一個。計時用的 timeout 佇列另有自己的節點，下一節會看到。` +
     '節點直接嵌在執行緒裡，所以把執行緒放進佇列<b>不需要配置任何記憶體</b>，只要改幾個指標。')
  .p(`接著是 ${r('b-prio', '<code>prio</code>')}：有號的 8 位元優先級，負數代表 cooperative 執行緒（Ch5 細講）。` +
     `它和 ${r('b-lock', '<code>sched_locked</code>')} 頭尾相接，合成一個 16 位元的 <code>preempt</code>，讓「能不能被搶」只要比較一個數字：<code>preempt &gt;= 0x0080</code> 就不能被搶。` +
     '原因是兩種情況都會讓它達到 <code>0x0080</code>：cooperative 執行緒的 <code>prio</code> 是負數，當成無號數是 <code>0x80</code>–<code>0xff</code>；鎖住排程器時，高位元組 <code>sched_locked</code> 不是 0。',
     { cite: [TH, 'looked at the value as unsigned.'] })
  .p(`最後是 ${r('b-state', '<code>thread_state</code>')}：一個位元組的狀態 bitmask，下一回整回都在講它。` +
     `中間的 ${r('b-pend', '<code>pended_on</code>')} 記住執行緒正在等哪一個 <b>wait queue</b>（等待佇列：拿不到資源的執行緒排隊睡覺的地方，Ch7 細講），${r('b-opt', '<code>user_options</code>')} 存建立時給的選項（例如 <code>K_ESSENTIAL</code>）。`)
  .aside('灰掉的 <code>CONFIG_SCHED_DEADLINE</code>、<code>CONFIG_SCHED_SCALABLE</code>、<code>CONFIG_WAITQ_SCALABLE</code> 在 <code>B1</code> 都沒有開，所以 <code>B1</code> 沒有 <code>prio_deadline</code>、<code>order_key</code> 這兩個欄位。' +
     '<code>B1</code> 是 <b>little endian</b>（小端序：多位元組整數的低位元組放在較低位址），所以偏移 14 的 <code>prio</code> 是 16 位元 <code>preempt</code> 的低位元組、偏移 15 的 <code>sched_locked</code> 是高位元組。', { kind: 'deep' })
  .fig({
    type: 'struct', id: 'base', name: 'z_main_thread.base 前半（GDB：停在 main）',
    fields: [
      { id: 'b-q', name: 'qnode_dlist / qnode_rb', type: 'union · 8 B', note: 'offset 0', cls: 'meta' },
      { id: 'b-pend', name: 'pended_on', type: '_wait_q_t *', note: 'offset 8' },
      { id: 'b-opt', name: 'user_options', type: 'uint16_t', val: '0x1', note: 'offset 12 · K_ESSENTIAL' },
      { id: 'b-prio', name: 'prio', type: 'int8_t', val: '0', note: 'offset 14', cls: 'hot' },
      { id: 'b-lock', name: 'sched_locked', type: 'uint8_t', note: 'offset 15' },
      { id: 'b-state', name: 'thread_state', type: 'uint8_t', val: '0x80', note: 'offset 16 · QUEUED', cls: 'hot' },
    ],
    caption: '排隊節點放在最前面（offset 0），所以串列節點的位址就是執行緒的位址。',
  })
  .conclude('排程器需要的排隊節點、優先級和狀態都嵌在執行緒自己的 base 裡，排隊和比較都不用配置記憶體。',
    { proof: '停在 <code>main</code>：<code>p z_main_thread.base.prio</code> → <code>0</code>，<code>p/x z_main_thread.base.thread_state</code> → <code>0x80</code>；<code>ptype/o</code> 顯示 <code>thread_state</code> 在 offset 16' })

  // ── 2 ────────────────────────────────────────────────
  .section('讓等待中的執行緒能被叫醒', {
    goal: '執行緒睡覺或等待時，身上帶著叫醒它需要的資料。',
    problem: '執行緒呼叫 <code>k_sleep</code> 或等一個 semaphore 時會離開 CPU。之後有兩種方式叫醒它：時間到了，或別人給了它要的東西。' +
      '叫醒的人要能找到它，還要能把結果交給它。所以執行緒身上還需要一個計時用的節點，和一個放結果的位置。' })
  .p('<code>_thread_base</code> 的後半段就是這兩樣東西：')
  .code({
    file: TH, fn: 'struct _thread_base {',
    from: '/* data returned by APIs */', to: '#endif /* CONFIG_SYS_CLOCK_EXISTS */',
    focus: {
      data: { has: 'void *swap_data;', refs: ['w-data'] },
      to:   { has: 'struct _timeout timeout;', refs: ['w-to'] },
    },
  })
  .p(`${r('w-to', '<code>timeout</code>')} 是一個計時節點（<code>B1</code> 開啟 <code>CONFIG_SYS_CLOCK_EXISTS=y</code>，所以這個欄位存在且不會反灰）。執行緒要睡 10 ms，核心就把這個節點掛進全系統的 timeout 佇列，時間到了再由核心把它叫醒（Ch11 細講）。` +
     `${r('w-data', '<code>swap_data</code>')} 是一個指標，讓叫醒它的一方把資料交給它。例如在 message queue 上等訊息的執行緒，先把自己的緩衝區位址放在這裡，送訊息的一方直接把訊息複製進去。`,
     { cite: ['zephyr/kernel/msg_q.c', '(void)memcpy(pending_thread->base.swap_data, data,'] })
  .p('等一個物件時，執行緒會被串進那個物件的 wait queue，並把物件記在上一節的 <code>pended_on</code>。' +
     '<code>struct k_thread</code> 本身還有一個 <code>join_queue</code>：其他執行緒呼叫 <code>k_thread_join</code> 等它結束時，就排在這裡。',
     { cite: [TH, '_wait_q_t join_queue;'] })
  .fig({
    type: 'struct', id: 'wait', name: 'z_main_thread.base 後半（B1）',
    fields: [
      { id: 'w-data', name: 'swap_data', type: 'void *', note: 'offset 20' },
      { id: 'w-to', name: 'timeout', type: 'struct _timeout · 24 B', note: 'offset 24：node 8 B、dticks 8 B、fn 4 B、補齊 4 B', cls: 'meta' },
      { gap: 'base 到這裡結束，共 48 B' },
    ],
    caption: 'thread_state 後面有 3 B 空洞，因為 swap_data 是指標，要 4 B 對齊。',
  })
  .conclude('等待和睡眠需要的計時節點與結果指標也放在 base 裡，所以叫醒一個執行緒同樣不用配置記憶體。',
    { proof: '<code>p sizeof(struct _thread_base)</code> → <code>48</code>；<code>ptype/o</code>：<code>swap_data</code> 在 20、<code>timeout</code> 在 24（24 B）' })

  // ── 3 ────────────────────────────────────────────────
  .section('替被換下的執行緒預留暫存器的位置', {
    goal: '每個執行緒身上都有一塊固定的位置，在它被換下時存放一部分 CPU 暫存器。',
    problem: '執行緒被換下 CPU 時，它的計算做到一半，暫存器裡都是它的資料。下一個執行緒一跑，這些值就被蓋掉。' +
      '所以換下之前必須把暫存器存到某個地方，換回來時再載回去。那要存哪些、存在哪？' })
  .p('先說一個名詞。ARM 的函式呼叫慣例把暫存器分成兩組：<b>caller-saved</b>（r0–r3、r12、lr）是被呼叫的函式可以隨便改的；<b>callee-saved</b>（r4–r11）是被呼叫的函式如果要用，必須先存起來、離開前還原。' +
     'Zephyr 在執行緒身上只留 callee-saved 這一組的位置：')
  .code({
    file: ATH, fn: 'struct _callee_saved {',
    focus: {
      r4:  { has: 'uint32_t v1;  /* r4 */', refs: ['c-r'] },
      r11: { has: 'uint32_t v8;  /* r11 */', refs: ['c-r'] },
      psp: { has: 'uint32_t psp; /* r13 */', refs: ['c-psp'] },
    },
  })
  .p(`${r('c-r', '<code>v1</code>…<code>v8</code>')} 依序對應 r4–r11，註解寫了對應關係。` +
     `最後一格 ${r('c-psp', '<code>psp</code>')} 存執行緒的堆疊指標。為什麼要存堆疊指標？因為另一半暫存器不在這裡，而是在<b>執行緒自己的堆疊上</b>，只要記住 PSP，就找得到它們。`)
  .p('那 r0–r3、r12、lr、pc、xPSR 呢？Cortex-M 在進入例外時，硬體會自動把這 8 個暫存器推進目前的堆疊。PendSV 是例外，所以換人時這 8 個已經被硬體存好了。第 5 回用 GDB 量給你看。')
  .aside('灰掉的 <code>lr</code> 只在 <code>CONFIG_USE_SWITCH</code> 時存在。<code>B1</code> 沒開 <code>USE_SWITCH</code>，走的是 PendSV 路徑（第 4 回），所以 <code>B1</code> 的 <code>_callee_saved</code> 只有 9 格、36 B。', { kind: 'deep' })
  .fig({
    type: 'struct', id: 'cs', name: 'z_idle_threads[0].callee_saved（GDB：停在 main，idle 還沒跑過）',
    fields: [
      { id: 'c-r', name: 'v1 … v8（r4–r11）', type: '8 × uint32_t', val: '全部 0x0', note: 'offset 48–79' },
      { id: 'c-psp', name: 'psp', type: 'uint32_t', val: '0x20000c28', note: 'offset 80 · 指向 idle 堆疊上的初始 frame', cls: 'hot' },
    ],
    caption: 'idle 還沒跑過，所以 r4–r11 是 0；psp 已經指好它的堆疊（Ch3 第 4 回的 arch_new_thread 填的）。',
  })
  .conclude('執行緒身上只存 r4–r11 和 PSP 共 36 B；其餘 8 個暫存器由硬體推進執行緒自己的堆疊，靠存下的 PSP 找回來。',
    { proof: '<code>p/x z_idle_threads[0].callee_saved</code> → <code>v1</code>–<code>v8</code> 全 <code>0x0</code>、<code>psp = 0x20000c28</code>；<code>ptype/o</code>：<code>callee_saved</code> 在 offset 48，大小 36' })

  // ── 4 ────────────────────────────────────────────────
  .section('把只屬於 Cortex-M 的狀態放在最後', {
    goal: '換人時還需要、但只有 Cortex-M 才有的狀態，也有固定的位置。',
    problem: '除了暫存器，換人時還有兩樣東西要記：這個執行緒換下時中斷是鎖住還是打開的；以及它被換回來時，換人的函式要回傳什麼值。' +
      '這兩樣跟 CPU 架構有關，放在通用的 <code>_thread_base</code> 裡不合適。' })
  .p('Zephyr 把它們放進架構自己定義的 <code>struct _thread_arch</code>：')
  .code({
    file: ATH, fn: 'struct _thread_arch {', title: 'struct _thread_arch（節錄）',
    to: '#endif', toNear: 90,
    focus: {
      bp:  { has: 'uint32_t basepri;', refs: ['a-bp'] },
      ret: { has: 'uint32_t swap_return_value;', refs: ['a-ret'] },
    },
  })
  .p(`${r('a-bp', '<code>basepri</code>')} 存換下時的中斷鎖狀態。Ch3 說過，<code>B1</code> 用 BASEPRI 暫存器擋中斷，所以「鎖住了沒有」就是一個 BASEPRI 值。` +
     `${r('a-ret', '<code>swap_return_value</code>')} 存換人函式的回傳值。註解說得很直接：堆疊 frame 裡的 r0 不能可靠地寫入，所以回傳值另外放一格。`)
  .p('<code>struct k_thread</code> 把它放在最後一個成員，原始碼註解要求它<b>必須永遠在最後</b>。',
     { cite: [TH, '/** arch-specifics: must always be at the end */'] })
  .p('誰會用這兩格？第 4 回的 <code>arch_swap</code> 在換下時寫入，第 6 回的 PendSV 在換上時讀出 <code>basepri</code>。')
  .fig({
    type: 'struct', id: 'arch', name: 'z_main_thread.arch（GDB：main 結束、正要請求 PendSV 時）',
    fields: [
      { id: 'a-bp', name: 'basepri', type: 'uint32_t', val: '0x0', note: 'offset 120 · 換下前中斷是打開的', cls: 'hot' },
      { id: 'a-ret', name: 'swap_return_value', type: 'uint32_t', val: '0xfffffff5', note: 'offset 124 · -EAGAIN（-11）' },
    ],
    caption: '這兩格只在換人前後有意義；執行緒正在跑時，它們的值不會被讀。',
  })
  .aside('<code>_thread_arch</code> 後面還有 <code>CONFIG_FPU_SHARING</code>、<code>CONFIG_ARM_STORE_EXC_RETURN</code>、<code>CONFIG_USERSPACE</code> 的欄位，<code>B1</code> 都沒開，<code>arch</code> 只有 8 B。' +
     '有開 <code>ARM_STORE_EXC_RETURN</code> 時，PendSV 還會把例外返回代碼（<code>EXC_RETURN</code>，硬體進入例外時放在 <code>lr</code> 的特殊返回票，第 5 回細講）的低位元組存進 <code>mode_exc_return</code>。', { kind: 'deep' })
  .conclude('中斷鎖狀態和換人回傳值放在 struct k_thread 最後的 arch 裡，B1 只有這兩格、共 8 B。',
    { proof: '<code>ptype/o</code>：<code>arch</code> 在 offset 120，大小 8；main 換下前 <code>p/x z_main_thread.arch.basepri</code> → <code>0x0</code>，<code>swap_return_value</code> → <code>0xfffffff5</code>（-11）' })

  // ── 5 ────────────────────────────────────────────────
  .section('只留下這個 build 用得到的欄位', {
    goal: '結構只包含 B1 開啟的功能需要的欄位，大小在編譯期就固定。',
    problem: '<code>struct k_thread</code> 要支援 userspace、SMP（多核：一顆晶片有好幾個 CPU 同時跑同一個核心）、FPU、執行緒名稱這些功能，全部欄位加起來很大。' +
      '但 <code>B1</code> 只是 hello_world，大部分功能沒開。每個執行緒都帶著用不到的欄位，記憶體就浪費了。' })
  .p('看 <code>struct k_thread</code> 本體。每個可選功能都包在 <code>#if</code> 裡，<code>B1</code> 沒開的功能段落已略過：')
  .code({
    file: TH, fn: 'struct k_thread {',
    skip: [['#if defined(CONFIG_USERSPACE)', '#endif /* CONFIG_EVENTS */'],
           ['#if defined(CONFIG_THREAD_MONITOR)', '#endif /* CONFIG_USE_SWITCH */'],
           ['#ifdef CONFIG_DEMAND_PAGING_THREAD_STATS', '#endif /* CONFIG_SMP */'],
           ['* True when the priority-inheritance fields below and in struct k_mutex', '* this header is included first.'],
           ['* List of all mutexes currently held by this thread.', '* and to propagate priority boosts through the ownership chain.']],
    focus: {
      base: { has: 'struct _thread_base base;', refs: ['k-base'] },
      cs:   { has: 'struct _callee_saved callee_saved;', refs: ['k-cs'] },
      tls:  { has: 'uintptr_t tls;', refs: ['k-tls'] },
      pi:   { has: '#if Z_MUTEX_PI_ENABLED', refs: ['k-pi'] },
      arch: { has: 'struct _thread_arch arch;', refs: ['k-arch'] },
    },
  })
  .p('略過的大段落全部是 <code>B1</code> 沒開的功能，例如 userspace、SMP、<code>USE_SWITCH</code>；完整清單在進階說明。另外 2 段小的略過是註解。真正留下來的有：')
  .p(`${r('k-base', '<code>base</code>')}（第 1、2 節）、${r('k-cs', '<code>callee_saved</code>')}（第 3 節）、<code>init_data</code>、<code>join_queue</code>、<code>resource_pool</code>、` +
     `${r('k-tls', '<code>tls</code>')}（指向這個執行緒的 TLS 區，第 3 回看它在堆疊上的位置）、` +
     `${r('k-pi', 'mutex 優先級繼承的三個欄位')}，以及 ${r('k-arch', '<code>arch</code>')}（第 4 節）。`)
  .aside('被略過的 <code>#if</code> 段落與 <code>B1</code> 的設定：<code>CONFIG_USERSPACE</code>、<code>CONFIG_POLL</code>、<code>CONFIG_WAITQ_SCALABLE</code>、<code>CONFIG_EVENTS</code>、<code>CONFIG_THREAD_MONITOR</code>、<code>CONFIG_THREAD_NAME</code>、<code>CONFIG_THREAD_CUSTOM_DATA</code>、<code>CONFIG_THREAD_USERSPACE_LOCAL_DATA</code>、<code>CONFIG_THREAD_STACK_INFO</code>、<code>CONFIG_USE_SWITCH</code>、<code>CONFIG_DEMAND_PAGING_THREAD_STATS</code>、<code>CONFIG_OBJ_CORE_THREAD</code>、<code>CONFIG_SMP</code> 都沒開。' +
     '<code>errno_var</code> 也不存在：<code>B1</code> 有 <code>CONFIG_LIBC_ERRNO=y</code>，條件 <code>!defined(CONFIG_LIBC_ERRNO)</code> 不成立。' +
     '<code>Z_MUTEX_PI_ENABLED</code> 是 <code>CONFIG_PRIORITY_CEILING &lt; CONFIG_NUM_PREEMPT_PRIORITIES</code>，<code>B1</code> 是 -128 &lt; 15，所以成立。', { kind: 'deep' })
  .fig({
    type: 'memory', id: 'kt', title: 'B1 的 struct k_thread（128 B，低位址在左）',
    regions: [
      { id: 'k-base', label: 'base', sub: '0–47 · 48 B', w: 12, cls: 'meta' },
      { id: 'k-cs', label: 'callee_saved', sub: '48–83 · 36 B', w: 9, cls: 'hot' },
      { id: 'k-misc', label: '3 個欄位', sub: '84–99 · 16 B', w: 6, cls: 'dim' },
      { id: 'k-tls', label: 'tls', sub: '100 · 4 B', w: 2, cls: 'dim' },
      { id: 'k-pi', label: 'mutex PI', sub: '104–119 · 16 B', w: 6, cls: 'dim' },
      { id: 'k-arch', label: 'arch', sub: '120–127 · 8 B', w: 3, cls: 'hot' },
    ],
    caption: '換人時真正會被讀寫的是兩塊 hot：callee_saved 和 arch。「3 個欄位」是 init_data、join_queue、resource_pool；mutex PI 的 16 B 含 3 B 空洞。寬度是示意。',
  })
  .p('在 <code>B1</code>，兩個執行緒各有一份這樣的結構：<code>z_main_thread</code> 和 <code>z_idle_threads[0]</code>。另外還有一份 <code>_thread_dummy</code>，它不是真的執行緒，只是開機時的替身（Ch3 第 4 回）。三份都是核心的普通全域變數，沒有初始值，所以放在 <code>.bss</code>。',
     { cite: [[INIT, 'struct k_thread z_main_thread;'], [INIT, 'struct k_thread z_idle_threads[CONFIG_MP_MAX_NUM_CPUS];'], ['zephyr/kernel/sched.c', '__incoherent struct k_thread _thread_dummy;']] })
  .conclude('B1 的 struct k_thread 在編譯期就固定成 128 B，main 和 idle 各一份放在 .bss。',
    { proof: '<code>p sizeof(struct k_thread)</code> → <code>128</code>；<code>nm -S</code>：<code>z_main_thread</code> <code>0x200000d0</code> 大小 <code>0x80</code>、<code>z_idle_threads</code> <code>0x20000050</code> 大小 <code>0x80</code>，類型 <code>B</code>（.bss）' })

  .verify('<p>在 QEMU 用 GDB 停在 <code>main</code>，執行 <code>ptype/o struct k_thread</code>，對照本回的完成狀態：</p>' +
    '<ol><li><code>base</code> 在 offset 0，大小 48；<code>thread_state</code> 在 16。</li>' +
    '<li><code>callee_saved</code> 在 offset 48，大小 36（9 格 <code>uint32_t</code>）。</li>' +
    '<li><code>arch</code> 在 offset 120，大小 8（<code>basepri</code>、<code>swap_return_value</code>）。</li>' +
    '<li>總大小 <code>/* total size (bytes): 128 */</code>。</li>' +
    '<li><code>p/x &amp;z_main_thread</code> → <code>0x200000d0</code>，<code>p/x &amp;z_idle_threads[0]</code> → <code>0x20000050</code>，相差正好 128。</li></ol>' +
    '<p><b>一個執行緒需要被記住的資料，都有了固定的位置。</b></p>')
  .next('結構有了，但 <code>thread_state</code> 那一個位元組我們只說了「是 bitmask」。為什麼 main 正在跑時它是 <code>0x80</code>，idle 卻是 <code>0x00</code>？' +
        '下一回拆開這 8 個位元，看核心怎麼只用一個位元組判斷「這個執行緒能不能跑」。')
  .emit();
