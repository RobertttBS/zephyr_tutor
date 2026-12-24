'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, sectionText, pointTarget } = require('../lib/page');
const { loadBank } = require('../lib/bank');
const { Lesson } = require('../lib/engine');
const { renderNote } = require('../lib/note');
const { buildSetup, TOOLS } = require('../lib/prompt');
const { fieldMask } = require('../lib/gemini');
const { parseEnv } = require('../lib/config');

const bank = loadBank('05-sched/05-mq-best'), page = loadPage(bank.page);
const lesson = start => new Lesson({ id: 'x', bank, start });
const K = 'ABCD';
const right = q => K[q.options.findIndex(o => o.correct)], wrong = q => K[q.options.findIndex(o => !o.correct)];
const probe = l => { const q = l.showQuestion({ kind: 'probe' }); return l.submitAnswer({ question_id: q.question_id, choice: 'A' }); };
const confirm = (l, ok) => { const q = l.showQuestion({ kind: 'confirm' }); const src = l.section.confirm.find(c => c.id === q.question_id); return l.submitAnswer({ question_id: q.question_id, choice: ok ? right(src) : wrong(src) }); };

test('順序：沒探底不能確認，沒確認不能往下', () => {
  const l = lesson();
  assert.throws(() => l.showQuestion({ kind: 'confirm' }), /還沒探底/);
  assert.throws(() => l.nextSection({}), /還沒確認/);
  probe(l);
  assert.throws(() => l.showQuestion({ kind: 'probe' }), /已經探底/);
  assert.equal(confirm(l, true).correct, true);
  assert.equal(l.nextSection({}).section.n, 2);
});

test('還沒講解就不能出確認題', () => {
  const l = lesson(); probe(l);
  assert.throws(() => l.showQuestion({ kind: 'confirm', said: 10 }), /還沒講解/);
  assert.equal(l.showQuestion({ kind: 'confirm', said: 60 }).kind, 'confirm');
});

test('作答之前，給模型的內容不含答案', () => {
  const l = lesson(); probe(l);
  const shown = l.showQuestion({ kind: 'confirm' });
  assert.deepEqual(Object.keys(shown.options[0]), ['key', 'text']);
  const sys = JSON.stringify(buildSetup({ lesson: l, page, cfg: { model: 'm' } }));
  for (const s of bank.sections) for (const q of s.confirm) for (const o of q.options) assert.ok(!sys.includes(JSON.stringify(o.why).slice(1, -1)), o.why);
});

test('第一次答錯換題，第二次答錯標成待複習並給答案', () => {
  const l = lesson(); probe(l);
  const a = confirm(l, false);
  assert.ok(a.misconception && a.why && a.reteach); assert.ok(!a.answer);
  const b = confirm(l, false);
  assert.notEqual(a.question_id, b.question_id);
  assert.ok(b.answer.why); assert.equal(l.record.status, 'review');
  assert.throws(() => l.showQuestion({ kind: 'confirm' }), /已經確認完/);
});

test('第二題答對算通過；說不確定不算答對', () => {
  const l = lesson(); probe(l);
  const q = l.showQuestion({ kind: 'confirm' });
  assert.equal(l.submitAnswer({ question_id: q.question_id, choice: 'unsure' }).correct, false);
  assert.equal(confirm(l, true).correct, true);
  assert.equal(l.record.status, 'passed');
});

test('亂填的選項和重複送出都不會改變紀錄', () => {
  const l = lesson(); const q = l.showQuestion({ kind: 'probe' });
  assert.throws(() => l.submitAnswer({ question_id: q.question_id, choice: 'E' }), /選項字母/);
  assert.throws(() => l.submitAnswer({ question_id: 'other', choice: 'A' }), /目前等待/);
  l.submitAnswer({ question_id: q.question_id, choice: 'B' });
  const again = l.submitAnswer({ question_id: q.question_id, choice: 'C' });
  assert.equal(again.already_answered, true); assert.equal(l.record.probe.choice, 'B');
});

test('全部通過：筆記沒有 wip，也沒有 TODO', () => {
  const l = lesson();
  for (let i = 0; i < 4; i++) { probe(l); confirm(l, true); if (i < 3) l.nextSection({}); }
  assert.equal(l.nextSection({}).finished, true);
  const n = renderNote({ lesson: l, page, summary: '好', now: new Date(2026, 11, 24, 21, 5) });
  assert.ok(l.complete); assert.ok(!/wip|## TODO|\[!warning\]/.test(n));
  assert.match(n, /^---\ntitle: ".*"\ndate: 2026-12-24\n/); assert.match(n, /4 \/ 4 節通過/);
});

test('中途停下：wip、TODO、順序正確', () => {
  const l = lesson(); probe(l); confirm(l, false); confirm(l, false); l.nextSection({}); probe(l);
  l.nextSection({ skip: true });
  l.deferTopic({ topic: 'SMP 怎麼選人', reason: 'SMP 沒有快取格號，做法不同。', source: 'user_deferred' });
  l.deferTopic({ topic: 'SMP 怎麼選人', reason: '重複的' });
  const n = renderNote({ lesson: l, page, summary: '一\n二', takeaways: ['a', ' '] });
  assert.match(n, /  - wip\n/); assert.equal(n.match(/SMP 怎麼選人/g).length, 1);
  const at = ['---', '## TODO', '> [!summary]', '> [!warning]', '## 1. '].map(s => n.indexOf(s));
  assert.ok(at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), String(at));
  assert.match(n, /複習第 1 節/); assert.match(n, /補上第 2 節/);
});

test('從第 3 節開始，只算第 3、4 節', () => {
  const l = lesson(3); probe(l); confirm(l, true); l.nextSection({}); probe(l); confirm(l, true);
  assert.ok(l.complete);
  assert.throws(() => lesson(9), /沒有這一節/);
});

test('連線設定只帶當節教材；欄位鎖定不含續接', () => {
  const l = lesson(); probe(l); confirm(l, true); l.nextSection({});
  const s = buildSetup({ lesson: l, page, cfg: { model: 'gemini-live-1', lang: 'zh-Hant', voice: 'Kore' } });
  const text = s.systemInstruction.parts[0].text;
  assert.ok(text.includes('rbit r3, r3')); assert.ok(!text.includes('B7 的三個 bitmask 值')); assert.match(text, /第 1 節「.*」：通過/);
  const m = fieldMask(s).split(',');
  assert.ok(m.includes('model') && m.includes('tools') && m.includes('systemInstruction.parts') && m.includes('generationConfig.speechConfig'));
  assert.ok(!m.some(x => x.startsWith('sessionResumption')));
  // 會改變進度的工具要等結果；標示和默記不能讓說話停下來
  assert.deepEqual(TOOLS.filter(t => t.behavior !== 'BLOCKING').map(t => t.name).sort(), ['defer_topic', 'point_at']);
  assert.equal(buildSetup({ lesson: l, page, cfg: { model: 'm', lang: 'x' }, plain: true }).generationConfig.speechConfig, undefined);
});

test('.env 解析', () => {
  assert.deepEqual(parseEnv('# c\nGEMINI_API_KEY="ab=c"\nexport TUTOR_PORT=1 # x\nbad line\nTUTOR_VOICE='), { GEMINI_API_KEY: 'ab=c', TUTOR_PORT: '1', TUTOR_VOICE: '' });
});

test('pointTarget：有效、無效編號與行號', () => {
  const s2 = page.sections[1]; // code, p, p, fig, p, fig, aside, conclude
  const codeIdx = s2.blocks.findIndex(b => b.type === 'code');
  const codeNums = s2.blocks[codeIdx].lines.filter(l => !l.gap).map(l => l.n);
  const a = codeNums[0], b = codeNums[1];
  assert.deepEqual(pointTarget(s2, codeIdx + 1, a, b), { type: 'code', nth: 0, text: '', lines: [a, b] });
  assert.deepEqual(pointTarget(s2, codeIdx + 1, b, a), { type: 'code', nth: 0, text: '', lines: [a, b] });
  assert.deepEqual(pointTarget(s2, codeIdx + 1, a), { type: 'code', nth: 0, text: '', lines: [a, a] });
  assert.deepEqual(pointTarget(s2, codeIdx + 1, 999999, 999999), { type: 'code', nth: 0, text: '', lines: null });
  assert.deepEqual(pointTarget(s2, codeIdx + 1, a, 1.5), { type: 'code', nth: 0, text: '', lines: null });
  assert.deepEqual(pointTarget(s2, codeIdx + 1, '1', '2'), { type: 'code', nth: 0, text: '', lines: null });
  const fig2Idx = s2.blocks.map(x => x.type).lastIndexOf('fig');
  assert.deepEqual(pointTarget(s2, fig2Idx + 1), { type: 'fig', nth: 1, text: '', lines: null });
  const pIdx = s2.blocks.findIndex(x => x.type === 'p');
  const pt = pointTarget(s2, pIdx + 1, a, b);
  assert.equal(pt.type, 'p'); assert.equal(pt.nth, 0); assert.equal(pt.lines, null);
  assert.ok(pt.text.length > 0 && pt.text.length <= 40);
  for (const bad of [0, -1, 1.5, NaN, '1', s2.blocks.length + 1]) assert.equal(pointTarget(s2, bad), null);
  assert.equal(pointTarget({ blocks: [{ type: 'other' }] }, 1), null);
});

test('4 節 sectionText 的每個〔k〕都能由 pointTarget 解析', () => {
  assert.equal(page.sections.length, 4);
  for (const s of page.sections) {
    const text = sectionText(s);
    const nums = [...text.matchAll(/^〔(\d+)〕$/gm)].map(m => Number(m[1]));
    assert.ok(nums.length > 0);
    assert.ok(!/^〔\d+〕$/m.test(text.split('\n\n').slice(0, 3).join('\n')));
    for (const k of nums) {
      const t = pointTarget(s, k);
      assert.ok(t, `第 ${s.title} 節的〔${k}〕無法解析`);
      assert.equal(t.type, s.blocks[k - 1].type);
    }
  }
});
