// 動作モード。GitHub Pages（②）では架空データ 'mock'。
// ③（Cloudflare Workers・本人認証の内側）では、Worker がこのファイルを 'live' に差し替えて返す。
export const MODE = 'mock';
// VERSION は js/version.js に置く（③では Worker がこのファイルを差し替えるため）。
// 社長室（Notion）への入口。②では空。③では Worker が設定値 NOTION_HOME_URL を入れて返す。
export const HOME_URL = '';
