# Featured Works の定義と運用

ホームの Featured Works に作品を出す条件、Notion 側の設定手順、カードクリック計測の整理。
Issue #146（GA4計測の修正とトラフィック増加施策）の WEB-3 対応で記録した。

## 定義（統一済み）

**Featured = `Status` が `Featured`、または `Featured` チェックボックスが ON。** どちらか一方でよい。

以前は定義が2つに割れていた。

- ホーム取得（`lib/notion/works.ts` の `listFeaturedWorks`）: `Status = "Featured"` のみで絞っていた。チェックボックスだけ ON の作品はホームに出なかった。
- 作品一覧（`lib/works-gallery.ts` の `isFeaturedWork`）: チェックボックス OR `Status = "Featured"` で判定し、★ Featured バッジと並び順に使っていた。

つまり「一覧では Featured 表示なのにホームに出ない」作品があり得た。最新作がホーム Featured に出ていない問題の原因候補はこれ。

統一後は次の形になっている。

- `listFeaturedWorks` は Notion API の `or` フィルタで両条件を問い合わせる。
- 取得後にも `isFeaturedWork` で再フィルタする。API フィルタとマッピング済みフィールドが将来ずれても、ホームと一覧の定義が一致し続けるための二重化。
- `Slug` が空の作品は従来どおり除外する（詳細ページへのリンクが作れないため）。

## 並び順と表示上限

- 並び順は現行どおり **Title 昇順** を維持した。理由: Featured の集合が広がる変更と同時に並びまで変えると、ホームの見た目の変化がどちらの要因か切り分けられなくなるため。順序を意図的に制御したくなったら、Notion に表示順プロパティ（数値）を足してそれで並べるのが正攻法で、Title 順の小細工で代用しない。
- ホーム側に表示上限（slice）は無い。Featured 全件が表示されるので、最新作が上限で埋もれることはない。
- ただし先頭1件だけワイドカード（`work-card-wide`）になるため、Title 昇順の先頭が一番大きく見える。最新作を大きく見せたい場合は上記の表示順プロパティ導入を検討すること。

## Notion 側で最新作をホームに出す手順（実施は関所、手順のみ）

Games データベースで対象作品の行を開き、次のどちらかを行う。**おすすめはチェックボックス**。

1. `Featured` チェックボックスを ON にする（推奨）。`Status` は `Latest` のまま残せるので、「最新作」バッジと Featured 掲載を両立できる。
2. または `Status` を `Featured` にする。この場合バッジ表示も `Featured` になり、`Latest` であることは表示されなくなる。

あわせて確認すること。

- `Slug` が入っていること（空だとホーム・一覧のどちらにも出ない）。
- `Thumbnail` と `Description` が入っていること（ホームカードはこの2つで見た目が決まる）。
- 反映は ISR の再検証（ホームは `revalidate = 3600`）待ちで、最大で約1時間かかる。すぐ確認したい場合は再デプロイが必要。

## カードクリック計測

| 場所 | イベント名 | パラメータ |
|---|---|---|
| ホーム Featured カード（詳細リンク） | `game_card_detail_click`（既存） | `game_id`, `game_title`, `work_slug`, `work_title`, `work_status` |
| ホーム Featured カード（外部プレイリンク） | `game_link_click`（既存） | `game_id`, `work_slug`, `work_title`, `destination_url` |
| 作品一覧・関連作品のカード（`WorkCard`） | `work_card_click`（今回追加） | `work_slug`, `work_title`, `work_status`, `is_featured` |

- 既存イベント名は廃止していない。ホーム側は `work_slug` / `work_title` / `work_status` を補完し、`WorkCard` 側と作品単位で突き合わせられるようにした。
- `WorkCard` は計測のためにクライアントコンポーネント化した。作品一覧では元々クライアント側（`WorksClient`）で描画されていたため追加コストはほぼ無く、作品詳細ページの関連作品ではこのカード部分がクライアント境界になる。増えるのはカード本体と小さな `trackEvent` ヘルパーで、サムネイル（`next/image`）とアイコンは他のクライアントコンポーネントと共有チャンクになる。見た目とリンク挙動は変えていない。

### 整理案（未実施、判断待ち）

- ホームの `game_card_detail_click` と一覧の `work_card_click` は「作品カードから詳細へ」という同じ行動を別名で数えている。将来どちらかへ寄せるなら、`work_card_click` に `source`（`home_featured` / `works_list` / `related`）パラメータを足して一本化し、旧名は一定期間併送してから止めるのが安全。GA4 側のキーイベント設定や過去データとの連続性に影響するため、今回の変更では名前を変えていない。
- `game_id`（Notion ページID）は分析上ほぼ使えないので、`work_slug` を正として読むこと。

## 失敗と対処

- テスト（`lib/notion/works.test.ts`）のスタブはフィルタを無視して全行返す作りだったため、旧期待値は「Featured 一覧が全件返る」になっていた。スタブ側に Status のみ／チェックのみ／両方／チェックありだが Slug 無しの4パターンを仕込み、期待値を「そのうち Slug ありの3件」に更新して、OR フィルタと Slug 除外の両方を検証できる形にした。
- `npm run lint`、`npm run test:works`、`npx tsc --noEmit` はいずれも初回実行で通過し、追加の修正は不要だった。
