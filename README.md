# かわにしらへんのゆるプレーヤーs つながりポータル（試作版）

[noteマガジン](https://note.com/hiroheart/m/m86a3d97d435b)の記事検索と、人・地域・テーマのつながりを表示する静的サイトです。

## 更新

GitHub Actions（`.github/workflows/update.yml`）が6時間ごとに自動で更新します。
定期実行はこのファイルがデフォルトブランチ（`main`）にある場合だけ動きます。
Actions タブの「記事の自動更新」→「Run workflow」で手動実行もできます。
失敗すると GitHub から通知されます。

手元で更新する場合:

```bash
python3 update.py
```

RSS（最新25件）にある新しい記事を `data.js` に追加します。取得済みの記事は残ります。
前回の実行から26件以上投稿されると取りこぼします。
記事本文は保存しません。取得済みの記事のタイトルやタグは再取得せず、削除された記事も自動では消えません。

## 公開（GitHub Pages）

リポジトリの Settings → Pages → Deploy from a branch で、このファイルがあるブランチと `/ (root)` を選びます。
