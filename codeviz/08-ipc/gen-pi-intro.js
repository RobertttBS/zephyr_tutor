// intro：優先級繼承的角色（概念頁）。
'use strict';
const { trace, stepOf } = require('./project');
const path = require('path');
const { VARIANT } = require('./common');
const T = trace({
  kind: 'intro',
  title: 'Ch8 優先級繼承入門：誰在拿鎖、誰在等',
  gist: '重要的人被拿鎖的人擋住時，讓拿鎖的人暫時一樣重要，不相干的人就插不進來。',
  variant: VARIANT,
  scale: '概念頁：方框上的值只用來說明角色。',
  notes: ['本頁不引用原始碼行；每個角色在總覽頁都有對應的程式行。'],
  up: { href: 'pi-overview.html', label: '去總覽' },
});
T.panel({ id: 'map', type: 'diagram', title: '參與者', layout: require('./layout-pi'), show: ['a', 'low', 'low.prio', 'high', 'mid', 'rq', 'l-a', 'h-a', 'boost', 'give-h'] })
 .panel({ id: 'glo', type: 'kv', title: '名詞表' });
const g = {};
function st(text, o) {
  Object.assign(g, o.add || {});
  T.step(null, text, { exec: 'concept', short: o.short, simple: o.simple, ask: o.ask, answer: o.answer, link: o.link,
    P: { map: { active: o.active || [], focus: o.focus || [], values: o.values || {} }, glo: { ...g } } });
}
st('左上是一把 <b>mutex</b>（互斥鎖）。它記著主人 <code>owner</code>、層數和等它的隊伍。', {
  short: '鎖', simple: '一把鎖記得現在是誰拿著，以及誰在排隊。', focus: ['a'], values: { 'a.own': 'NULL', 'a.wq': '空' }, add: { mutex: '有主人的鎖', owner: '現在拿著鎖的執行緒' } });
st('中間上方是 <b>low</b>，優先級 8。它先拿到鎖。數字越小越重要，所以 8 是三人裡最不重要的。', {
  short: 'low', simple: '最不重要的人先拿到鎖。', focus: ['low'], active: ['l-a'], values: { 'a.own': 'low', 'low.prio': '8' }, add: { '優先級': '數字越小越重要' } });
st('左下是 <b>high</b>（4）。它也要同一把鎖，只能排隊睡覺，什麼時候醒要看 low 什麼時候放鎖。', {
  short: 'high', simple: '最重要的人得等最不重要的人。', focus: ['high'], active: ['h-a'], values: { 'a.wq': 'high', 'high.prio': '4' } });
st('右下是 <b>mid</b>（6），完全不碰鎖，但要算很久。它比 low 重要，所以會搶走 low 的 CPU。這就讓 high 間接被 mid 拖住，叫做<b>優先級反轉</b>。', {
  short: 'mid', simple: '不相干的中間人插隊，讓重要的人一起被拖住。', focus: ['mid'], values: { 'mid.prio': '6', 'rq.cur': 'mid' }, add: { '優先級反轉': '重要的人被較不重要的人間接擋住' } });
st('解法：high 睡下去前，把 low 的優先級<b>暫時</b>提高到 4。low 比 mid 重要，先跑完、放鎖。這叫<b>優先級繼承</b>。', {
  short: '繼承', simple: '讓拿鎖的人暫時借用等他的人的重要程度。', focus: ['low.prio'], active: ['boost'], values: { 'low.prio': '4', 'rq.cur': 'low' }, add: { '優先級繼承': '拿鎖的人暫時變得和最重要的等待者一樣重要' } });
st('low 放鎖時退回 8，鎖直接交給 high。', {
  short: '歸還', simple: '借來的重要程度在放鎖時歸還。', focus: ['low.prio', 'a.own'], active: ['give-h'], values: { 'low.prio': '8', 'a.own': 'high', 'a.wq': '空' } });
st('如果這把鎖換成 semaphore，上面的提高還會發生嗎？', {
  short: '問題一', simple: '想一想：沒有主人的東西能不能幫忙提高？', ask: '用 semaphore 當鎖時，low 的優先級會被提高嗎？', answer: '不會。semaphore 沒有 owner，核心不知道要提高誰。' });
st('如果 mid 的優先級是 3，比 high 還重要呢？', {
  short: '問題二', simple: '想一想：繼承能擋住多重要的人？', ask: 'low 被提高到 4，mid 是 3，low 能擋住 mid 嗎？', answer: '不能。繼承只提高到等待者的值（4），3 仍比 4 重要。', link: { href: stepOf(path.join(__dirname, 'pi-overview.html'), 'low 拿到鎖'), label: '下一頁：總覽' } });
T.emit(__dirname + '/pi-intro.html');
