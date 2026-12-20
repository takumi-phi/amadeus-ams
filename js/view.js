// AMS ホームの表示を「AMS日次」DBの行から組み立てる純粋関数。
// ②（架空データ）と③（読み取り専用版）で同じ判定を使う。DOMには触れない。

export const ACTION_KINDS = ['今日やること', '確認すること', '次の作業枠'];
export const CHANGE_KIND = '前回からの変化';
export const RECORD_KIND = '生成記録';
const CLOSED = new Set(['完了', '却下']);
export const TOP_N = 3;

/**
 * @param {{ok:boolean, fetchedAt?:string, error?:string, rows?:object[]}} res 取得結果
 * @param {string} today 対象日 YYYY-MM-DD（JST）
 */
export function buildView(res, today) {
  if (!res || !res.ok) {
    return {
      status: 'failed',
      date: today,
      fetchedAt: res && res.fetchedAt || null,
      banner: { tone: 'error', title: '取得できませんでした', body: '通信に失敗しました。本文は表示していません。「対応なし」ではありません。', retry: true },
      top: [], restCount: 0, changes: [], isZero: false
    };
  }

  const rows = Array.isArray(res.rows) ? res.rows : [];
  const records = rows.filter((r) => r.区分 === RECORD_KIND && r.対象日);
  const todayRecord = records.find((r) => r.対象日 === today);
  const prevDates = records.map((r) => r.対象日).filter((d) => d < today).sort();
  const prevDate = prevDates.length ? prevDates[prevDates.length - 1] : null;

  if (!todayRecord && !prevDate) {
    return {
      status: 'missing', date: today, fetchedAt: res.fetchedAt || null,
      banner: { tone: 'warn', title: '本日分はまだ作られていません', body: '生成記録がありません（予定 7:00）。「対応なし」ではありません。', retry: true },
      top: [], restCount: 0, changes: [], isZero: false
    };
  }

  const date = todayRecord ? today : prevDate;
  const record = todayRecord || records.find((r) => r.対象日 === prevDate);
  const dayRows = rows.filter((r) => r.対象日 === date);

  const candidates = dayRows.filter((r) => ACTION_KINDS.includes(r.区分) && !CLOSED.has(r.状態));
  const noSource = candidates.filter((r) => !r.原典);
  const actions = candidates
    .filter((r) => r.原典)
    .sort((a, b) => rank(a) - rank(b));
  const top = actions.slice(0, TOP_N);
  const rest = actions.slice(TOP_N);
  const changes = dayRows.filter((r) => r.区分 === CHANGE_KIND && r.原典);

  const warnings = [];
  const overdueOutside = rest.filter((r) => r.期限 && r.期限 < today);
  if (overdueOutside.length) {
    warnings.push({ title: `期限切れの案件が上の${TOP_N}件の外に${overdueOutside.length}件あります`, body: overdueOutside.map((r) => r.本文).join('／') });
  }
  if (record.根拠区分 === '未確認') {
    warnings.push({ title: '確認できていない案件があります', body: record.完了の目安 || '読めなかった原典があります。下の一覧に含まれていない案件があります。' });
  }
  if (noSource.length) {
    warnings.push({ title: `原典リンクのない項目を${noSource.length}件表示していません`, body: '原典で確かめられない項目は表示しない決まりです。' });
  }

  let banner = null;
  let status = 'ok';
  if (!todayRecord) {
    status = 'stale';
    banner = { tone: 'info', title: `これは前回分（${jpDate(date)}）です`, body: '本日分の生成記録がまだありません。期限や状態が変わっている可能性があります。', retry: true };
  } else if (record.根拠区分 === '未確認' || noSource.length) {
    // 期限切れの警告は取得の成否ではないので、ここでは扱わない
    status = 'partial';
  }

  return {
    status,
    date,
    fetchedAt: res.fetchedAt || null,
    updatedAt: latest(dayRows.map((r) => r.最終更新)),
    banner,
    warnings,
    top: top.map(decorate(today)),
    restCount: rest.length,
    changes,
    isZero: actions.length === 0 && status !== 'stale'
  };
}

function rank(r) {
  return typeof r.順位 === 'number' ? r.順位 : Number.MAX_SAFE_INTEGER;
}

function decorate(today) {
  return (r) => ({
    ...r,
    dueLabel: !r.期限 ? '' : r.期限 < today ? '期限切れ' : r.期限 === today ? '本日期限' : `期限 ${jpDate(r.期限)}`
  });
}

function latest(list) {
  const xs = list.filter(Boolean).sort();
  return xs.length ? xs[xs.length - 1] : null;
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export function jpDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const w = WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${w}）`;
}

export function jpTime(iso) {
  if (!iso) return '不明';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '不明';
  const jst = new Date(t.getTime() + 9 * 3600 * 1000);
  return `${jst.getUTCMonth() + 1}/${jst.getUTCDate()} ${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2, '0')}`;
}
