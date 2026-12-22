// Notion の AMS日次 データソースを読み、view.js が読む行の形にそろえる。
// 書き込みはしない。返す列はここで固定する（DB外・列外の本文は返さない）。

export const NOTION_VERSION = '2025-09-03';
export const PAGE_SIZE = 100;
export const MAX_PAGES = 3; // 直近7日分で300行を超えたら「読み切れず」として返す

export function addDays(ymd, n) {
  const t = new Date(ymd + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function todayJST(now = Date.now()) {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const plain = (arr) => (Array.isArray(arr) ? arr.map((t) => t.plain_text || '').join('') : '');

// プロパティ1つを素の値にする（型ごと）
export function propValue(p) {
  if (!p || typeof p !== 'object') return null;
  switch (p.type) {
    case 'title': return plain(p.title);
    case 'rich_text': return plain(p.rich_text);
    case 'select': return p.select ? p.select.name : null;
    case 'status': return p.status ? p.status.name : null;
    case 'number': return typeof p.number === 'number' ? p.number : null;
    case 'url': return p.url || null;
    case 'date': return p.date ? p.date.start : null;
    case 'last_edited_time': return p.last_edited_time || null;
    case 'created_time': return p.created_time || null;
    default: return null;
  }
}

const https = (v) => (typeof v === 'string' && /^https:\/\//.test(v) ? v : '');
const day = (v) => (typeof v === 'string' ? v.slice(0, 10) : null);

export function mapPage(page) {
  const pr = (page && page.properties) || {};
  const g = (k) => propValue(pr[k]);
  const 順位 = g('順位');
  return {
    本文: g('本文') || '',
    対象日: day(g('対象日')),
    区分: g('区分') || '',
    順位: typeof 順位 === 'number' ? 順位 : undefined,
    原典: https(g('原典')),
    状態: g('状態'),
    根拠区分: g('根拠区分'),
    完了の目安: g('完了の目安') || '',
    期限: day(g('期限')),
    最終更新: g('最終更新') || (page && page.last_edited_time) || null
  };
}

export class NotionError extends Error {
  constructor(status, code) {
    super(`notion ${status} ${code || ''}`.trim());
    this.status = status;
    this.code = code || null;
  }
}

// 直近7日分（対象日 >= 今日-7）を読む。fetchImpl は試験で差し替える。
export async function readDaily({ token, dataSourceId, now = Date.now(), fetchImpl = fetch }) {
  const today = todayJST(now);
  const rows = [];
  let cursor;
  let hasMore = false;
  for (let i = 0; i < MAX_PAGES; i++) {
    const body = {
      filter: { property: '対象日', date: { on_or_after: addDays(today, -7) } },
      page_size: PAGE_SIZE,
      ...(cursor ? { start_cursor: cursor } : {})
    };
    const res = await fetchImpl(`https://api.notion.com/v1/data_sources/${encodeURIComponent(dataSourceId)}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      let code = null;
      try { code = (await res.json()).code || null; } catch {}
      throw new NotionError(res.status, code);
    }
    const json = await res.json();
    for (const page of json.results || []) rows.push(mapPage(page));
    hasMore = !!json.has_more;
    cursor = json.next_cursor;
    if (!hasMore || !cursor) { hasMore = !!(hasMore && cursor); break; }
  }
  return { today, rows, hasMore };
}
