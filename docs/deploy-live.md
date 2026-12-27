# ③ 読み取り専用版の本番設定（Cloudflare Workers ＋ Access）

このリポジトリは公開です。**秘密の値・個人の値（トークン、メールアドレス、NotionのID）はここに書かず、Cloudflare の設定画面にだけ入れます。**

## 仕組み

```
iPhone / iPad（Safari・ホーム画面）
   │  本人認証（Cloudflare Access：許可したメールアドレスだけ）
   ▼
Cloudflare Worker（worker/index.js）
   ├─ 画面（このリポジトリの静的ファイル）… GitHub Pages の②と同じ。js/config.js だけ 'live' に差し替え
   └─ /api/today … Notion の AMS日次 データソースを「照会」だけして、固定列で返す（キャッシュさせない）
```

- 鍵は二重にかけます。Access が入口で止めるうえに、Worker も Access の署名（JWT）を自分で検証します。発行元・宛先（AUD）・期限・メールアドレスを確かめ、一つでも合わなければ 403 を返します。
- 設定値が一つでも欠けていれば、何も返さず 503 にします（fail closed）。
- Notion への書き込みはしません。Notion の連携も「内容を読む」権限だけにして、AMS日次 DB にだけ共有します。
- 端末には本文を保存しません。Service Worker は /api/ をキャッシュしません。

## 設定する値（Worker の「変数とシークレット」）

| 名前 | 種類 | 中身 |
| --- | --- | --- |
| `NOTION_TOKEN` | シークレット | Notion の内部連携（読み取りのみ）のトークン |
| `NOTION_DATA_SOURCE_ID` | テキスト | AMS日次 のデータソースID（`collection://` の後ろの部分） |
| `ACCESS_TEAM_DOMAIN` | テキスト | `<チーム名>.cloudflareaccess.com` |
| `ACCESS_AUD` | テキスト | Access アプリケーションの AUD タグ |
| `ALLOWED_EMAIL` | テキスト | 通してよいメールアドレス（1つ） |
| `NOTION_HOME_URL` | テキスト（任意） | 取得失敗時と、「ほか N件」を開いた一番下の入口にする社長室ページのURL（https のみ）。なくても動く |

## 手順

画面の名前は Cloudflare・Notion の更新で変わることがあります。

1. **Notion**：内部連携を新しく作る（例「AMS 読み取り」）。権限は「コンテンツを読み取る」だけにして、挿入・更新・ユーザー情報の権限は付けない。トークンを控える。
2. **Notion**：AMS日次 DB の「接続」に、その連携を追加する。社長室など、ほかのページには追加しない。
3. **Cloudflare**：Workers & Pages で、GitHub のこのリポジトリを取り込んでデプロイする（`wrangler.toml` が使われる）。この時点では設定値がないため、開くと 503 になる。それで正常。
4. **Cloudflare**：Worker の設定で、workers.dev の URL に Cloudflare Access を有効にする。ポリシーは「許可・メールアドレスが本人のものと一致」だけにする。作られた Access アプリケーションの AUD タグと、チームのドメインを控える。
5. **Cloudflare**：Worker の「変数とシークレット」に上の5つを入れて、デプロイし直す。
6. **確認**：
   - iPhone の Safari で workers.dev の URL を開き、メールで届くコードでログインする。今日の対応が Notion の社長室と同じであることを確かめる。
   - プライベートブラウズ（ログインしていない状態）で開き、ログイン画面で止まることを確かめる。
   - 共有メニューの「ホーム画面に追加」で置く。
7. 結果（開けたか・社長室と一致したか・止まったか）を AMS企画書の進捗記録に残す。

## 試験

```
npm test
```

Access の署名・宛先・期限・メールの検証、設定欠けの 503、Notion の応答の変換、ページ送り、エラー時に本文を返さないことを、架空の値で確かめています。
