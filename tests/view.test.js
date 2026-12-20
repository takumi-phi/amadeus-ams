import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildView, jpDate } from '../js/view.js';
import { mockResponse, SCENARIOS, addDays } from '../js/mock.js';

const TODAY = '2026-12-21';
const v = (id) => buildView(mockResponse(id, TODAY), TODAY);

test('通常3件：上段3件、残件0、警告なし', () => {
  const r = v('normal');
  assert.equal(r.status, 'ok');
  assert.equal(r.top.length, 3);
  assert.equal(r.restCount, 0);
  assert.deepEqual(r.top.map((x) => x.順位), [1, 2, 3]);
  assert.equal(r.top[0].dueLabel, '本日期限');
  assert.equal(r.isZero, false);
  assert.equal(r.warnings.length, 0);
});

test('4件以上：上段は3件、残件数を出し、枠外の期限切れを警告', () => {
  const r = v('many');
  assert.equal(r.top.length, 3);
  assert.equal(r.restCount, 4);
  assert.ok(r.warnings.some((w) => w.title.includes('期限切れ')));
  assert.equal(r.status, 'ok', '期限切れの警告だけでは取得は成功のまま');
});

test('0件：生成記録があり対応ゼロなら「対応なし」', () => {
  const r = v('zero');
  assert.equal(r.status, 'ok');
  assert.equal(r.isZero, true);
  assert.equal(r.top.length, 0);
});

test('生成なし：「対応なし」と表示しない', () => {
  const r = v('missing');
  assert.equal(r.status, 'missing');
  assert.equal(r.isZero, false);
});

test('前回分：日付を前日にし、対応なしと誤表示しない', () => {
  const r = v('stale');
  assert.equal(r.status, 'stale');
  assert.equal(r.date, addDays(TODAY, -1));
  assert.equal(r.isZero, false);
  assert.ok(r.banner.title.includes('前回分'));
});

test('未確認あり：生成記録の根拠区分が未確認なら警告', () => {
  const r = v('unconfirmed');
  assert.equal(r.status, 'partial');
  assert.ok(r.warnings.some((w) => w.title.includes('確認できていない')));
});

test('取得失敗：本文を出さず、対応なしにもしない', () => {
  const r = v('failed');
  assert.equal(r.status, 'failed');
  assert.equal(r.top.length, 0);
  assert.equal(r.isZero, false);
});

test('原典のない項目は表示せず、除外を警告する', () => {
  const res = mockResponse('normal', TODAY);
  res.rows[0] = { ...res.rows[0], 原典: '' };
  const r = buildView(res, TODAY);
  assert.equal(r.top.length, 2);
  assert.ok(r.warnings.some((w) => w.title.includes('原典リンクのない')));
});

test('完了・却下は上段に出さない', () => {
  const res = mockResponse('normal', TODAY);
  res.rows[1] = { ...res.rows[1], 状態: '完了' };
  res.rows[2] = { ...res.rows[2], 状態: '却下' };
  const r = buildView(res, TODAY);
  assert.equal(r.top.length, 1);
});

test('順位のない項目は順位つきの後ろに並ぶ', () => {
  const res = mockResponse('normal', TODAY);
  delete res.rows[0].順位;
  const r = buildView(res, TODAY);
  assert.notEqual(r.top[0].本文, res.rows[0].本文);
});

test('全シナリオで例外にならない', () => {
  for (const s of SCENARIOS) assert.doesNotThrow(() => v(s.id));
});

test('日付表記', () => {
  assert.equal(jpDate('2026-12-21'), '12月21日（月）');
});
