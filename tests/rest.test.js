// 「ほかN件」：4件目以降の全件が、順位順・原典付きで画面に渡ること
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildView, TOP_N } from '../js/view.js';

const today = '2026-12-21';
const item = (n, extra = {}) => ({ 対象日: today, 区分: '確認すること', 順位: n, 本文: `架空の対応${n}`, 原典: `https://example.com/${n}`, 状態: '未対応', ...extra });
const record = (n) => ({ 対象日: today, 区分: '生成記録', 本文: '生成記録', 完了の目安: `本人対応${n}件・変化0件` });
const build = (items, n = items.length) => buildView({ ok: true, rows: [...items, record(n)] }, today);

test('15件なら上段3件と残り12件で、欠けも重複もない', () => {
  const v = build(Array.from({ length: 15 }, (_, i) => item(15 - i)));
  assert.equal(v.status, 'ok');
  assert.equal(v.restCount, 12);
  assert.equal(v.rest.length, v.restCount);
  assert.deepEqual([...v.top, ...v.rest].map((r) => r.順位), Array.from({ length: 15 }, (_, i) => i + 1));
  assert.ok(v.rest.every((r) => r.原典));
});

test('3件以下なら残りは空', () => {
  const v = build([1, 2, 3].map((n) => item(n)));
  assert.equal(TOP_N, 3);
  assert.deepEqual(v.rest, []);
});

test('残りにも期限の表示が付き、完了と別の日の項目は入らない', () => {
  const v = build([1, 2, 3].map((n) => item(n)).concat(item(4, { 期限: '2026-12-20' }), item(5, { 状態: '完了' }), item(6, { 対象日: '2026-12-20' })), 4);
  assert.deepEqual(v.rest.map((r) => [r.順位, r.dueLabel]), [[4, '期限切れ']]);
});

test('取得失敗と生成記録なしでは残りを出さない', () => {
  assert.equal(buildView({ ok: false }, today).restCount, 0);
  assert.equal(buildView({ ok: true, rows: [item(4)] }, today).restCount, 0);
});
