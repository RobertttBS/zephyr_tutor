// Ch1 共用地圖：左 = 會執行的程式（編譯器、連結器、開機複製、執行緒），右 = 資料所在（.o 區段、flash、RAM）。
module.exports = {
  boxes: [
    { id: 'src', kind: 'code', label: 'main.c：K_SEM_DEFINE', at: [0, 0], span: [3.4, 1.1], value: true },
    { id: 'cc', kind: 'code', label: '編譯器 gcc', at: [0, 1.8], span: [3.4, 1.1], value: true },
    { id: 'ld', kind: 'code', label: '連結器 ld', at: [0, 3.9], span: [3.4, 1.1], value: true },
    { id: 'copy', kind: 'code', label: 'arch_data_copy（開機）', at: [0, 6.0], span: [3.4, 1.1], value: true },
    { id: 'task', kind: 'code', label: 'thread_a：hello_loop', at: [0, 8.1], span: [3.4, 1.1], value: true },

    { id: 'obj', kind: 'mem', label: 'main.c.obj 的區段', at: [4.1, 0], span: [4.7, 2.2],
      fields: [['#18', '._k_sem.static.thread_b_sem_', 'b'], ['#19', '._k_sem.static.thread_a_sem_', 'a']] },
    { id: 'flash', kind: 'mem', label: 'flash（LMA）', at: [4.5, 3.6], span: [3.4, 2.2],
      fields: [['2e44', 'thread_a_sem 初值', 'a'], ['2e54', 'thread_b_sem 初值', 'b']] },
    { id: 'ram', kind: 'mem', label: 'RAM：k_sem_area（VMA）', at: [8.5, 3.6], span: [3.5, 3.0],
      fields: [['20000040', 'thread_a_sem', 'a'], ['20000050', 'thread_b_sem', 'b'], ['20000060', '_k_sem_list_end', 'end']] },
    { id: 'sem', kind: 'struct', label: 'struct k_sem thread_a_sem', at: [8.5, 7.4], span: [3.5, 2.6],
      fields: [['+0', 'wait_q.head', 'head'], ['+4', 'wait_q.tail', 'tail'], ['+8', 'count', 'count'], ['+12', 'limit', 'limit']] },
  ],
  links: [
    { id: 'c-read', from: 'src', to: 'cc', kind: 'signal', label: '展開巨集' },
    { id: 'c-sec', from: 'cc', to: 'obj.a', kind: 'signal', label: 'section(...)' },
    { id: 'l-read', from: 'ld', to: 'obj', kind: 'signal', label: 'SORT_BY_NAME', route: 'hv', off: 0.2, offTo: 0.04 },
    { id: 'l-lma', from: 'ld', to: 'flash', kind: 'signal', label: 'AT > FLASH' },
    { id: 'd-r', from: 'copy', to: 'flash', kind: 'mem-r', kindText: 'CPU 讀 Flash', label: '讀初值', route: 'hv', off: 0.5, offTo: 0.9 },
    { id: 'd-w', from: 'flash', to: 'ram', kind: 'mem-w', label: '複製', off: 0.6, offTo: 0.6 },
    { id: 't-take', from: 'task', to: 'sem.count', kind: 'mem-w', label: 'k_sem_take：count--' },
  ],
};
