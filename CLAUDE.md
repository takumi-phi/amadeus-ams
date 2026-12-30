# AMS 開発メモ（エージェント向け）

- 要件の正本は Notion「AMS｜Amadeus Management System Webアプリ化企画書」。範囲外の機能を足さない。
- このリポジトリは公開されている。実在の案件名、Notion の実データ、個人情報、認証情報を入れない。試験と見本は架空データだけを使う。
- 表示は読み取り専用。承認・完了などの書き込みを足さない。
- 「取得できない」「確認できていない」を「対応なし」と表示しない。
- ビルドなし・外部ライブラリなし。CSP を緩めない。
- `/api/` の応答を `sw.js` でキャッシュしない。
- ③（Cloudflare Workers）では、Worker が `js/config.js` を差し替えて返す。設定値を足すときは `worker/index.js` もそろえる。
- 配信したくないファイルを足したら `.assetsignore` に書く。JSファイルを足したら `sw.js` の `ASSETS` に足す。
- 版を上げるときは `js/version.js`・`package.json`・`sw.js` の `CACHE`・`CHANGELOG.md` をそろえる。
- 画面の明るさは `js/theme.js`（全アプリで同じファイル）。直すときは全アプリをそろえる。
- 変更したら `npm test` を通す。ボタン44px以上・iPhone幅で横はみ出しなしを保つ。
