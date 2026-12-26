import type { Metadata } from "next";

/**
 * サイトの絶対URLの唯一の定義箇所。
 *
 * 本番ドメインが変わったら NEXT_PUBLIC_SITE_URL を設定するだけでよい。
 * 未設定時の既定値は実際の公開ドメインに合わせる（旧既定値
 * https://norinori1.vercel.app は実ドメインと一致していなかった）。
 */
export const DEFAULT_SITE_URL = "https://norinori1-web-site.vercel.app";

function normalizeSiteUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_SITE_URL;
  // 末尾スラッシュを落として `${siteUrl}/path` の二重スラッシュを防ぐ。
  const withoutTrailingSlash = trimmed.replace(/\/+$/, "");
  try {
    const url = new URL(withoutTrailingSlash);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return DEFAULT_SITE_URL;
    }
    return withoutTrailingSlash;
  } catch {
    // 環境変数の設定ミスで canonical / sitemap が壊れたURLになるより、
    // 実ドメインへ倒す方が安全。
    return DEFAULT_SITE_URL;
  }
}

export const siteUrl = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/**
 * slug をURLパスセグメントとして安全な形にする。
 * Notion側のslugに前後の空白や空白文字が混ざる実例があるため、
 * trim してから encodeURIComponent する。既にエンコード済みの値が
 * 渡されても二重エンコードしないよう、一度デコードを試みる。
 */
export function encodeSlugSegment(slug: string): string {
  const trimmed = slug.trim().replace(/^\/+|\/+$/g, "");
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // 不正な % エスケープはそのままエンコードする。
  }
  return encodeURIComponent(decoded.trim());
}

/** サイト内パス（"/works" 等）から絶対URLを作る。 */
export function absoluteUrl(path: string): string {
  if (!path || path === "/") return siteUrl;
  return `${siteUrl}/${path.replace(/^\/+/, "")}`;
}

/** 作品・お知らせ詳細ページの絶対URL（slugの空白等をエンコード済み）。 */
export function detailUrl(section: "works" | "news", slug: string): string {
  return `${siteUrl}/${section}/${encodeSlugSegment(slug)}`;
}

type PageMetadataInput = {
  title: string;
  description: string;
  /** サイト内パス。canonical / OGP url は絶対URLで出す。 */
  path: string;
  type?: "website" | "article";
  images?: { url: string; alt: string }[];
  publishedTime?: string;
  tags?: string[];
};

/**
 * canonical・OGP・Twitterカード・RSS自動検出を全ページで一貫させる。
 * canonical は metadataBase に依存しない絶対URLで出すため、
 * layout 側の metadataBase が古いドメインでも正しいURLになる。
 */
export function buildPageMetadata({
  title,
  description,
  path,
  type = "website",
  images,
  publishedTime,
  tags,
}: PageMetadataInput): Metadata {
  const url = absoluteUrl(path);
  const hasImages = Boolean(images && images.length > 0);
  return {
    title,
    description,
    ...(tags && tags.length > 0 ? { keywords: tags } : {}),
    alternates: {
      canonical: url,
      types: {
        "application/rss+xml": [
          { url: absoluteUrl("/feed.xml"), title: "norinori1 News RSS" },
        ],
      },
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "norinori1 Portfolio",
      locale: "ja_JP",
      type,
      ...(images ? { images } : {}),
      ...(type === "article"
        ? {
            authors: ["norinori1"],
            ...(publishedTime ? { publishedTime } : {}),
            ...(tags && tags.length > 0 ? { tags } : {}),
          }
        : {}),
    },
    twitter: {
      card: hasImages ? "summary_large_image" : "summary",
      creator: "@norinori1_",
      title,
      description,
      ...(images ? { images: images.map((image) => image.url) } : {}),
    },
  };
}
