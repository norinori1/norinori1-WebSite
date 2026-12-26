import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import Script from "next/script";
import { getNewsBySlug, listNewsSlugs, listNews } from "@/lib/notion/news";
import NotionBlocks from "@/components/NotionBlocks";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import ShareButtons from "@/components/ShareButtons";
import Thumbnail from "@/components/Thumbnail";
import { UIIcon } from "@/components/PlatformIcon";
import {
  buildPageMetadata,
  detailUrl,
  encodeSlugSegment,
  siteUrl,
} from "@/lib/site-url";

export const revalidate = 3600;

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  try {
    const slugs = await listNewsSlugs();
    // slugに空白が混ざっていても、trim済みの正規形で生成する。
    return [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))].map(
      (slug) => ({ slug }),
    );
  } catch {
    return [];
  }
}

/**
 * slugでお知らせを引く。Notion側slugに前後空白が混ざる場合、
 * sitemap/canonicalのtrim済みURLからでも解決できるよう、
 * 完全一致で見つからなければtrim一致で探し直す。
 */
async function resolveNews(slug: string) {
  const exact = await getNewsBySlug(slug);
  if (exact) return exact;
  const trimmed = slug.trim();
  const all = await listNews();
  const match = all.find((item) => item.slug.trim() === trimmed);
  if (!match || match.slug === slug) return null;
  return getNewsBySlug(match.slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const result = await resolveNews(slug);
    if (!result) return {};
    const { news } = result;
    const description =
      news.excerpt?.trim() ||
      `${news.title}に関するお知らせ。norinori1の新作ゲームの進捗、公開情報、アップデート情報を掲載しています。`;
    // Use the proxy URL for OG/Twitter images so they never hit an expired S3 URL.
    const coverProxyUrl = news.coverImageUrl
      ? `${siteUrl}/api/notion-image?pageId=${encodeURIComponent(news.id)}&prop=CoverImage`
      : undefined;
    return buildPageMetadata({
      title: `${news.title} – norinori1 News`,
      description,
      path: `/news/${encodeSlugSegment(news.slug)}`,
      type: "article",
      images: coverProxyUrl ? [{ url: coverProxyUrl, alt: news.title }] : undefined,
      publishedTime: news.date || undefined,
      tags: news.tags,
    });
  } catch {
    return {};
  }
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function NewsDetailPage({ params }: Props) {
  const { slug } = await params;

  let result: Awaited<ReturnType<typeof getNewsBySlug>> = null;
  try {
    result = await resolveNews(slug);
  } catch {
    notFound();
  }

  if (!result) {
    notFound();
  }

  const { news, blocks } = result;

  let otherNews: Awaited<ReturnType<typeof listNews>> = [];
  try {
    const allNews = await listNews();
    otherNews = allNews.filter((n) => n.slug.trim() !== slug.trim()).slice(0, 3);
  } catch {
    // otherNews stays empty
  }

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: news.title,
    url: detailUrl("news", news.slug),
    ...(news.coverImageUrl && {
      image: `${siteUrl}/api/notion-image?pageId=${encodeURIComponent(news.id)}&prop=CoverImage`,
    }),
    ...(news.excerpt && { description: news.excerpt }),
    ...(news.date && { datePublished: news.date }),
    author: {
      "@type": "Person",
      name: "norinori1",
      url: siteUrl,
    },
  };

  return (
    <main className="site-root">
      <Script
        id="schema-news"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />

      {news.coverImageUrl ? (
        <header className="article-hero">
          <Image
            src={`/api/notion-image?pageId=${news.id}&prop=CoverImage`}
            alt=""
            aria-hidden="true"
            fill
            sizes="100vw"
            priority
            unoptimized
          />
          <div className="container article-hero-copy">
            <h1>{news.title}</h1>
          </div>
        </header>
      ) : (
        <header className="container article-header">
          <h1>{news.title}</h1>
        </header>
      )}

      <section className="section">
        <div className="container">
          <Link href="/news" className="back-link">
            <UIIcon name="arrowLeft" size={14} />
            News 一覧
          </Link>

          <div className="article-layout">
            <div className="article-body">
              {news.excerpt && <p className="section-lead">{news.excerpt}</p>}

              {blocks.length > 0 && (
                <>
                  <hr className="divider" />
                  <NotionBlocks blocks={blocks} />
                </>
              )}
            </div>

            <aside className="article-aside">
              {news.date && (
                <div className="article-aside-block">
                  <p className="label article-aside-label">Date</p>
                  <p className="article-meta">{formatDate(news.date)}</p>
                </div>
              )}

              {news.tags.length > 0 && (
                <div className="article-aside-block">
                  <p className="label article-aside-label">Tags</p>
                  <div className="chips">
                    {news.tags.map((tag) => (
                      <span key={tag} className="chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="article-aside-block">
                <p className="label article-aside-label">Share</p>
                <ShareButtons title={news.title} url={detailUrl("news", news.slug)} />
              </div>
            </aside>
          </div>
        </div>
      </section>

      {otherNews.length > 0 && (
        <section className="section section-alt">
          <div className="container">
            <div className="section-head-row">
              <div className="section-head">
                <p className="section-eyebrow label is-drawn">More</p>
                <h2>ほかのお知らせ</h2>
              </div>
              <Link href="/news" className="link-arrow">
                すべてのお知らせ
                <UIIcon name="arrowRight" size={16} />
              </Link>
            </div>

            <div className="card-grid">
              {otherNews.map((n) => (
                <article key={n.id} className="work-card">
                  {n.coverImageUrl && (
                    <Thumbnail
                      src={`/api/notion-image?pageId=${n.id}&prop=CoverImage`}
                      alt={`${n.title} のカバー画像`}
                      sizes="(max-width: 640px) calc(100vw - 2.5rem), 280px"
                    />
                  )}
                  <div className="work-body">
                    <h3 className="card-title">
                      <Link href={`/news/${encodeSlugSegment(n.slug)}`} className="stretch-link">
                        {n.title}
                      </Link>
                    </h3>
                    {n.date && <p className="card-date">{formatDate(n.date)}</p>}
                    {n.excerpt && <p className="work-desc">{n.excerpt}</p>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <SiteFooter />
    </main>
  );
}
