# SEO / RSS 実装記録（GA146 WEB-2）

検索流入がほぼ無く、OGP・title・description の整備と再訪導線（RSS・フォロー）が
課題だったことへの対応。アクセス数の生数値はこの文書にも書かない。

## 実装内容

### 1. siteUrl の一元化（`lib/site-url.ts`）

- 従来は `NEXT_PUBLIC_SITE_URL ?? "https://norinori1.vercel.app"` が複数ファイルに
  重複し、既定値が実ドメイン `https://norinori1-web-site.vercel.app` と
  一致していなかった（本番は環境変数で実ドメインになっている模様）。
- `lib/site-url.ts` に一元化した。`NEXT_PUBLIC_SITE_URL` 優先、既定値は実ドメイン。
  環境変数の前後空白・末尾スラッシュを正規化し、不正な値（URLとして解釈できない、
  http/https 以外）は既定値へ倒す。
- `absoluteUrl(path)` / `detailUrl(section, slug)` /
  `encodeSlugSegment(slug)` を提供する。slug は trim してから
  `encodeURIComponent` する（Notion側slugに空白が混ざる実例への対処。
  エンコード済みの値が渡されても二重エンコードしない）。
- 置換済み: `app/sitemap.ts`、`app/robots.ts`、`app/news/[slug]/page.tsx`
  （metadata・構造化データ・共有URL）。
- **統合時に親が行うこと（競合回避のため本workerでは触っていない）**:
  - `app/layout.tsx` の `siteUrl` 定義を `import { siteUrl } from "@/lib/site-url"`
    に置換する（`metadataBase`・OGP・構造化データが対象）。あわせて
    layout の metadata にも RSS 自動検出
    （`alternates.types["application/rss+xml"]`）を足すとホームでも検出できる。
  - `app/works/[slug]/page.tsx` の `siteUrl` 定義を同様に置換し、
    canonical・構造化データ・共有URLを `detailUrl("works", slug)` にする。
    あわせて、slugに空白が混ざる作品でも sitemap の trim 済みURLから
    解決できるよう、news詳細と同様の trim 一致フォールバックを入れるか、
    Notion側のslug自体を修正すること（現状のままだと、空白入りslugの作品は
    sitemap URLから404になる可能性がある）。

### 2. metadata の一貫化

- `buildPageMetadata()`（`lib/site-url.ts`）で canonical（絶対URL）・OGP
  （title / description / url / siteName / locale `ja_JP` / type）・
  Twitterカード（creator `@norinori1_`、画像ありは `summary_large_image`、
  無しは `summary`）・RSS自動検出リンクを全ページ共通で出す。
  canonical は絶対URLなので、layout の `metadataBase` が古いドメインでも
  正しいURLになる。
- 対象: `app/about/page.tsx`、`app/works/page.tsx`、`app/news/page.tsx`、
  `app/news/[slug]/page.tsx`（article、publishedTime・tags・keywords付き）。
- title / description は作品ジャンル・プラットフォーム名で検索される形にした
  （例: Works は「ゲーム・VRChat・開発ツール」、About は
  Unity・Roblox・Scratch と戦略・パズル・ローグライク）。
  捏造した実績・数値は書いていない。news詳細で excerpt が空の場合は
  記事タイトルから説明文を組み立てる。

### 3. sitemap / robots

- どちらも `lib/site-url.ts` 経由で絶対URLを出す。robots には `host` も追加。
- sitemap の動的エントリは slug を trim＋エンコードし、空slug・重複URLを落とす。
  Notion取得失敗時は静的ページのみで返す（従来通り）。

### 4. RSS（`app/feed.xml/route.ts`）

- `/feed.xml` で News（Published、新しい順）を RSS 2.0 配信する。
  channel に `atom:link rel="self"`、item に title / link / guid /
  description / pubDate（有効な日付のみ）/ category（tags）。
- XMLエスケープ＋XML 1.0で使えない制御文字の除去を行う。
  slug は trim＋エンコードし、空slug・タイトル無し・重複は落とす。
- Notion取得失敗時は空フィードを 200 で返す（500にしない。
  RSSリーダー側で購読が切れるのを防ぐ）。
- `Content-Type: application/rss+xml; charset=utf-8`、
  `Cache-Control: public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400`。
  再検証間隔は News一覧と同じ3600秒。

### 5. フッターの再訪導線（`components/SiteFooter.tsx`）

- 既存の Follow 欄に「RSSフィードでNewsを購読」リンクを追加した。
  計測は `rss_link_click`（`link_url: "/feed.xml"`, `event_category: "follow"`）
  として social と分けた。
- Xリンクの文言を「Xでフォロー（@norinori1_）」にし、リンク目的が
  文言だけで分かるようにした。計測イベント `social_link_click` の
  `platform` 値は従来通り `"X (Twitter)"` を維持する（時系列が切れない）。
- アクセシビリティ（デジタル庁デザインシステムの観点）:
  リンクはアイコン単独にせず目的が分かるテキストを併記し、装飾アイコンは
  `aria-hidden="true"` / `focusable="false"`。キーボードフォーカスの可視化は
  既存の `:focus-visible`（`app/globals.css`）がそのまま効く。

## 確認方法

- `npm run lint` — PASS
- `npm run test:works` — PASS（既存テスト一式）
- `npx tsc --noEmit` — PASS
- `lib/site-url.ts` 単体確認（tscで一時コンパイルして node で assert）:
  既定値が実ドメイン、空白入りslugの trim＋エンコード、
  エンコード済みslugの二重エンコード回避、canonical/OGP の絶対URL、
  `NEXT_PUBLIC_SITE_URL` の末尾スラッシュ正規化、不正値のフォールバック — PASS
- デプロイ後の実機確認（未実施、統合・公開後に行う）:
  - `/feed.xml` がRSSリーダー／ブラウザで読めること、itemリンクが開けること
  - `/sitemap.xml`・`/robots.txt` のURLが実ドメインで、空白入りslugが
    エンコードされていること
  - About / Works / News / News詳細の OGP・Twitterカード表示
    （X・Discordでの共有プレビュー）
  - Google Search Console へ sitemap を送信し、インデックス状況を確認すること
    （設定変更のため承認のうえで実施）

## 失敗と対処

- 単体確認の初回実行で `tsc --module commonjs --moduleResolution bundler` が
  `TS5095` で失敗した。`--moduleResolution` を外して再実行し PASS。
  本体コードの問題ではない。
- slugに空白が混ざるケース: sitemap / canonical / RSS では trim＋エンコードした
  正規形を出す。news詳細は完全一致で見つからなければ trim 一致で探し直すため、
  正規形URLからでも解決できる。works詳細は本workerの担当外のため、
  上記「統合時に親が行うこと」に残した。
- 環境変数 `NEXT_PUBLIC_SITE_URL` が不正な場合に canonical / sitemap が
  壊れたURLになるのを避けるため、解釈できない値は既定の実ドメインへ倒す。
