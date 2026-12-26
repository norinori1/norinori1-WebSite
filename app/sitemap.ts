import type { MetadataRoute } from "next";
import { listWorkSlugs } from "@/lib/notion/works";
import { listNewsSlugs } from "@/lib/notion/news";
import { absoluteUrl, detailUrl, siteUrl } from "@/lib/site-url";

async function detailEntries(
  section: "works" | "news",
  listSlugs: () => Promise<string[]>,
): Promise<MetadataRoute.Sitemap> {
  try {
    const slugs = await listSlugs();
    const seen = new Set<string>();
    const entries: MetadataRoute.Sitemap = [];
    for (const slug of slugs) {
      // Notion側slugに空白が混ざる実例があるため、trim＋エンコードして
      // 壊れたURLを出さない。空・重複は落とす。
      if (!slug.trim()) continue;
      const url = detailUrl(section, slug);
      if (seen.has(url)) continue;
      seen.add(url);
      entries.push({
        url,
        lastModified: new Date(),
        changeFrequency: "monthly",
        priority: 0.7,
      });
    }
    return entries;
  } catch {
    // Notion unreachable at build time — skip dynamic entries
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: siteUrl, lastModified: new Date(), changeFrequency: "weekly", priority: 1.0 },
    { url: absoluteUrl("/about"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: absoluteUrl("/works"), lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: absoluteUrl("/news"), lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
  ];

  const [workEntries, newsEntries] = await Promise.all([
    detailEntries("works", listWorkSlugs),
    detailEntries("news", listNewsSlugs),
  ]);

  return [...staticPages, ...workEntries, ...newsEntries];
}
