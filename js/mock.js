// 架空データのみ。実在の案件・個人情報・Notionの実データは入れないこと。
// 形は Notion「AMS日次」DB の列に合わせている。

const SRC = 'https://example.com/fictional/';

export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function at(ymd, hhmm) {
  // JST の時刻を ISO（UTC）で返す
  const [h, mi] = hhmm.split(':').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h - 9, mi)).toISOString();
}

function base(day, opts = {}) {
  const t = at(day, '07:03');
  const rows = [
    { 本文: '架空案件A（記録アプリ）の予定入力先を1つ選ぶ', 区分: '今日やること', 順位: 1, 対象日: day, 完了の目安: '週次会議で採否または保留を原典に記録', 原典: SRC + 'a', 期限: day, 状態: '未対応', 根拠区分: '未確認', 最終更新: t },
    { 本文: '架空案件Bの工程カードを、iPadで指で別工程へ移せるか試す', 区分: '確認すること', 順位: 2, 対象日: day, 完了の目安: '成功か、止まった操作を記録', 原典: SRC + 'b', 状態: '未対応', 根拠区分: '試験成功', 最終更新: t },
    { 本文: '架空案件Cの本人設定に必要な項目を確認する', 区分: '次の作業枠', 順位: 3, 対象日: day, 完了の目安: '設定できる項目と未準備の項目が分かる', 原典: SRC + 'c', 状態: '未対応', 根拠区分: '未確認', 最終更新: t },
    { 本文: '架空案件Aが記録画面から起動するようになった', 区分: '前回からの変化', 対象日: day, 原典: SRC + 'a2', 根拠区分: '試験成功', 最終更新: t },
    { 本文: '架空案件Dの自動試験が合格（実機確認は未実施）', 区分: '前回からの変化', 対象日: day, 原典: SRC + 'd', 根拠区分: '試験成功', 最終更新: t }
  ];
  if (!opts.noRecord) {
    rows.push({ 本文: '生成記録', 区分: '生成記録', 対象日: day, 完了の目安: opts.recordNote || '本人対応3件・変化2件', 根拠区分: opts.recordEvidence || '本人報告', 最終更新: t });
  }
  return rows;
}

export const SCENARIOS = [
  { id: 'normal', label: '通常3件' },
  { id: 'many', label: '4件以上' },
  { id: 'zero', label: '0件' },
  { id: 'missing', label: '生成なし' },
  { id: 'stale', label: '前回分' },
  { id: 'unconfirmed', label: '未確認あり' },
  { id: 'failed', label: '取得失敗' }
];

export function mockResponse(id, today) {
  const fetchedAt = at(today, '07:12');
  switch (id) {
    case 'normal':
      return { ok: true, fetchedAt, rows: base(today) };
    case 'many': {
      const rows = base(today, { recordNote: '本人対応7件・変化2件' });
      const extra = [
        ['架空案件Fの見積もり回答を確認する', addDays(today, -1)],
        ['架空案件Gの名称案を2つに絞る', null],
        ['架空案件Hの試験ログに目を通す', null],
        ['架空案件Iの再確認日を決める', null]
      ];
      extra.forEach(([text, due], i) => rows.push({ 本文: text, 区分: '次の作業枠', 順位: 4 + i, 対象日: today, 完了の目安: '原典に結果を記録', 原典: SRC + 'x' + i, 期限: due || undefined, 状態: '未対応', 根拠区分: '未確認', 最終更新: fetchedAt }));
      return { ok: true, fetchedAt, rows };
    }
    case 'zero':
      return { ok: true, fetchedAt, rows: base(today).filter((r) => r.区分 !== '今日やること' && r.区分 !== '確認すること' && r.区分 !== '次の作業枠').map((r) => r.区分 === '生成記録' ? { ...r, 完了の目安: '本人対応0件・変化2件' } : r) };
    case 'missing':
      return { ok: true, fetchedAt, rows: [] };
    case 'stale':
      return { ok: true, fetchedAt, rows: base(addDays(today, -1)) };
    case 'unconfirmed':
      return { ok: true, fetchedAt, rows: base(today, { recordEvidence: '未確認', recordNote: '架空案件Eの原典を読めませんでした（取得失敗）。この案件は一覧に含まれていません。' }) };
    case 'failed':
    default:
      return { ok: false, fetchedAt, error: 'network' };
  }
}
