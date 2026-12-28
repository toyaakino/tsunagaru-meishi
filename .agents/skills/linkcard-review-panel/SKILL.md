---
name: linkcard-review-panel
description: >-
  Use this skill whenever the user asks to run the 5-persona user & expert review
  report (初心者・Eight乗り換え組・経営者・世界的UI/構成エンジニア・セキュリティエンジニア,
  20 items each = 100 items) on the latest Link×Card Cloud codebase.
---

# Link×Card 5人ユーザー＆専門家レビューパネル手順

Link×Card Cloud の最新コードに対して、5人の固定ペルソナによる **各20件・合計100件の多角レビュー** を並列実行し、優先度別の簡潔なユーザーレポートを生成するためのスキルです。

## 対象ファイル

以下の最新ファイルをレビュー対象とします（リポジトリ: `/home/antigravity/toyaakino/tsunagaru-meishi`）：
- `public/index.html`
- `public/cloud-sync.js`
- `server.js`
- `firestore.rules`
- `firebase-blueprint.json`

## 実行手順

### 1. 5人の `research` サブエージェントを並列起動する

`invoke_subagent`（`TypeName: "research"`, `Model: "inherit"`）で、以下の5人を**1回のツール呼び出しで並列起動**します。各自に最新コードを読ませ、**ちょうど20件**（良い点2〜3件＋改善点・バグ・リスク指摘17〜18件、1項目1〜2行の簡潔フォーマット `[重要度: 高/中/低/良] **短い見出し**: 具体的な指摘と改善案`）を出力させます。

1. **🔰 初めて名刺管理アプリを使う人（`[初心者]`）**
   - 紙の名刺ファイルで管理してきた中小企業の営業担当。IT用語が苦手でスマホメイン。
   - 対象: `public/index.html`, `public/cloud-sync.js`
2. **🔄 Eight（エイト）乗り換え検討組（`[Eight]`）**
   - Eightに500枚以上の名刺を登録済み。データ移行（CSV/vCard）・撮影スピード・OCR精度・重複統合・複数端末同期・検索速度をシビアに比較する中堅ビジネスマン。
   - 対象: `public/index.html`, `public/cloud-sync.js`
3. **🤝 人脈を武器にする経営者・交流会ヘビーユーザー（`[経営者]`）**
   - 週に何度も交流会や紹介案件で名刺交換し、ScanSnapも愛用。紹介マップ・記憶のヒント・ご無沙汰フォロー・公開OKマップ・チーム合体マップを使い倒したいパワーユーザー。
   - 対象: `public/index.html`, `public/cloud-sync.js`
4. **🎨 世界的な企業のUI・ネット構成を開発してきた凄腕エンジニア（`[UI/構成]`）**
   - Apple/Google/Stripe級のフロントエンド設計・モバイルUI/UX・アクセシビリティ・描画パフォーマンス（500〜2000枚規模）・状態管理・Firestore/Cloud Runのネットワーク＆データ設計・保守性を厳しく評価。
   - 対象: `public/index.html`, `public/cloud-sync.js`, `server.js`, `firebase-blueprint.json`
5. **🛡️ セキュリティに特化したITエンジニア（`[セキュリティ]`）**
   - 第三者個人情報（名刺PII）を扱うクラウドアプリとして、XSS/CSRF/インジェクション・認証＆認可・Firestore Security Rules・Express API（レート制限・列挙攻撃・ヘッダ・CORS）・データ暗号化＆プライバシーを徹底監査。
   - 対象: `firestore.rules`, `server.js`, `public/cloud-sync.js`, `public/index.html`

### 2. レポートを簡潔に集約して保存する

5人全員の報告（計100件）が揃ったら、以下の構成で簡潔にまとめます：
1. **エグゼクティブサマリー（5人横断・優先度別TOP課題）**
   - `P0`：複数人が一致指摘したバグ＆重大セキュリティ
   - `P1`：体験を大きく伸ばすUX＆運用改善
   - `P2`：500〜2000枚スケール時のアーキテクチャ改善
2. **5人それぞれの20件リスト（全100件を漏れなく簡潔に掲載）**

保存先：
- ユーザー向けアーティファクト: `<Artifact Directory>/linkcard_5person_review_report.md`（`UserFacing: true`）
- リポジトリ履歴用: `/home/antigravity/toyaakino/tsunagaru-meishi/docs/USER_REVIEW_5PANEL.md`

### 3. 完了報告

アーティファクトへのリンクと、特に優先度が高い `P0` の3〜5項目を簡潔に伝え、次に取り掛かる項目をユーザーに確認します。
