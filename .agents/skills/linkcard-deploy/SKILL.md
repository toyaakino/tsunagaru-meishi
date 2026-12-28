---
name: linkcard-deploy
description: >-
  Use this skill whenever modifying, validating, deploying, rolling back, or saving
  checkpoints for the Link×Card Cloud app (public/index.html, public/cloud-sync.js,
  server.js, or firestore.rules) on Google Cloud Starter Tier and GitHub.
---

# Link×Card 検証・デプロイ・GitHub保存手順

Link×Card Cloud（`https://linkcard-net.cloud.run`）のコードを変更したあとに、**構文チェック → ID整合性検証 →（必要時）Firestoreルール監査・公開 → Cloud Runデプロイ → GitHub保存**までをミスなく実行するための専用手順書です。

## 1. 変更前の大原則

- **作業開始前に必ず `docs/FEATURES_AND_SPEC.md` と `docs/CHANGELOG.md` を読み込む**（既存の機能・UI・セキュリティ仕様と直近の履歴を漏れなく把握してから編集する）。
- `public/index.html` の既存機能・UIを絶対に削らない。常に現行ファイルへの差分編集で行う。
- Starter Tier 制約：`gcloud services enable`・`firebase` CLI・`Dockerfile` は使用しない。`gcloud` には必ず `--billing-project="micro-rune-ptpdm"` を付ける。

## 2. ローカル検証（デプロイ前に必須）

リポジトリ `/home/antigravity/toyaakino/tsunagaru-meishi` で以下をすべて実行し、エラー 0 件を確認する。

### 2-1. JS 構文チェック
```bash
node --check server.js
node --check public/cloud-sync.js
```

### 2-2. `public/index.html` のインラインJS構文＆DOM ID整合性チェック
```bash
node -e '
const fs = require("fs");
const html = fs.readFileSync("public/index.html", "utf8");
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
scripts.forEach((code, idx) => { new Function(code); console.log(`script[${idx}] syntax OK (${code.length} chars)`); });
const definedIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const jsAll = scripts.join("\n") + "\n" + fs.readFileSync("public/cloud-sync.js", "utf8");
const missing = [...new Set([...jsAll.matchAll(/getElementById\(\x27([^\x27]+)\x27\)|getElementById\("([^"]+)"\)/g)].map(m => m[1] || m[2]))]
  .filter(id => !definedIds.has(id));
console.log("Defined IDs:", definedIds.size, "Missing IDs:", missing);
if (missing.length) process.exit(1);
'
```

## 3. `firestore.rules` を変更した場合のみ

1. Lint 実行:
   ```bash
   npx eslint firestore.rules
   ```
2. 独立した read-only の `research` サブエージェントでセキュリティ監査を実行し、スコア **4/5 以上（推奨 5/5）**・重大な指摘ゼロを確認する。
3. Google Cloud の `firebase_rules_deploy` 手順に従い、`cloud.firestore/linkcard-db` へルールを公開する（`--billing-project="micro-rune-ptpdm"` 指定）。

## 4. Cloud Run へのデプロイ

```bash
gcloud alpha run deploy linkcard-cloud \
  --source . \
  --region asia-east1 \
  --project micro-rune-ptpdm \
  --billing-project micro-rune-ptpdm \
  --base-image nodejs22 \
  --no-build \
  --run-upload \
  --max 1 \
  --no-cpu-boost \
  --allow-unauthenticated \
  --labels managed-by=antigravity \
  --quiet
```

### デプロイ後の疎通確認
```bash
curl -fsS -o /dev/null -w "HOME:%{http_code}\n" https://linkcard-net.cloud.run/
curl -fsS https://linkcard-net.cloud.run/api/config | jq '{projectId, firestoreDatabaseId}'
```
`HOME:200` と `projectId: "micro-rune-ptpdm"`, `firestoreDatabaseId: "linkcard-db"` が返れば成功。

## 5. 仕様台帳＆変更履歴の更新（必須）

機能・UI・セキュリティの追加・修正・削除を行った場合は、GitHub へコミットする前に必ず以下2ファイルを更新する：
- `docs/FEATURES_AND_SPEC.md`: 追加・変更・削除された機能・UI・セキュリティ項目を最新状態に反映
- `docs/CHANGELOG.md`: 先頭に日付・概要・`Added` / `Fixed` / `Changed` / `Removed` を追記

## 6. GitHub へのチェックポイント保存

```bash
git status --short
git add -A
git commit -m "<変更内容がひと目でわかるメッセージ>"
git push origin main
```
※ リモートが先行して push が拒否された場合は `git pull --rebase && git push origin main` を実行する。

## 7. 過去バージョンへのロールバック手順

ユーザーが「前の状態に戻して」と依頼したとき：
1. `git log --oneline -n 15` で候補コミットを一覧表示し、戻したい時点を確認する。
2. 対象コミットのファイル復元（`git revert` または特定コミットからの復元）を行い、**必ずステップ2の検証 → ステップ4のCloud Run再デプロイ → ステップ5のGitHub保存**まで完了させる。
