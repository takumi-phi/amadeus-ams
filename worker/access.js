// Cloudflare Access が付ける JWT（Cf-Access-Jwt-Assertion）を Worker 側でも検証する。
// Access の手前設定を誤っても、本人以外に本文を返さないための二重の鍵。

const enc = new TextEncoder();
let certCache = { url: null, at: 0, keys: [] };
const CERT_TTL = 60 * 60 * 1000;

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const json = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function certs(teamDomain, fetchImpl, now) {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (certCache.url === url && now - certCache.at < CERT_TTL && certCache.keys.length) return certCache.keys;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('certs ' + res.status);
  const body = await res.json();
  certCache = { url, at: now, keys: Array.isArray(body.keys) ? body.keys : [] };
  return certCache.keys;
}

export function resetCertCache() { certCache = { url: null, at: 0, keys: [] }; }

/**
 * @returns {Promise<{ok:true,email:string}|{ok:false,reason:string}>}
 */
export async function verifyAccess(request, env, { fetchImpl = fetch, now = Date.now() } = {}) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return { ok: false, reason: 'no_token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed' };
  let header, payload;
  try { header = json(parts[0]); payload = json(parts[1]); } catch { return { ok: false, reason: 'malformed' }; }
  if (header.alg !== 'RS256') return { ok: false, reason: 'alg' };

  let keys;
  try { keys = await certs(env.ACCESS_TEAM_DOMAIN, fetchImpl, now); } catch { return { ok: false, reason: 'certs' }; }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: 'kid' };

  let valid = false;
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  } catch { valid = false; }
  if (!valid) return { ok: false, reason: 'signature' };

  const sec = Math.floor(now / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return { ok: false, reason: 'aud' };
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return { ok: false, reason: 'iss' };
  if (typeof payload.exp !== 'number' || payload.exp <= sec) return { ok: false, reason: 'exp' };
  if (typeof payload.nbf === 'number' && payload.nbf > sec + 60) return { ok: false, reason: 'nbf' };
  const email = String(payload.email || '').toLowerCase();
  if (!email || email !== String(env.ALLOWED_EMAIL || '').toLowerCase()) return { ok: false, reason: 'email' };
  return { ok: true, email };
}
