# Analytics（GA4）計測仕様

Issue #146（GA4計測の修正とトラフィック増加施策）のP0対応として整備した計測の仕様と、
GA4管理画面側で必要な設定手順。**管理画面の設定変更は関所**のため、この文書は手順のみで、
実施はユーザーの承認後に行う。アクセス数の生数値はこのrepoに書かない。

## 仕組み

- 測定IDは環境変数 `NEXT_PUBLIC_GA_MEASUREMENT_ID`。未設定なら計測は一切行わない
  （開発環境・プレビューで誤計測しないための既定）。
- `app/layout.tsx` が gtag.js を `afterInteractive` で読み込み、初期化
  （`js` → `config`、`send_page_view: false`）を行う。
- `lib/analytics.ts` の `trackPageView` / `trackEvent` は、gtag.js がまだ
  読み込まれていなくても落とさない。公式スニペットと同じ方式で
  `window.dataLayer` とキュー用 `gtag()` スタブを作り、コマンドを積む。
  ライブラリ読み込み後にキューが順序どおり処理される。
  - 以前は初回effect時点で `window.gtag` が無いと何もせず戻り、パスが
    変わるまで再送されなかったため、初回表示の `page_view` が落ちる
    ケースがあった（カスタムイベントだけ記録され、ランディングページが
    `(not set)` になる形）。キュー方式でこれを塞いだ。
  - 初期化コマンド（`js` / `config`）は最初の呼び出し側が自分のコマンドより
    先にキューへ積むため、Reactのeffectが初期化スクリプトより先に走っても
    順序は `js` → `config` → `page_view`/イベント になる。初期化は
    `window.__norinori1AnalyticsInitialized` フラグで1回だけ行い、
    layout側のインライン初期化も同じフラグを見て二重実行しない。
- `page_view` は明示イベントで送る（`config` の自動送信は無効化済み）。
  初回表示とルート変更ごとに1回、同一パスの再render・StrictModeの
  二重effectでは重複しない。クエリのみの変更は新しい画面として数えないが、
  ランディング時のクエリ（UTM等）は `page_location` / `page_path` に含まれる。
- 同意（consent）まわりは現行どおり変更していない。Consent Modeを入れる場合は
  別途判断する。

## 自己アクセス除外とデバッグ確認

自分の確認アクセスを通常の訪問と分けるための仕組み。URLパラメータで切り替え、
`localStorage` に保存されるので以後はパラメータ無しでも効く。

| 操作 | URL |
|---|---|
| 自己アクセスとして記録する（除外対象にする） | `?analytics_internal=1` を付けて1回開く |
| 解除する | `?analytics_internal=0` を付けて1回開く |
| DebugView確認用に `debug_mode` を付ける | `?analytics_debug=1` を付けて1回開く |
| デバッグ解除 | `?analytics_debug=0` を付けて1回開く |

- internal有効時は `config` と全イベントに `traffic_type: "internal"` が付く。
  GA4の内部トラフィックフィルタ（後述）で除外できる。
- debug有効時は `debug_mode: true` が付き、GA4 DebugViewに表示される。
- `analytics_internal` / `analytics_debug` 自体は `page_location` から
  除去される（UTM等の他のクエリは残る）ので、ランディング計測は汚れない。
- 保存先キーは `norinori1.analytics.internal` / `norinori1.analytics.debug`。
  ブラウザ・端末ごとに設定が必要。localStorageが使えない環境では
  そのページ表示の間だけ有効になる。

## イベント一覧

| イベント | 発火場所 | 主なパラメータ |
|---|---|---|
| `page_view` | 全ページ（初回・ルート変更） | `page_location`, `page_path`, `page_title` |
| `scroll_depth` | 全ページ（25/50/75/90%到達） | `percent_scrolled`, `page_path`, `event_category` |
| `section_view` | ホームのセクション表示 | `section_id`, `section_name`, `event_category` |
| `header_nav_click` | ヘッダーナビ | `nav_item` |
| `footer_link_click` | フッターリンク | `link_text` |
| `social_link_click` | フッターのSNSリンク | `platform`, `event_category` |
| `game_card_detail_click` | ホームFeaturedカード | `game_id`, `game_title`, `work_slug`, `work_title`, `work_status`, `event_category` |
| `game_link_click` | ホームFeaturedの外部リンク | `game_id`, `work_slug`, `work_title`, `destination_url`, `event_category` |
| `platform_link_click` | ホームPlatformsカード／作品詳細のストア・配布リンク | 下記参照 |
| `news_card_click` | ホームのニュースカード | `news_id`, `news_title`, `event_category` |
| `share` | 共有ボタン | `method`（`copy_link`/`twitter`）, `content_type`, `item_id`, `event_category` |
| `work_card_click` | 作品一覧・関連作品のカード | `work_slug`, `work_title`, `work_status`, `is_featured` |
| `rss_link_click` | フッターのRSS購読リンク | `link_url`, `event_category` |

internal/debug有効時は全イベントに `traffic_type` / `debug_mode` が追加される。

### platform_link_click のパラメータ

ホームPlatformsカード（既存）と作品詳細ページの外部リンク（今回追加）で同じ
イベント名を使う。

| パラメータ | ホーム | 作品詳細 |
|---|---|---|
| `platform_name` | プラットフォーム名 | サービス名（itch.io / unityroom 等） |
| `service` / `platform` | — | サービス名（内訳用） |
| `work_slug` / `work_title` | — | 作品slug / 作品名 |
| `link_url` | — | 遷移先URL |
| `link_location` | — | `work_detail` |
| `event_category` | `outbound` | `outbound` |

作品詳細の「ソースコード・リポジトリ」リンクはストア遷移ではないため
このイベントでは数えていない。

## キーイベント候補

| 候補 | 状態 |
|---|---|
| `platform_link_click` | 実装済み。「ストアへ遊びに行った人数」の主指標。作品別内訳は `work_slug` |
| `contact_click` | **現行コードに無い**。問い合わせ導線自体が無いため、導線を作る時に同時実装する |
| `form_submit` | **現行コードに無い**。フォームが無いため同上 |

## GA4管理画面での設定手順（実施は承認後）

### 1. キーイベント化

1. GA4 → 管理 → データの表示 → イベント を開く。
2. `platform_link_click` の行で「キーイベントとしてマークを付ける」を有効化する。
   （イベントが一覧に無い場合は、まず自分で1回クリックして発生させてから。
   反映まで時間がかかることがある）
3. 作品別に数える場合は 管理 → カスタム定義 で `work_slug`（イベントスコープの
   カスタムディメンション）を登録する。登録前の期間には遡れない。

### 2. 内部トラフィックフィルタ

1. 自分のブラウザで `?analytics_internal=1` を付けてサイトを1回開く
   （以後そのブラウザのアクセスに `traffic_type=internal` が付く）。
2. GA4 → 管理 → データ収集と修正 → データフィルタ → フィルタを作成 →
   「内部トラフィック」を選ぶ。
3. フィルタ名を付け、パラメータ `traffic_type` の値が `internal` のものを
   除外する設定にする。まず「テスト」状態で様子を見て、問題なければ
   「有効」にする（有効化するとその期間のデータは恒久的に除外される）。
4. 比較用に、フィルタ無しのビュー相当が必要ならプロパティを分けるか
   テスト状態のまま使うか先に決める。

### 3. DebugView / リアルタイムでの発火確認

1. `?analytics_internal=1&analytics_debug=1` を付けてホームを開く。
2. GA4 → 管理 → データの表示 → DebugView で、自分の端末のイベント列に
   `page_view`（`page_path` が `/`）が1回だけ出ることを確認する。
3. ホーム → 作品一覧 → 作品詳細 と遷移し、各画面で `page_view` が1回ずつ、
   作品詳細でストアリンクをクリックして `platform_link_click`
   （`work_slug` / `service` 付き）が出ることを確認する。
4. UTM付きURL（例: `?utm_source=test&utm_medium=social`）で開き、
   `page_location` にUTMが残っていることを確認する。
5. 確認が終わったら `?analytics_debug=0` でデバッグを解除する
   （internalは付けたままにしてよい）。

### 4. 拡張計測機能との二重計測チェック

`page_view` は手動送信のため、GA4の拡張計測機能で
「ブラウザの履歴イベントに基づくページの変更」が有効だと、ルート変更時に
自動 `page_view` と二重になる可能性がある。管理 → データストリーム →
拡張計測機能 でこの項目が有効なら無効化を検討する（スクロール等の
他の拡張計測はそのままでよい）。変更前にDebugViewで二重発火の有無を
確認すること。

## 失敗と対処の記録

| 日付 | 事象 | 対処 |
|---|---|---|
| 2026-12-27 | 初回表示の `page_view` が落ちる疑い（gtag.js未読込の初回effectで送信を諦めていた） | dataLayerキュー方式に変更し、初期化コマンドの順序も保証。`lib/analytics.test.ts` で検証 |
| 2026-12-27 | 作品詳細のストアリンクが未計測だった | `components/WorkActionLink.tsx` で `platform_link_click`（作品パラメータ付き）を送信 |
