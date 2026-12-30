// 版の表示・package.json・キャッシュ名・変更履歴がそろっているか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { VERSION } from '../js/version.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('版がそろっている', () => {
  assert.match(VERSION, /^v\d+\.\d+\.\d+$/);
  assert.equal('v' + JSON.parse(read('package.json')).version, VERSION);
  assert.ok(read('sw.js').includes(`'ams-${VERSION}'`));
  assert.equal(read('CHANGELOG.md').match(/^## (v[\d.]+)/m)[1], VERSION);
});

test('js のファイルがすべてオフライン用の一覧にある', () => {
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(read('sw.js').includes(`'js/${f}'`), f);
});
