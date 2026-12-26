import type {
  PageObjectResponse,
} from "@notionhq/client/build/src/api-endpoints";
import { isFullPage, iteratePaginatedAPI } from "@notionhq/client";
import { getNotionClient, resolveDataSourceId } from "./client";
import { getPageBlocks, type NotionBlock } from "./blocks";
import type { Work } from "@/types/notion";
import { isFeaturedWork, normalizeCategory } from "../works-gallery";
import { parseNotionAdditionalLinks } from "../work-links";

function getDatabaseId(): string {
  const id = process.env.NOTION_GAMES_DB;
  if (!id) {
    throw new Error(
      "NOTION_GAMES_DB environment variable is not set. " +
        "Add the Notion Games database ID to your Vercel environment variables.",
    );
  }
  return id;
}

function extractText(
  property: PageObjectResponse["properties"][string] | undefined,
): string {
  if (!property) return "";
  if (property.type === "title") {
    return property.title.map((t) => t.plain_text).join("");
  }
  if (property.type === "rich_text") {
    return property.rich_text.map((t) => t.plain_text).join("");
  }
  return "";
}

function extractSelect(
  property: PageObjectResponse["properties"][string] | undefined,
): string {
  if (!property || property.type !== "select") return "";
  return property.select?.name ?? "";
}

function extractMultiSelect(
  property: PageObjectResponse["properties"][string] | undefined,
): string[] {
  if (!property || property.type !== "multi_select") return [];
  return property.multi_select.map((s) => s.name);
}

function extractCheckbox(
  property: PageObjectResponse["properties"][string] | undefined,
): boolean {
  if (!property || property.type !== "checkbox") return false;
  return property.checkbox;
}

function extractUrl(
  property: PageObjectResponse["properties"][string] | undefined,
): string {
  if (!property || property.type !== "url") return "";
  return property.url ?? "";
}

function extractFileUrl(
  property: PageObjectResponse["properties"][string] | undefined,
): string | null {
  if (!property) return null;
  if (property.type === "files" && property.files.length > 0) {
    const file = property.files[0];
    if (file.type === "file") return file.file.url;
    if (file.type === "external") return file.external.url;
  }
  return null;
}

function pageToWork(page: PageObjectResponse): Work {
  const p = page.properties;
  return {
    id: page.id,
    title: extractText(p["Title"]),
    slug: extractText(p["Slug"]),
    description: extractText(p["Description"]),
    link: extractUrl(p["Link"]),
    additionalLinks: p["Additional Links"]?.type === "rich_text"
      ? parseNotionAdditionalLinks(p["Additional Links"].rich_text)
      : [],
    engines: extractMultiSelect(p["Engines"]),
    repository: extractUrl(p["Repository"]),
    status: (extractSelect(p["Status"]) as Work["status"]) || "Released",
    tags: extractMultiSelect(p["Tags"]),
    platforms: extractMultiSelect(p["Platforms"]),
    thumbnailUrl: extractFileUrl(p["Thumbnail"]),
    featured: extractCheckbox(p["Featured"]),
    category: normalizeCategory(extractSelect(p["Category"])),
  };
}

/**
 * Return Featured works from the Games DB, ordered by title.
 * Featured means Status "Featured" OR the Featured checkbox — the same
 * definition as isFeaturedWork in lib/works-gallery.ts (see
 * docs/featured-works.md). The post-filter keeps the two definitions
 * identical even if the API filter and the mapped fields ever drift.
 */
export async function listFeaturedWorks(): Promise<Work[]> {
  const notion = getNotionClient();
  const dbId = getDatabaseId();
  const dataSourceId = await resolveDataSourceId(dbId);

  const pages = iteratePaginatedAPI(notion.dataSources.query, {
    data_source_id: dataSourceId,
    filter: {
      or: [
        { property: "Status", select: { equals: "Featured" } },
        { property: "Featured", checkbox: { equals: true } },
      ],
    },
    sorts: [{ property: "Title", direction: "ascending" }],
  });

  const works: Work[] = [];
  for await (const page of pages) {
    if (isFullPage(page)) works.push(pageToWork(page));
  }
  return works.filter((work) => work.slug && isFeaturedWork(work));
}

/** Return all published works from the Games DB, ordered by Featured then title. */
export async function listWorks(): Promise<Work[]> {
  const notion = getNotionClient();
  const dbId = getDatabaseId();
  const dataSourceId = await resolveDataSourceId(dbId);

  const pages = iteratePaginatedAPI(notion.dataSources.query, {
    data_source_id: dataSourceId,
    filter: {
      property: "Status",
      select: { is_not_empty: true },
    },
    sorts: [
      { property: "Featured", direction: "descending" },
      { property: "Title", direction: "ascending" },
    ],
  });

  const works: Work[] = [];
  for await (const page of pages) {
    if (isFullPage(page)) works.push(pageToWork(page));
  }
  return works.filter((work) => work.slug);
}

/** Return a single work by slug, including its Notion page blocks. */
export async function getWorkBySlug(
  slug: string,
): Promise<{ work: Work; blocks: NotionBlock[] } | null> {
  const notion = getNotionClient();
  const dbId = getDatabaseId();
  const dataSourceId = await resolveDataSourceId(dbId);

  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    filter: {
      property: "Slug",
      rich_text: { equals: slug },
    },
    page_size: 1,
  });

  let page = response.results[0] as PageObjectResponse | undefined;
  if (!page) {
    // Notion側slugに前後空白が混ざる実例がある。sitemapはtrim済みURLを
    // 出すため、trim一致でも解決できるようcontainsで引いて照合する。
    const trimmed = slug.trim();
    if (trimmed) {
      const fallback = await notion.dataSources.query({
        data_source_id: dataSourceId,
        filter: {
          property: "Slug",
          rich_text: { contains: trimmed },
        },
        page_size: 10,
      });
      page = (fallback.results as PageObjectResponse[]).find(
        (candidate) =>
          isFullPage(candidate) &&
          pageToWork(candidate).slug.trim() === trimmed,
      );
    }
  }
  if (!page) return null;

  const work = pageToWork(page);
  const blocks = await getPageBlocks(page.id);

  return { work, blocks };
}

/** Return all slugs for static path generation. */
export async function listWorkSlugs(): Promise<string[]> {
  const works = await listWorks();
  return works.map((w) => w.slug).filter(Boolean);
}
