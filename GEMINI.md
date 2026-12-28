---
description: Link×Card（リンクカード）プロジェクトの必須ルール・構成・デザイン方針・制約事項
---

# Link×Card プロジェクトルール

このリポジトリは、スマホ写真・ScanSnap 取り込みと **「記憶にある誰か1人から連想して探せる」人脈マップ＆クラウド共有** に特化した名刺管理 Web アプリ **Link×Card（リンクカード）** のコードベースです。

---

## 1. コミュニケーションと開発スタンス（最優先）

- **トーン**: ユーザーとの会話は**敬語なし・カジュアルでノリよく**話す。
- **既存UIを絶対に削らない・作り直さない**:
  - `public/index.html` には、これまでの全機能（5テーマ、7フォント、ホワイト基調ロゴ＆スプラッシュ、左ハンバーガーメニュー、3階層タグ管理、ScanSnap表裏自動ペアリング、PDF単/両面、CSV/vCard重複スキップ取込、ネイティブカメラ＆Webカメラ、Gemini AI-OCR単体/一括、トリミング・拡大、支店/部署1・2/資格/携帯/郵便番号分離、多層リング人脈マップ、最短ルート、紹介ツリー、無損失マージ統合、マイ名刺QR、バックアップ/スマート復元、任意4桁パスコード）がすべて入っている。
  - 機能追加や修正を行うときは、**必ず現行の `public/index.html` をベースに差分編集する**こと。ゼロから簡易UIに置き換えるのは厳禁。
- **UIに内部技術名を出さない**:
  - 画面文言に `Firebase`、`Firestore`、`Cloud Run` などの技術スタック名は表示しない（例：「クラウド同期」「Googleアカウントでログイン」など自然な日本語を使う）。
- **チェックポイント運用**:
  - 大きな変更やデプロイの節目には GitHub `main` にコミット＆プッシュし、ユーザーがいつでも過去のバージョンに戻せる状態を保つ。

---

## 2. 本番環境・クラウド構成

| 項目 | 値 |
| :--- | :--- |
| **本番URL（カスタム）** | `https://linkcard-net.cloud.run` |
| **Cloud Run デフォルトURL** | `https://linkcard-cloud-649505418674.asia-east1.run.app` |
| **GitHub リポジトリ** | `toyaakino/tsunagaru-meishi`（ブランチ: `main`） |
| **GitHub Pages（旧ローカルβ版）** | `https://toyaakino.github.io/tsunagaru-meishi/` |
| **GCP Project ID** | `micro-rune-ptpdm`（Starter Tier / `toyaakino@gmail.com`） |
| **リージョン** | `asia-east1` |
| **Cloud Run サービス名** | `linkcard-cloud` |
| **Firestore DB名** | `linkcard-db`（Enterprise / `--free-tier-limited`） |
| **認証** | Google Sign-In（承認済みドメイン設定済み） |

---

## 3. 主要ファイルの役割

- `public/index.html`: **クラウド版の本番UI本体**（全機能＋Googleログイン＋5つ目「共有」タブ＋カードごとの3段階共有設定＋`window.LinkCardApp` ブリッジ）
- `public/cloud-sync.js`: Firebase Auth・Firestore リアルタイム同期・3つの共有マップモード（①シルエットマップ＆紹介リクエスト、②オプトイン公開OKマップ、③招待制チーム統合マップ）
- `server.js`: Express API サーバー（Firebase Admin SDK による IDトークン検証、`/api/config`、`/api/connections/connect-by-code`、`/api/friend-map/:targetUid`、`/api/teams/join`、`/api/teams/:teamId/map`）
- `firestore.rules` / `firebase-blueprint.json`: 8コレクション（`users`, `cards`, `relations`, `connections`, `sharedNodes`, `introRequests`, `teams`, `teamCards`）のセキュリティルールと設計書
- `firebase-applet-config.json`: Firebase Web SDK の公開設定
- `index.html`: GitHub Pages 用の単体ローカル版（旧β版。クラウド版の変更対象は `public/index.html`）
- **公式台帳（唯一の正・オンデマンド参照）**：
  - `docs/FEATURES_AND_SPEC.md`: 機能一覧・UI一覧・セキュリティ一覧・開発フェーズの完全仕様台帳
  - `docs/CHANGELOG.md`: 追加（Added）・修正（Fixed）・変更（Changed）・削除（Removed）の全変更履歴ログ
  - `docs/USER_REVIEW_5PANEL.md`: 5人×20件（計100件）ユーザー＆専門家レビューの修正ステータス台帳
  - **必須運用ルール（厳守）**：
    1. **変更前**：サイトに機能・UI・セキュリティの変更（追加・修正・削除）を加える際は、**毎回かならず作業を始める前に `docs/FEATURES_AND_SPEC.md` と `docs/CHANGELOG.md` を読み込んで**、既存の仕様・デザイン方針・直近の変更を把握してから着手すること（雑談・単なる質問時は不要）。
    2. **変更後**：デプロイ＆GitHub保存する際は、**必ず `docs/FEATURES_AND_SPEC.md` と `docs/CHANGELOG.md`（該当があれば `docs/USER_REVIEW_5PANEL.md`）も一緒に更新してコミットすること。**

---

## 4. データ保存・プライバシーの前提

- **クラウド同期対象**: 名刺テキスト、タグ、関係性、共有レベル、接続、紹介リクエスト、チーム情報、および**自動圧縮された名刺写真（表・裏・顔写真）**は Firestore（`linkcard-db`）に保存・同期される（元の端末では高画質版をローカル保持し、別端末ではログインだけで圧縮写真が自動復元される）。
- **バックアップ**: 端末内（IndexedDB）にも保持されており、メニューの JSON バックアップで高画質原本も含めてローカル退避可能。
- **Gemini AI-OCR**: 現在は各ユーザーが自分の Gemini API キーをブラウザに設定する BYOK 方式。将来、運営者の有料 API（Paid Tier）でサーバー代行する場合は、**必ずサーバー側（Secret Manager）にキーを隠し、ブラウザには絶対に露出させない**。

---

## 5. Google Cloud Starter Tier 運用上の制約

- `gcloud services enable` は実行しない（Starter Tier では不要・禁止）。
- `firebase` CLI や `Dockerfile` は使わない（Cloud Run は `--base-image=nodejs22 --no-build --run-upload` でソースから直接デプロイ）。
- プロジェクト対象の `gcloud` コマンドには `--billing-project="micro-rune-ptpdm"` を付ける。
- `public/index.html`、`public/cloud-sync.js`、`server.js`、`firestore.rules` を変更したあとの検証・デプロイ・GitHub 保存手順は、専用スキル **`linkcard-deploy`** に従うこと。
