// 紅莉栖班「表示判定の追加検証」（2026-12-20、AMS企画書）の再現例を回帰試験にしたもの。
// 対象日 2026-12-21、全件架空データ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildView, declaredCount } from '../js/view.js';

const TODAY = '2026-12-21';
const T = '2026-12-20T22:03:00.000Z';
const rec = (extra = {}) => ({ 本文: '生成記録', 区分: '生成記録', 対象日: TODAY, 完了の目安: '本人対応0件・変化0件', 根拠区分: '本人報告', 最終更新: T, ...extra });
const act = (n, extra = {}) => ({ 本文: `架空の対応${n}`, 区分: '次の作業枠', 順位: n, 対象日: TODAY, 原典: `https://example.com/fictional/${n}`, 状態: '未対応', 根拠区分: '未確認', 最終更新: T, ...extra });
const view = (rows) => buildView({ ok: true, fetchedAt: T, rows }, TODAY);

test('正常0件：生成記録1件・申告0件・対応行なし → 今日の対応なし', () => {
  const v = view([rec()]);
  assert.equal(v.status, 'ok');
  assert.equal(v.isZero, true);
  assert.equal(v.unconfirmedEmpty, false);
  assert.equal(v.warnings.length, 0);
});

test('紅1：当日の生成記録が2件・対応行なし → 対応なしにせず、重複を警告', () => {
  const v = view([rec(), rec()]);
  assert.equal(v.status, 'partial');
  assert.equal(v.isZero, false);
  assert.equal(v.unconfirmedEmpty, true);
  assert.ok(v.warnings.some((w) => w.title.includes('生成記録が2件')));
});

test('紅2a：生成記録が未確認・対応行なし → partial と isZero を同時に返さない', () => {
  const v = view([rec({ 根拠区分: '未確認', 完了の目安: '本人対応0件・変化0件。架空原典Eを読めず' })]);
  assert.equal(v.status, 'partial');
  assert.equal(v.isZero, false);
  assert.equal(v.unconfirmedEmpty, true);
});

test('紅2b：対応1件の原典が欠けている → partial と isZero を同時に返さない', () => {
  const v = view([rec({ 完了の目安: '本人対応1件・変化0件' }), act(1, { 原典: '' })]);
  assert.equal(v.status, 'partial');
  assert.equal(v.isZero, false);
  assert.equal(v.top.length, 0);
  assert.ok(v.warnings.some((w) => w.title.includes('原典リンクのない')));
});

test('紅3：4件目が本日期限 → 枠外警告を出す（期限切れだけでなく本日期限も）', () => {
  const v = view([rec({ 完了の目安: '本人対応4件・変化0件' }), act(1), act(2), act(3), act(4, { 期限: TODAY })]);
  assert.equal(v.restCount, 1);
  const w = v.warnings.find((x) => x.title.includes('上の3件の外'));
  assert.ok(w, '枠外警告がない');
  assert.ok(w.title.startsWith('本日期限'));
  assert.equal(v.status, 'ok', '期限の警告だけでは取得は成功のまま');
});

test('枠外に期限切れと本日期限が混在 → まとめて警告', () => {
  const v = view([rec({ 完了の目安: '本人対応5件・変化0件' }), act(1), act(2), act(3), act(4, { 期限: TODAY }), act(5, { 期限: '2026-12-20' })]);
  const w = v.warnings.find((x) => x.title.includes('上の3件の外'));
  assert.ok(w.title.startsWith('期限切れ・本日期限'));
  assert.ok(w.title.includes('2件'));
});

test('件数不一致：申告0件なのに対応行1件 → 対応なしにせず警告', () => {
  const v = view([rec({ 完了の目安: '本人対応0件・変化0件' }), act(1)]);
  assert.equal(v.status, 'partial');
  assert.equal(v.isZero, false);
  assert.ok(v.warnings.some((w) => w.title.includes('件数が生成記録と合いません')));
});

test('件数不一致：申告2件なのに対応行0件 → 対応なしにしない', () => {
  const v = view([rec({ 完了の目安: '本人対応2件・変化0件' })]);
  assert.equal(v.isZero, false);
  assert.equal(v.unconfirmedEmpty, true);
});

test('申告が読めない生成記録で対応行0件 → 対応なしと言い切らない', () => {
  const v = view([rec({ 完了の目安: '' })]);
  assert.equal(v.isZero, false);
  assert.equal(v.unconfirmedEmpty, true);
});

test('declaredCount の読み取り', () => {
  assert.equal(declaredCount({ 完了の目安: '本人対応3件・変化2件' }), 3);
  assert.equal(declaredCount({ 完了の目安: '本人対応 0 件' }), 0);
  assert.equal(declaredCount({ 完了の目安: '変化2件' }), null);
  assert.equal(declaredCount(null), null);
});
