// ③ Worker の試験。Notion と Access の証明書はすべて架空の応答で差し替える（実データ・実鍵は使わない）。
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/index.js';
import { resetCertCache } from '../worker/access.js';
import { mapPage, readDaily, todayJST } from '../worker/notion.js';
import { buildView } from '../js/view.js';

const TEAM = 'example-team.cloudflareaccess.com';
const AUD = 'aud-fictional-123';
const EMAIL = 'owner@example.com';
const NOW = Date.parse('2026-12-21T00:30:00Z'); // JST 09:30

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const other = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);

const b64u = (buf) => Buffer.from(buf).toString('base64url');
async function jwt(claims = {}, { key = privateKey, kid = 'k1' } = {}) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const p = b64u(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: EMAIL, exp: NOW / 1000 + 600, iat: NOW / 1000, ...claims }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p));
  return `${h}.${p}.${b64u(sig)}`;
}

const env = (over = {}) => ({
  NOTION_TOKEN: 'secret-fictional', NOTION_DATA_SOURCE_ID: 'ds-fictional', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ALLOWED_EMAIL: EMAIL,
  ASSETS: { fetch: async (req) => new Response('<!doctype html>asset:' + new URL(req.url).pathname, { headers: { 'Content-Type': 'text/html' } }) },
  ...over
});

// 架空の Notion ページ（APIの形）
const page = (props) => ({ object: 'page', last_edited_time: '2026-12-20T21:55:00.000Z', properties: props });
const title = (s) => ({ type: 'title', title: [{ plain_text: s }] });
const sel = (s) => ({ type: 'select', select: s ? { name: s } : null });
const date = (s) => ({ type: 'date', date: s ? { start: s } : null });
const fictionalPages = [
  page({ 本文: title('架空の対応A'), 対象日: date('2026-12-21'), 区分: sel('今日やること'), 順位: { type: 'number', number: 1 }, 原典: { type: 'url', url: 'https://example.com/a' }, 状態: sel('未対応'), 根拠区分: sel('決裁'), 完了の目安: { type: 'rich_text', rich_text: [{ plain_text: '架空' }] }, 期限: date(null), 最終更新: { type: 'last_edited_time', last_edited_time: '2026-12-20T21:55:00.000Z' } }),
  page({ 本文: title('生成記録｜12月21日分'), 対象日: date('2026-12-21'), 区分: sel('生成記録'), 順位: { type: 'number', number: null }, 原典: { type: 'url', url: null }, 状態: sel(null), 根拠区分: sel('決裁'), 完了の目安: { type: 'rich_text', rich_text: [{ plain_text: '本人対応1件・変化0件' }] } })
];

function fakeFetch({ notion = () => ({ status: 200, body: { results: fictionalPages, has_more: false, next_cursor: null } }), calls = [] } = {}) {
  return async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url) === `https://${TEAM}/cdn-cgi/access/certs`) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    if (String(url).startsWith('https://api.notion.com/')) {
      const r = notion(calls.filter((c) => c.url.startsWith('https://api.notion.com/')).length, init);
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    return new Response('no', { status: 404 });
  };
}

const req = (path, token) => new Request('https://ams.example.workers.dev' + path, { headers: token ? { 'Cf-Access-Jwt-Assertion': token } : {} });

beforeEach(() => resetCertCache());

test('設定が1つでも欠けていれば 503（何も返さない）', async () => {
  const r = await handle(req('/api/today', await jwt()), env({ NOTION_TOKEN: '' }), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(r.status, 503);
});

test('Access のJWTがなければ 403。静的ファイルも返さない', async () => {
  for (const p of ['/', '/api/today', '/js/app.js']) {
    const r = await handle(req(p), env(), { fetchImpl: fakeFetch(), now: NOW });
    assert.equal(r.status, 403, p);
  }
});

test('別の鍵の署名・別のAUD・別のメール・期限切れ・別の発行元はすべて 403', async () => {
  const cases = [
    await jwt({}, { key: other.privateKey }),
    await jwt({ aud: ['other-aud'] }),
    await jwt({ email: 'someone@example.com' }),
    await jwt({ exp: NOW / 1000 - 1 }),
    await jwt({ iss: 'https://evil.example.com' }),
    await jwt({}, { kid: 'unknown' }),
    'a.b.c'
  ];
  for (const t of cases) {
    const r = await handle(req('/api/today', t), env(), { fetchImpl: fakeFetch(), now: NOW });
    assert.equal(r.status, 403);
  }
});

test('本人なら /api/today は固定列の行を返し、キャッシュさせない', async () => {
  const calls = [];
  const r = await handle(req('/api/today', await jwt()), env(), { fetchImpl: fakeFetch({ calls }), now: NOW });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.equal(body.hasMore, false);
  assert.deepEqual(Object.keys(body.rows[0]).sort(), ['原典', '区分', '完了の目安', '対象日', '最終更新', '期限', '本文', '根拠区分', '状態', '順位'].sort());
  const q = calls.find((c) => c.url.startsWith('https://api.notion.com/'));
  assert.equal(q.url, 'https://api.notion.com/v1/data_sources/ds-fictional/query');
  assert.equal(q.init.method, 'POST', 'Notionへは照会（POST /query）だけ');
  assert.equal(JSON.parse(q.init.body).filter.date.on_or_after, '2026-12-14', '直近7日分だけ');
  assert.equal(q.init.headers.Authorization, 'Bearer secret-fictional');
});

test('Notionの行は view.js でそのまま判定できる', async () => {
  const r = await handle(req('/api/today', await jwt()), env(), { fetchImpl: fakeFetch(), now: NOW });
  const v = buildView(await r.json(), todayJST(NOW));
  assert.equal(v.status, 'ok');
  assert.equal(v.top.length, 1);
  assert.equal(v.top[0].本文, '架空の対応A');
});

test('Notionが401/404なら 502・種類だけ返し、本文もエラー文も返さない', async () => {
  for (const status of [401, 404, 500]) {
    const r = await handle(req('/api/today', await jwt()), env(), { fetchImpl: fakeFetch({ notion: () => ({ status, body: { code: 'x', message: '秘密の文言' } }) }), now: NOW });
    assert.equal(r.status, 502);
    const text = await r.text();
    assert.ok(!text.includes('秘密の文言'));
    assert.equal(JSON.parse(text).error, status === 500 ? 'notion_unavailable' : 'notion_access');
  }
});

test('ページ送り：続きを読み、上限を超えたら hasMore=true（画面は「読み切れず」）', async () => {
  const many = (n) => ({ status: 200, body: { results: fictionalPages, has_more: true, next_cursor: 'c' + n } });
  const r = await handle(req('/api/today', await jwt()), env(), { fetchImpl: fakeFetch({ notion: many }), now: NOW });
  const body = await r.json();
  assert.equal(body.hasMore, true);
  assert.equal(body.rows.length, 6, '3ページで打ち切り');
  const v = buildView(body, todayJST(NOW));
  assert.equal(v.status, 'partial');
  assert.ok(v.warnings.some((w) => w.title === '一度に読み切れませんでした'));
  assert.equal(v.isZero, false);
});

test('2ページ目で終われば hasMore=false', async () => {
  const two = (n) => ({ status: 200, body: { results: [fictionalPages[0]], has_more: n < 2, next_cursor: n < 2 ? 'c' : null } });
  const out = await readDaily({ token: 't', dataSourceId: 'd', now: NOW, fetchImpl: fakeFetch({ notion: two }) });
  assert.equal(out.rows.length, 2);
  assert.equal(out.hasMore, false);
});

test('config.js は live に差し替える。静的ファイルにはCSPなどの守りを付ける', async () => {
  const t = await jwt();
  const c = await handle(req('/js/config.js', t), env(), { fetchImpl: fakeFetch(), now: NOW });
  const ct = await c.text();
  assert.match(ct, /MODE = 'live'/);
  assert.match(ct, /HOME_URL = ""/, '入口が未設定なら空');
  const c2 = await handle(req('/js/config.js', t), env({ NOTION_HOME_URL: 'https://example.com/home' }), { fetchImpl: fakeFetch(), now: NOW });
  assert.match(await c2.text(), /HOME_URL = "https:\/\/example.com\/home"/);
  for (const bad of ['javascript:alert(1)', 'https://x.example/"+alert(1)+"', 'http://example.com']) {
    const c3 = await handle(req('/js/config.js', t), env({ NOTION_HOME_URL: bad }), { fetchImpl: fakeFetch(), now: NOW });
    assert.match(await c3.text(), /HOME_URL = ""/, bad);
  }
  const a = await handle(req('/', t), env(), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(a.status, 200);
  assert.match(a.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(a.headers.get('X-Robots-Tag'), 'noindex, nofollow');
});

test('POSTなどの書き込みは受け付けない', async () => {
  const r = await handle(new Request('https://ams.example.workers.dev/api/today', { method: 'POST', headers: { 'Cf-Access-Jwt-Assertion': await jwt() } }), env(), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(r.status, 405);
});

test('mapPage：https以外の原典は捨て、日時は日付に丸める', () => {
  const m = mapPage(page({ 本文: title('x'), 原典: { type: 'url', url: 'javascript:alert(1)' }, 対象日: date('2026-12-21T07:00:00+09:00') }));
  assert.equal(m.原典, '');
  assert.equal(m.対象日, '2026-12-21');
  assert.equal(m.順位, undefined);
});

test('403 は見直す設定の名前だけを出し、値は出さない', async () => {
  const cases = [
    [null, {}, 'Access (no_token)'],
    [await jwt({ email: 'someone@example.com' }), {}, 'ALLOWED_EMAIL (email)'],
    [await jwt(), { ACCESS_AUD: 'other' }, 'ACCESS_AUD (aud)'],
    [await jwt(), { ACCESS_TEAM_DOMAIN: 'wrong.cloudflareaccess.com' }, 'ACCESS_TEAM_DOMAIN (certs)'],
    [await jwt({ iss: 'https://old.cloudflareaccess.com' }), {}, 'ACCESS_TEAM_DOMAIN (iss)']
  ];
  for (const [t, over, want] of cases) {
    resetCertCache();
    const r = await handle(req('/', t), env(over), { fetchImpl: fakeFetch(), now: NOW });
    assert.equal(r.status, 403);
    const body = await r.text();
    assert.equal(body, 'Forbidden\ncheck: ' + want);
    for (const secret of ['someone@', EMAIL, AUD, 'secret-fictional']) assert.ok(!body.includes(secret));
  }
});

test('設定値の前後の空白・https://・末尾の / は無視する。別人は通さない', async () => {
  const over = { ALLOWED_EMAIL: ` ${EMAIL.toUpperCase()}\n`, ACCESS_AUD: ` ${AUD} `, ACCESS_TEAM_DOMAIN: ` https://${TEAM}/ ` };
  const ok = await handle(req('/api/today', await jwt()), env(over), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(ok.status, 200);
  const ng = await handle(req('/api/today', await jwt({ email: 'someone@example.com' })), env(over), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(ng.status, 403);
  const blank = await handle(req('/', await jwt()), env({ ALLOWED_EMAIL: '  ' }), { fetchImpl: fakeFetch(), now: NOW });
  assert.equal(blank.status, 503, '空白だけの設定は未設定として扱う');
});
