// sw.js の更新処理：同じ配信元（github.io）にある姉妹アプリの写しを消さない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('更新のとき、このアプリの古い写しだけを消す', async () => {
  const src = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const current = src.match(/const CACHE = '([^']+)'/)[1];
  const keys = new Set([current, 'ams-v0.0.1', 'amadeus-lifelog-v5', 'amadeus-pomodoro-v1']);
  const on = {};
  const caches = { keys: async () => [...keys], delete: async (k) => keys.delete(k) };
  const self = { addEventListener: (n, f) => { on[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(src, { self, caches, location: {}, URL });
  let done;
  on.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual([...keys].sort(), ['amadeus-lifelog-v5', 'amadeus-pomodoro-v1', current].sort());
});
