import type { Context } from "../site/context";
import type { AppShape, PageEnv, Plugin } from "../site/plugin";
import type { Awaitable } from "../site/types";
import { toDate } from "../site/error";
import {
  formatXmlAttribute,
  formatXmlElement,
  toFullUrl,
  collectListedPages,
  warnWithoutBaseUrl,
} from "./site-files";

/**
 * How often a page is likely to change.
 *
 * @see https://www.sitemaps.org/protocol.html#changefreqdef
 */
type SitemapChangeFrequency =
  | "always"
  | "hourly"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "never";

/**
 * An image of a page, written as an `image:image` of Google's image extension.
 *
 * @see https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps
 */
interface SitemapImage {
  /** A path of the site or a full URL. */
  loc: string;
  caption?: string;
  geo_location?: string;
  title?: string;
  license?: string;
}

/**
 * A video of a page, written as a `video:video` of Google's video extension.
 *
 * @see https://developers.google.com/search/docs/crawling-indexing/sitemaps/video-sitemaps
 */
interface SitemapVideo {
  /** A path of the site or a full URL. */
  thumbnail_loc: string;
  title: string;
  description: string;
  /** The video file, as a path of the site or a full URL. Either it or `player_loc` is required. */
  content_loc?: string;
  /** A player of the video, as a path of the site or a full URL. */
  player_loc?: string | { loc: string; allow_embed?: boolean };
  /** In seconds, from 1 to 28800. */
  duration?: number;
  /** When the video stops being available. */
  expiration_date?: Date | string;
  /** From 0.0 to 5.0. */
  rating?: number;
  view_count?: number;
  publication_date?: Date | string;
  family_friendly?: boolean;
  /** Up to 32 tags. */
  tag?: string | string[];
  /** The countries, as ISO 3166 codes, where the video shows or doesn't. */
  restriction?: { relationship: "allow" | "deny"; countries: string[] };
  /** The platforms where the video shows or doesn't. */
  platform?: { relationship: "allow" | "deny"; platforms: ("web" | "mobile" | "tv")[] };
  price?: { value: number; currency: string; type?: "rent" | "own" };
  requires_subscription?: boolean;
  uploader?: string | { name: string; info?: string };
  live?: boolean;
}

/**
 * A news article, written as a `news:news` of Google News. An entry has at most one.
 *
 * @see https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap
 */
interface SitemapNews {
  publication: {
    /** The name as it appears on news.google.com. */
    name: string;
    /** An ISO 639 code. */
    language: string;
  };
  publication_date: Date | string;
  title: string;
}

/**
 * A `<url>` of a sitemap. Its URLs are full URLs, or paths of the site, which get the base path and `site.baseUrl`.
 *
 * @see https://www.sitemaps.org/protocol.html#xmlDefinition
 */
export interface SitemapEntry {
  loc: string;
  /** A string is written as it is, like `2026-01-31`. */
  lastmod?: Date | string;
  changefreq?: SitemapChangeFrequency;
  /** From 0.0 to 1.0, relative to the other pages of the site. */
  priority?: number;
  /** The page in each of its languages, by `hreflang`, like `x-default`. */
  alternates?: { hreflang: string; href: string }[];
  images?: SitemapImage[];
  videos?: SitemapVideo[];
  news?: SitemapNews;
}

export const SITEMAP_PATH = "/sitemap.xml";

export interface SitemapOptions<C extends AppShape = AppShape> {
  /** The sitemap's path, without the base path. @defaultValue "/sitemap.xml" */
  path?: string;
  /**
   * Leaves out a page when it returns `false`. `env.page` is set for a content page, and `env.route` for a page route's
   * page.
   */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * Gives the entry for a page the sitemap lists. `env.page` is set for a content page, and `env.route` for a page
   * route's page. It receives the default entry, with the page's URL, last modified date and translations.
   */
  getEntry?: (this: Context<C>, entry: SitemapEntry, env: PageEnv<C>) => Awaitable<SitemapEntry>;
  /** Entries for other URLs, like the pages of a custom page that renders on request. */
  additionalEntries?: SitemapEntry[] | ((this: Context<C>) => Awaitable<SitemapEntry[]>);
}

/** A boolean as the sitemap writes it. */
function formatYesNo(value: boolean | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value ? "yes" : "no";
}

// A W3C Datetime. A string is written as it is, once it is checked to be a date.
function formatDatetime(value: Date | string | undefined, what: string): string | undefined {
  if (value === undefined) return;

  const date = toDate(value, what);
  return typeof value === "string" ? value : date.toISOString();
}

function formatEntryXml(entry: SitemapEntry): string {
  const what = `The sitemap entry of ${entry.loc}`;
  const { news } = entry;
  const alternates = (entry.alternates ?? []).map(
    ({ hreflang, href }) =>
      `<xhtml:link rel="alternate"${formatXmlAttribute("hreflang", hreflang)}${formatXmlAttribute("href", href)}/>`,
  );

  return [
    "  <url>",
    formatXmlElement("loc", entry.loc),
    formatXmlElement("lastmod", formatDatetime(entry.lastmod, what)),
    formatXmlElement("changefreq", entry.changefreq),
    formatXmlElement("priority", entry.priority),
    ...alternates,
    ...(entry.images ?? []).map((image) =>
      [
        "<image:image>",
        formatXmlElement("image:loc", image.loc),
        formatXmlElement("image:caption", image.caption),
        formatXmlElement("image:geo_location", image.geo_location),
        formatXmlElement("image:title", image.title),
        formatXmlElement("image:license", image.license),
        "</image:image>",
      ].join(""),
    ),
    ...(entry.videos ?? []).map((video) => {
      const player =
        typeof video.player_loc === "string" ? { loc: video.player_loc } : video.player_loc;

      const uploader =
        typeof video.uploader === "string" ? { name: video.uploader } : video.uploader;
      const { restriction, platform, price } = video;

      return [
        "<video:video>",
        formatXmlElement("video:thumbnail_loc", video.thumbnail_loc),
        formatXmlElement("video:title", video.title),
        formatXmlElement("video:description", video.description),
        formatXmlElement("video:content_loc", video.content_loc),
        player &&
          formatXmlElement(
            "video:player_loc",
            player.loc,
            formatXmlAttribute("allow_embed", formatYesNo(player.allow_embed)),
          ),
        formatXmlElement("video:duration", video.duration),
        formatXmlElement("video:expiration_date", formatDatetime(video.expiration_date, what)),
        formatXmlElement("video:rating", video.rating),
        formatXmlElement("video:view_count", video.view_count),
        formatXmlElement("video:publication_date", formatDatetime(video.publication_date, what)),
        formatXmlElement("video:family_friendly", formatYesNo(video.family_friendly)),
        restriction &&
          formatXmlElement(
            "video:restriction",
            restriction.countries.join(" "),
            formatXmlAttribute("relationship", restriction.relationship),
          ),
        platform &&
          formatXmlElement(
            "video:platform",
            platform.platforms.join(" "),
            formatXmlAttribute("relationship", platform.relationship),
          ),
        price &&
          formatXmlElement(
            "video:price",
            price.value,
            formatXmlAttribute("currency", price.currency) + formatXmlAttribute("type", price.type),
          ),
        formatXmlElement("video:requires_subscription", formatYesNo(video.requires_subscription)),
        uploader &&
          formatXmlElement(
            "video:uploader",
            uploader.name,
            formatXmlAttribute("info", uploader.info),
          ),
        formatXmlElement("video:live", formatYesNo(video.live)),
        ...[video.tag ?? []].flat().map((tag) => formatXmlElement("video:tag", tag)),
        "</video:video>",
      ].join("");
    }),
    news &&
      [
        "<news:news><news:publication>",
        formatXmlElement("news:name", news.publication.name),
        formatXmlElement("news:language", news.publication.language),
        "</news:publication>",
        formatXmlElement("news:publication_date", formatDatetime(news.publication_date, what)),
        formatXmlElement("news:title", news.title),
        "</news:news>",
      ].join(""),
    "</url>",
  ].join("");
}

/** Writes the XML of a sitemap with Google's extensions. Its URLs are written as they are, so they must be full. */
export function buildSitemap(entries: readonly SitemapEntry[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
    ...entries.map(formatEntryXml),
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * Serves `/sitemap.xml` with every page known ahead, except those with `noindex`. A sitemap lists full URLs, so it
 * needs `site.baseUrl`.
 */
export function sitemapPlugin<C extends AppShape = AppShape>({
  path = SITEMAP_PATH,
  filter,
  getEntry,
  additionalEntries = [],
}: SitemapOptions<NoInfer<C>> = {}): Plugin<C> {
  return {
    name: "sitemap",
    routes({ createApi }) {
      if (!this.site.baseUrl) return;

      createApi({
        path,
        render: this.getContentRender(),
        GET: async () => {
          // A page with `noindex`, like one shown in the fallback language or a not found page, is left out.
          const listed = await collectListedPages(this, { routes: true, keep: filter });
          const urls = new Set(listed.map(({ env }) => env.path));

          const entries = await Promise.all(
            listed.map(async ({ env }) => {
              const entry: SitemapEntry = { loc: env.path };

              if (env.page) entry.lastmod = await this.getPageLastModified(env.page);

              const translations = env.route
                ? this.getPageAlternates(env.route, env.path)
                : this.getPageAlternates(env.page!);

              // The translations match the links of the page's head, without the pages left out.
              const kept = translations.filter((each) => urls.has(each.url));
              let alternates: SitemapEntry["alternates"];

              if (kept.length >= 2) {
                const fallback =
                  kept.find((each) => each.lang === this.defaultLanguage) ?? kept[0]!;

                alternates = [
                  ...kept.map(({ lang, url }) => ({
                    hreflang: this.getSite(lang).lang,
                    href: url,
                  })),
                  { hreflang: "x-default", href: fallback.url },
                ];
              }

              entry.alternates = alternates;
              return getEntry ? getEntry.call(this, entry, env) : entry;
            }),
          );

          const additional =
            typeof additionalEntries === "function"
              ? await additionalEntries.call(this)
              : additionalEntries;
          entries.push(...additional);

          // With `hideLocale: "always"`, the pages of every language share one URL, which is listed once.
          const byUrl = new Map<string, SitemapEntry>();

          const resolveUrl = (value: string) => toFullUrl(this, value);

          for (const each of entries) {
            const loc = resolveUrl(each.loc);
            if (byUrl.has(loc)) continue;

            // The full URLs of the entry.
            const alternates = each.alternates?.map((own) => ({
              ...own,
              href: resolveUrl(own.href),
            }));
            const entry: SitemapEntry = {
              ...each,
              loc,
              // With `hideLocale: "always"`, the languages share one URL, so a page has no alternate URL.
              alternates:
                alternates && new Set(alternates.map(({ href }) => href)).size > 1
                  ? alternates
                  : undefined,
              images: each.images?.map((image) => ({ ...image, loc: resolveUrl(image.loc) })),
              videos: each.videos?.map(({ player_loc: player, ...video }) => ({
                ...video,
                thumbnail_loc: resolveUrl(video.thumbnail_loc),
                content_loc: video.content_loc && resolveUrl(video.content_loc),
                player_loc:
                  typeof player === "object"
                    ? { ...player, loc: resolveUrl(player.loc) }
                    : player && resolveUrl(player),
              })),
            };

            byUrl.set(loc, entry);
          }

          return new Response(buildSitemap([...byUrl.values()]), {
            headers: { "Content-Type": "application/xml; charset=utf-8" },
          });
        },
      });
    },
    build() {
      warnWithoutBaseUrl(this, `No ${path}: a sitemap lists full URLs`);
    },
  };
}
