// AMS ③ 読み取り専用版：Cloudflare Worker。
// 画面（静的ファイル）と /api/today を同じ場所から返し、全体を Cloudflare Access（本人認証）の内側に置く。
// 秘密情報はすべて Cloudflare 側の設定に置く。リポジトリには入れない。
import { verifyAccess } from './access.js';
import { readDaily, NotionError } from './notion.js';

const REQUIRED = ['NOTION_TOKEN', 'NOTION_DATA_SOURCE_ID', 'ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'ALLOWED_EMAIL'];
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function secure(res, { noStore = false } = {}) {
  const h = new Headers(res.headers);
  h.set('Content-Security-Policy', CSP);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  if (noStore) h.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

const jsonRes = (obj, status = 200) => secure(new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }), { noStore: true });
const textRes = (s, status) => secure(new Response(s, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }), { noStore: true });

export async function handle(request, env, deps = {}) {
  // 設定が欠けていたら何も返さない（fail closed）
  if (REQUIRED.some((k) => !env[k])) return textRes('AMS: not configured', 503);

  const who = await verifyAccess(request, env, deps);
  if (!who.ok) return textRes('Forbidden', 403);

  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return textRes('Method Not Allowed', 405);

  if (url.pathname === '/api/today') {
    const fetchedAt = new Date(deps.now || Date.now()).toISOString();
    try {
      const { rows, hasMore } = await readDaily({ token: env.NOTION_TOKEN, dataSourceId: env.NOTION_DATA_SOURCE_ID, now: deps.now, fetchImpl: deps.fetchImpl || fetch });
      return jsonRes({ ok: true, fetchedAt, rows, hasMore });
    } catch (e) {
      const status = e instanceof NotionError ? e.status : 0;
      // 本文や Notion のエラー文は返さない。種類だけ返す
      return jsonRes({ ok: false, fetchedAt, error: status === 401 || status === 403 || status === 404 ? 'notion_access' : 'notion_unavailable' }, 502);
    }
  }
  if (url.pathname.startsWith('/api/')) return textRes('Not Found', 404);

  if (url.pathname === '/js/config.js') {
    const home = /^https:\/\/[^\s"'\\<>]+$/.test(env.NOTION_HOME_URL || '') ? env.NOTION_HOME_URL : '';
    const body = `export const MODE = 'live';\nexport const HOME_URL = ${JSON.stringify(home)};\n`;
    return secure(new Response(body, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }), { noStore: true });
  }

  return secure(await env.ASSETS.fetch(request));
}

export default { fetch: (request, env) => handle(request, env) };
