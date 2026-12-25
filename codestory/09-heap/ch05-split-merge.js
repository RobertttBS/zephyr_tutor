// 第 5 回：要的時候切開，還的時候合併
const { P, F, r, strip } = require('./common.js');
const WALK = { href: '../../codeviz/09-heap/split-merge.html', label: '逐步看切開與合併' };

const H = ['h', 6, 1, '管理資料'];
const T = ['t', 1, 0, '空'];
const g = (id, name, chunks, note) => ({ name, note, regions: strip(id, chunks) });

P.chapter({ series: __dirname + '/series.json', n: 5 })
  .recall('上回說到，空 chunk 依大小掛在 bucket 上，<code>avail_buckets</code> 記哪組非空。歸還 A、C 之後，借 60 B 需要 8 單位，卻只有 6 單位和 1 單位的空 chunk。')

  // ── 1 ────────────────────────────────────────────────
  .section('拿到太大的塊，就把多的切下來', {
    goal: '只交出需要的單位數，剩下的馬上可以再借給別人。',
    problem: '<code>alloc_chunk</code> 給的 chunk 常常比需要的大，例如借 40 B（6 單位）卻拿到 25 單位。整塊交出去就浪費了 19 單位。' })
  .code({
    file: F.heapc, fn: 'void *sys_heap_alloc(struct sys_heap *heap, size_t bytes)', from: 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);', to: 'set_chunk_used(h, c, true);',
    focus: {
      sz: { has: 'chunksz_t chunk_sz = bytes_to_chunksz(h, bytes, 0);', refs: ['sp-a'] },
      sp: { has: 'split_chunks(h, c, c + chunk_sz);', state: 'sp:切之後', refs: ['sp-a', 'sp-rest'] },
      add: { has: 'free_list_add(h, c + chunk_sz);', refs: ['sp-rest'] },
      used: { has: 'set_chunk_used(h, c, true);', refs: ['sp-a'] },
    },
  })
  .p('<code>bytes_to_chunksz</code> 把位元組數加上 4 B 表頭，再往上湊成單位數：40 B 是 6 單位，60 B 是 8 單位。', { cite: [F.heaph, 'static ALWAYS_INLINE chunksz_t bytes_to_chunksz'] })
  .p('切開只是改表頭的四個數字，資料完全沒有搬動：')
  .code({
    file: F.heapc, fn: 'static void split_chunks(struct z_heap *h, chunkid_t lc, chunkid_t rc)', title: 'split_chunks（節錄）', from: 'chunksz_t sz0 = chunk_size(h, lc);',
    focus: {
      a: { has: 'set_chunk_size(h, lc, lsz);' },
      b: { has: 'set_chunk_size(h, rc, rsz);' },
      c: { has: 'set_left_chunk_size(h, rc, lsz);' },
      d: { has: 'set_left_chunk_size(h, right_chunk(h, rc), rsz);' },
    },
  })
  .fig({
    type: 'memory', id: 'sp', title: '第一次借 40 B：chunk 6 切成兩段',
    states: [
      g('sp', '切之前', [H, ['a', 25, 0, '空']], 'alloc_chunk 剛把 chunk 6 從 bucket 4 拿下來。'),
      g('sp', '切之後', [H, ['a', 6, 1, 'A'], ['rest', 19, 0, '空']], 'chunk 6 剩 6 單位並標成使用中；chunk 12（19 單位）加回 bucket 4。'),
    ],
    caption: '四次寫入：兩段各自的大小，以及兩段右邊鄰居記的 LEFT_SIZE。',
  })
  .conclude('sys_heap_alloc 把多出來的尾端切成新的空 chunk，掛回它大小對應的 bucket。',
    { proof: 'GDB step 1：<code>[c6 size=6 used=1] [c12 size=19 used=0 left=6]</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('歸還時馬上和鄰居合併', {
    goal: '相鄰的空 chunk 永遠不會並存。',
    problem: 'A、C 已經空著，中間夾著使用中的 B。現在 B 也要還。如果只把 B 標成空的，三段 6 單位並排，仍然放不下 8 單位。' })
  .code({
    file: F.heapc, fn: 'static void free_chunk(struct z_heap *h, chunkid_t c)', title: 'free_chunk（節錄）', from: 'chunkid_t rc = right_chunk(h, c);',
    skip: [['} else if (SYS_HEAP_HARDENING_FULL) {', 'verify_chunk_canary(h, lc, chunk_mem(h, lc));'], ['if (SYS_HEAP_HARDENING_FULL) {', 'poison_chunk_canary(h, c);', 214]],
    focus: {
      r: { has: 'if (!chunk_used(h, rc)) {', state: 'mg:併右邊' },
      rm: { has: 'free_list_remove(h, rc);' },
      l: { has: 'if (!chunk_used(h, lc)) {', state: 'mg:併左邊' },
      ml: { has: 'merge_chunks(h, lc, c);', state: 'mg:併左邊' },
      add: { has: 'free_list_add(h, c);', state: 'mg:併左邊' },
    },
    note: '<code>free_chunk_check</code> 和 <code>FULL</code> 等級的檢查在本章的設定下不起作用。',
  })
  .p('順序是：先看右邊、再看左邊。鄰居是空的，就<b>先從它的 bucket 拿掉</b>（大小要變了，原本那組不再適用），再合併。最後把合併好的結果放進新大小的 bucket，只放一次。')
  .code({
    file: F.heapc, fn: 'static void merge_chunks(struct z_heap *h, chunkid_t lc, chunkid_t rc)',
    focus: {
      s: { has: 'set_chunk_size(h, lc, newsz);' },
      l: { has: 'set_left_chunk_size(h, right_chunk(h, rc), newsz);' },
    },
  })
  .p('合併更簡單：左邊那塊的大小改成兩者之和，再讓右邊的鄰居知道新的 <code>LEFT_SIZE</code>。被併掉的表頭變成普通的資料，正常使用時沒有人會再讀它。')
  .fig({
    type: 'memory', id: 'mg', title: '歸還 B（chunk 12）',
    states: [
      g('mg', '歸還前', [H, ['a', 6, 0, '空'], ['b', 6, 1, 'B'], ['c', 6, 0, '空'], ['d', 6, 1, 'D'], T], '歸還前。avail = 0x05。'),
      g('mg', '併右邊', [H, ['a', 6, 0, '空'], ['b', 12, 0, 'B + C'], ['d', 6, 1, 'D'], T], '右邊的 C 是空的：併進來，chunk 12 變 12 單位。'),
      g('mg', '併左邊', [H, ['a', 18, 0, 'A + B + C'], ['d', 6, 1, 'D'], T], '左邊的 A 是空的：整段併到 chunk 6，18 單位，掛到 bucket 4。avail = 0x11。'),
    ],
    caption: 'D 的 LEFT_SIZE 由 6 改成 18。兩次合併都只改表頭。',
    walk: WALK,
  })
  .conclude('free_chunk 先併右邊、再併左邊，併完才掛回一個 bucket，所以不會有兩個相鄰的空 chunk。',
    { proof: 'GDB step 6：<code>[c6 size=18 used=0] [c24 size=6 used=1 left=18]</code>，<code>free=144</code>、<code>avail=0x11</code>' })

  // ── 3 ────────────────────────────────────────────────
  .section('歸還前先檢查是不是弄壞了', {
    goal: '知道預設開著的兩項檢查能抓到哪兩種錯誤。',
    problem: '表頭和使用者資料緊緊相鄰。程式多寫幾個位元組，就會蓋掉右邊 chunk 的表頭；同一塊還兩次，會讓它被掛進串列兩次。這些錯誤如果不當場抓到，之後會在完全無關的地方爆炸。' })
  .code({
    file: F.heapc, fn: 'void sys_heap_free(struct sys_heap *heap, void *mem)', title: 'sys_heap_free（節錄：BASIC 等級會執行的檢查）',
    from: 'if (SYS_HEAP_HARDENING_BASIC && !chunk_used(h, c)) {', to: '}', toNear: 336,
    focus: { d: { has: 'if (SYS_HEAP_HARDENING_BASIC && !chunk_used(h, c)) {', refs: ['ck-d'] } },
    skip: [['IF_ENABLED(CONFIG_SYS_HEAP_RELEASE_HOOK,', '*/']],
  })
  .p('第二項檢查是 <code>left_chunk(h, right_chunk(h, c)) != c</code>：往右走一步、再往左走回來，應該回到自己。右邊那塊的 <code>LEFT_SIZE</code> 正好緊接在自己 chunk 的後面，寫超出 chunk 就先蓋到它。注意 chunk 會湊成 8 B 的倍數：借 40 B 實際有 44 B 可寫，第 41～44 個位元組蓋不到任何表頭，這項檢查不會有反應；第 45 個才會蓋到。檢查也只在歸還時做，不是寫壞的當下。', { cite: [F.heapc, 'left_chunk(h, right_chunk(h, c)) != c) {', 333] })
  .fig({
    type: 'table', id: 'ck', title: 'CONFIG_SYS_HEAP_HARDENING_BASIC（本章的設定）',
    cols: ['錯誤', '怎麼發現', '結果'],
    rows: [
      { id: 'ck-d', cells: ['同一塊還兩次', '使用中旗標已經是 0', '<code>k_panic()</code>'] },
      { id: 'ck-o', cells: ['寫超出 chunk 的結尾（借 40 B：第 45 個位元組起）', '歸還時，右鄰的 <code>LEFT_SIZE</code> 對不上', '<code>k_panic()</code>'] },
    ],
    caption: '不是所有錯誤都抓得到，例如寫壞的值剛好沒有改到大小。',
  })
  .aside('如果 B 已經被合併到左邊的 chunk，再歸還一次時，舊表頭的位置仍留著舊資料，旗標是 0 才抓得到；若那段記憶體已經重新借出並覆寫，檢查結果就不可預期。未確認：在 GDB 重複呼叫 <code>sys_heap_free</code> 可以觀察。', { kind: 'deep', title: '進階（可跳過）：重複歸還不保證抓得到' })
  .conclude('歸還時檢查使用中旗標和右鄰的 LEFT_SIZE，分別抓重複歸還和寫超出 chunk 結尾。',
    { proof: '<code>.config</code> 的 <code>CONFIG_SYS_HEAP_HARDENING_LEVEL=1</code>。在 QEMU 實測：借 40 B 後寫 44 B 再歸還，正常；寫 45 B 再歸還，序列埠出現 <code>ZEPHYR FATAL ERROR 4: Kernel panic</code>。', cite: [F.heaph, '#define SYS_HEAP_HARDENING_BASIC'] })

  .verify('<p>合併之後再借 60 B（<code>verify/ch09-frag.gdb</code> step 7）：</p><ol><li><code>[c6 size=8 used=1] [c14 size=10 used=0 left=8]</code>：18 單位切成 8 和 10。</li><li><code>buckets=30,0,0,14,0</code>、<code>avail=0x9</code>。</li><li>回傳的位址在 <code>heap_mem + 52</code>，就是原本 A 的位置。</li></ol>')
  .next('到這裡的 <code>sys_heap</code> 沒有鎖，要不到就只回傳 NULL。下一回看核心的 <code>k_heap</code> 在外面加了什麼。')
  .emit();
