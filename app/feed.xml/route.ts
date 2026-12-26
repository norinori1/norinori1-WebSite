import { listNews } from "@/lib/notion/news";
import { absoluteUrl, detailUrl } from "@/lib/site-url";

// News一覧と同じ再検証間隔。Notion取得失敗時も空フィードを200で返し、
// RSSリーダー側で購読が切れないようにする。
export const revalidate = 3600;

function escapeXml(value: string): string {
  return value
    // XML 1.0で使えない制御文字を落とす（タブ・改行・復帰は残す）。
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function pubDate(date: string): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toUTCString();
}

export async function GET() {
  let items: Awaited<ReturnType<typeof listNews>> = [];
  try {
    items = await listNews();
  } catch {
    items = [];
  }

  const seen = new Set<string>();
  const entries = items.filter((item) => {
    if (!item.slug.trim() || !item.title.trim()) return false;
    const key = item.slug.trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const lastBuildDate =
    entries.map((item) => pubDate(item.date)).find(Boolean) ??
    new Date().toUTCString();

  const itemXml = entries
    .map((item) => {
      const link = detailUrl("news", item.slug);
      const date = pubDate(item.date);
      const description =
        item.excerpt?.trim() ||
        `${item.title}に関するお知らせ。norinori1の新作ゲームの進捗、公開情報、アップデート情報を掲載しています。`;
      const categories = item.tags
        .filter((tag) => tag.trim())
        .map((tag) => `      <category>${escapeXml(tag.trim())}</category>`)
        .join("\n");
      return [
        "    <item>",
        `      <title>${escapeXml(item.title.trim())}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <description>${escapeXml(description)}</description>`,
        ...(date ? [`      <pubDate>${date}</pubDate>`] : []),
        ...(categories ? [categories] : []),
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>norinori1 News – お知らせ・開発記録</title>",
    `    <link>${escapeXml(absoluteUrl("/news"))}</link>`,
    "    <description>norinori1からのお知らせ。新作ゲームの進捗、公開情報、アップデート情報などの開発記録。</description>",
    "    <language>ja</language>",
    `    <atom:link href="${escapeXml(absoluteUrl("/feed.xml"))}" rel="self" type="application/rss+xml" />`,
    `    <lastBuildDate>${lastBuildDate}</lastBuildDate>`,
    ...(itemXml ? [itemXml] : []),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control":
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
