// Ch9 共用地圖：左邊 = 呼叫的人和兩個入口；中間 = 管理資料與目前處理的 chunk 表頭；右邊 = heap 陣列。
// alloc 往右錯開、free 往左錯開，讓「還」和「改表頭」兩條線走邊上的通道，不穿過方框。
module.exports = {
  boxes: [
    { id: 'app', kind: 'code', label: '使用者程式', at: [0, 0], span: [3, 1.2], value: true },
    { id: 'alloc', kind: 'code', label: 'sys_heap_alloc', at: [0.4, 1.6], span: [3, 1.4], value: true },
    { id: 'free', kind: 'code', label: 'sys_heap_free', at: [0, 3.2], span: [2.8, 1.6], value: true },

    { id: 'zh', kind: 'struct', label: 'struct z_heap', at: [4.3, 0], span: [3.6, 3.6],
      fields: [['', 'avail_buckets', 'av'], ['', 'buckets[0]', 'b0'], ['', 'buckets[2]', 'b2'], ['', 'buckets[3]', 'b3'], ['', 'buckets[4]', 'b4']] },
    { id: 'hdr', kind: 'struct', label: 'chunk 表頭', at: [4.3, 4], span: [3.6, 2.4],
      fields: [['', '哪個 chunk', 'who'], ['+0', 'LEFT_SIZE', 'left'], ['+2', 'SIZE_AND_USED', 'size'], ['+4', 'FREE_PREV', 'prev'], ['+6', 'FREE_NEXT', 'next']] },

    { id: 'mem', kind: 'mem', label: 'heap_mem（31 單位）', at: [9, 1.2], span: [3, 3.6], value: true },
  ],
  links: [
    { id: 'u-al', from: 'app', to: 'alloc', kind: 'call', label: '借' },
    { id: 'u-fr', from: 'app', to: 'free', kind: 'call', label: '還', off: 0.07 },
    { id: 'a-r', from: 'alloc', to: 'zh', kind: 'mem-r', label: '找' },
    { id: 'a-w', from: 'alloc', to: 'zh', kind: 'mem-w', label: '更新串列' },
    { id: 'a-h', from: 'alloc', to: 'hdr', kind: 'mem-w', label: '改表頭', route: 'vh', off: 0.93, offTo: 0.75 },
    { id: 'f-h', from: 'free', to: 'hdr', kind: 'mem-w', label: '改表頭' },
    { id: 'f-w', from: 'free', to: 'zh', kind: 'mem-w', label: '更新串列' },
  ],
};
