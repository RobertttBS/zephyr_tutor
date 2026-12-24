'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { REPO, loadPage } = require('../lib/page');
const { listBanks, loadBank, checkBank } = require('../lib/bank');
const { withBank, without, pageState } = require('../inject');

const ID = '05-sched/05-mq-best';
const fresh = () => { const b = structuredClone(loadBank(ID)); return { b, p: loadPage(b.page) }; };

test('每份題庫都通過檢查', () => {
  for (const id of listBanks()) { const b = loadBank(id); assert.deepEqual(checkBank(b, loadPage(b.page)), []); }
});

test('檢查會抓到壞掉的題庫', () => {
  const cases = [
    [b => { b.sections[0].confirm[0].evidence = ['教材沒有這句話']; }, /找不到依據/],
    [b => { b.sections[1].confirm[0].options[0].correct = true; }, /剛好 1 個/],
    [b => { delete b.sections[2].confirm[1].options[0].misconception; }, /缺 misconception/],
    [b => { b.sections[3].title = '改過的標題'; }, /標題對不上/],
    [b => { b.sections[0].confirm.pop(); }, /剛好 2 題/],
    [b => { b.sections[0].probe.options[1].level = 'unsure'; }, /solid/],
  ];
  for (const [mut, re] of cases) { const { b, p } = fresh(); mut(b); assert.match(checkBank(b, p).join('\n'), re); }
});

test('加題庫可以重複執行，也能完全還原', () => {
  const b = loadBank(ID), clean = without(fs.readFileSync(path.join(REPO, b.page), 'utf8'));
  const once = withBank(clean, b);
  assert.equal(withBank(once, b), once);
  assert.equal(without(once), clean);
  assert.equal(once.match(/tutor:begin/g).length, 1);
});

test('頁面裡的題庫是最新的，而且沒有夾帶會提早結束 script 的字', () => {
  assert.equal(pageState(ID), 'current');
  const b = structuredClone(loadBank(ID)); b.sections[0].reteach = '</script><b>x';
  assert.ok(!withBank('<body>\n</body>', b).includes('</script><b>'));
});
