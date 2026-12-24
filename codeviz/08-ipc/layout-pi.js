// 上排 = 兩把鎖和拿鎖的 low；下排 = 等鎖的 high、mid 和 ready queue。
// ready queue 放得比 high、mid 低：「改優先級」的橫線從它上方通過，不壓到文字。
module.exports = {
  boxes: [
    { id: 'a', kind: 'struct', label: '鎖 A', at: [0, 0], span: [3.4, 2.4], fields: [['', 'owner', 'own'], ['', 'lock_count', 'cnt'], ['', 'wait_q', 'wq']] },
    { id: 'low', kind: 'struct', label: 'low 的 k_thread', at: [4.3, 0], span: [3.4, 2.8], fields: [['', 'prio', 'prio'], ['', 'orig_prio', 'orig'], ['', 'held_mutexes', 'held']] },
    { id: 'b', kind: 'struct', label: '鎖 B', at: [8.6, 0], span: [3.4, 2.4], fields: [['', 'owner', 'own'], ['', 'lock_count', 'cnt'], ['', 'wait_q', 'wq']] },
    { id: 'high', kind: 'struct', label: 'high 的 k_thread', at: [0, 3.5], span: [3.4, 2.2], fields: [['', 'prio', 'prio'], ['', 'mutex_pended_on', 'on']] },
    { id: 'rq', kind: 'struct', label: 'CPU 與 ready queue', at: [4.3, 5.3], span: [3.4, 2.2], fields: [['', 'current', 'cur'], ['', 'ready', 'rdy']] },
    { id: 'mid', kind: 'struct', label: 'mid 的 k_thread', at: [8.6, 3.5], span: [3.4, 2.2], fields: [['', 'prio', 'prio'], ['', 'mutex_pended_on', 'on']] },
  ],
  links: [
    { id: 'l-a', from: 'low', to: 'a', kind: 'call' },
    { id: 'l-b', from: 'low', to: 'b', kind: 'call' },
    { id: 'h-a', from: 'high', to: 'a', kind: 'mem-w', label: '排隊' },
    { id: 'm-b', from: 'mid', to: 'b', kind: 'mem-w', label: '排隊' },
    { id: 'boost', from: 'high', to: 'low', kind: 'mem-w', label: '改優先級' },
    { id: 'boostm', from: 'mid', to: 'low', kind: 'mem-w', label: '改優先級' },
    { id: 'give-h', from: 'a', to: 'high', kind: 'signal', label: '交棒' },
    { id: 'give-m', from: 'b', to: 'mid', kind: 'signal', label: '交棒' },
  ],
};
