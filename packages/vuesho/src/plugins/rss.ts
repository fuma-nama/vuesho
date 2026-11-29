import type { Context } from "../site/context";
import type { AppShape, LangEnv, PageEnv, Plugin } from "../site/plugin";
import type { Awaitable } from "../site/types";
import { escapeUTF8 } from "entities/escape";
import { encodePath } from "../routes/paths";
import { toDate } from "../site/error";
import { createCache } from "../site/cache";
import {
  toFullUrl,
  collectListedPages,
  localizeFile,
  warnWithoutBaseUrl,
  formatXmlElement,
} from "./site-files";

/**
 * An `<item>` of an RSS feed. Its URLs are full URLs, or paths of the site, which get the base path and `site.baseUrl`.
 *
 * @see https://www.rssboard.org/rss-specification#hrelementsOfLtitemgt
 */
export interface RSSItem {
  title: string;
  link: string;
  description?: string;
  /** The full content as HTML, written as `content:encoded`. */
  content?: string;
  /** When the item was published. */
  pubDate?: Date | string;
  /** A unique id of the item. @defaultValue `link` */
  guid?: string;
  /** The email address of the author. */
  author?: string;
  categories?: string[];
}

/**
 * The `<channel>` of an RSS feed, with its items.
 *
 * @see https://www.rssboard.org/rss-specification#requiredChannelElements
 */
export interface RSSChannel {
  title: string;
  /** The site the feed belongs to. */
  link: string;
  description: string;
  /** A language tag, like `en`. */
  language?: string;
  /** The URL of the feed itself. */
  selfUrl?: string;
  /** An image of the channel, like a logo. */
  image?: string;
  copyright?: string;
  items: RSSItem[];
}

export interface RSSOptions<C extends AppShape = AppShape> {
  /** The default language's feed. Other languages' feeds are under their prefixes. @defaultValue "/rss.xml" */
  path?: string;
  /** How many of the newest items a feed lists. @defaultValue 20 */
  limit?: number;
  /** Leaves out a page when it returns `false`. A feed lists content pages, so `env.page` is set. */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * Fields for a feed's channel, over the defaults: the site's name and description in the language, its home page, and
   * its language tag.
   */
  channel?:
    | Partial<Omit<RSSChannel, "items">>
    | ((this: Context<C>, env: LangEnv<C>) => Awaitable<Partial<Omit<RSSChannel, "items">>>);
  /**
   * Gives a page's item in a feed. It receives the default item, with the page data's title and description, the URL
   * and the date.
   */
  getItem?: (
    this: Context<C>,
    item: RSSItem,
    env: LangEnv<C> & { page: C["page"] },
  ) => Awaitable<RSSItem>;
  /** Items for other URLs, added to every feed. A function gives the items for the feed of `lang`. */
  additionalItems?: RSSItem[] | ((this: Context<C>, env: LangEnv<C>) => Awaitable<RSSItem[]>);
}

const toTime = (item: RSSItem) =>
  item.pubDate === undefined
    ? -Infinity
    : toDate(item.pubDate, `The RSS item of ${item.link}`).getTime();

/** The XML of an item, whose time `toTime()` gave. */
function formatItemXml(item: RSSItem, time: number): string {
  const guid = item.guid ?? item.link;
  const permaLink = guid === item.link ? "" : ' isPermaLink="false"';

  // A `]]>` inside the content would end the CDATA section, so it is split across two sections.
  const content =
    item.content === undefined
      ? ""
      : `<content:encoded><![CDATA[${item.content.replaceAll("]]>", "]]]]><![CDATA[>")}]]></content:encoded>`;

  const pubDate =
    item.pubDate === undefined ? "" : formatXmlElement("pubDate", new Date(time).toUTCString());

  return [
    "<item>",
    formatXmlElement("title", item.title),
    formatXmlElement("link", item.link),
    `<guid${permaLink}>${escapeUTF8(guid)}</guid>`,
    formatXmlElement("description", item.description),
    content,
    pubDate,
    formatXmlElement("author", item.author),
    ...(item.categories ?? []).map((category) => formatXmlElement("category", category)),
    "</item>",
  ].join("");
}

/** Writes the XML of an RSS 2.0 feed. Its URLs are written as they are, so they must be full URLs. */
export function buildRSS(channel: RSSChannel): string {
  // The time of each item, read once for its date and for the date of the feed.
  const times = channel.items.map(toTime);
  let latest = -Infinity;
  for (const time of times) latest = Math.max(latest, time);

  const lastBuildDate = Number.isFinite(latest)
    ? formatXmlElement("lastBuildDate", new Date(latest).toUTCString())
    : "";

  const selfLink =
    channel.selfUrl === undefined
      ? ""
      : `<atom:link href="${escapeUTF8(channel.selfUrl)}" rel="self" type="application/rss+xml"/>`;

  const image =
    channel.image === undefined
      ? ""
      : `<image>${formatXmlElement("url", channel.image)}${formatXmlElement("title", channel.title)}${formatXmlElement("link", channel.link)}</image>`;

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    "<channel>",
    formatXmlElement("title", channel.title),
    formatXmlElement("link", channel.link),
    formatXmlElement("description", channel.description),
    formatXmlElement("language", channel.language),
    formatXmlElement("copyright", channel.copyright),
    lastBuildDate,
    selfLink,
    image,
    ...channel.items.map((item, i) => formatItemXml(item, times[i]!)),
    "</channel>",
    "</rss>",
  ]
    .filter(Boolean)
    .join("\n")
    .concat("\n");
}

/**
 * Serves `/rss.xml`, a feed of the newest content pages, with one feed per language under its prefix. A feed lists
 * full URLs, so it needs `site.baseUrl`.
 */
export function rssPlugin<C extends AppShape = AppShape>({
  path = "/rss.xml",
  limit = 20,
  filter,
  channel,
  getItem,
  additionalItems = [],
}: RSSOptions<NoInfer<C>> = {}): Plugin<C> {
  // The channel of each language, made once per content, since the head of every page reads its title, and again after
  // a failed call of `channel`, like one that fetches.
  const channels = createCache<Promise<Omit<RSSChannel, "items">>>();
  const getChannel = (ctx: Context<C>, lang: C["lang"]) =>
    channels([ctx.getLoader(), lang], async (): Promise<Omit<RSSChannel, "items">> => {
      const site = ctx.getSite(lang);
      const own = typeof channel === "function" ? await channel.call(ctx, { lang }) : channel;
      const title = own?.title ?? site.name ?? new URL(ctx.site.baseUrl!).host;

      return {
        ...own,
        title,
        description: own?.description ?? site.description ?? title,
        link: toFullUrl(ctx, own?.link ?? ctx.localizePath(lang, "/")),
        language: own?.language ?? site.lang,
        selfUrl: toFullUrl(ctx, own?.selfUrl ?? localizeFile(ctx, lang, path)),
        image: own?.image && toFullUrl(ctx, own.image),
      };
    });

  return {
    name: "rss",
    routes({ createApi }) {
      if (!this.site.baseUrl) return;

      const render = this.getContentRender();

      for (const lang of this.languages) {
        createApi({
          path: localizeFile(this, lang, path),
          render,
          GET: async () => {
            const listed = await collectListedPages(this, {
              lang,
              keep: filter,
              read: async ({ page }) =>
                (await this.getPageCreatedAt(page!)) ?? this.getPageLastModified(page!),
            });

            // A page without a date is no news.
            const pending: Promise<RSSItem>[] = [];

            for (const { env, pageData, read: date } of listed) {
              if (!date) continue;

              const item: RSSItem = {
                title: pageData.title ?? env.path,
                link: env.path,
                description: pageData.description,
                pubDate: date,
              };

              const own = getItem ? getItem.call(this, item, { page: env.page!, lang }) : item;
              pending.push(Promise.resolve(own));
            }

            const items = await Promise.all(pending);
            const additional =
              typeof additionalItems === "function"
                ? await additionalItems.call(this, { lang })
                : additionalItems;
            items.push(...additional);

            // Newest first. The sort is stable, so on the same date the pages come before the additional items.
            const byDate = items.map((item) => ({ item, time: toTime(item) }));
            byDate.sort((a, b) => {
              if (a.time === b.time) return 0;
              return b.time > a.time ? 1 : -1;
            });

            const sorted = byDate
              .slice(0, limit)
              .map(({ item }) => ({ ...item, link: toFullUrl(this, item.link) }));

            const own = await getChannel(this, lang);
            const xml = buildRSS({ ...own, items: sorted });
            return new Response(xml, {
              headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
            });
          },
        });
      }
    },
    async head({ lang }) {
      if (!this.site.baseUrl) return;

      const { title } = await getChannel(this, lang);
      return [
        {
          tag: "link",
          attrs: {
            rel: "alternate",
            type: "application/rss+xml",
            title,
            href: encodePath(localizeFile(this, lang, path)),
          },
        },
      ];
    },
    build() {
      warnWithoutBaseUrl(this, `No ${path}: an RSS feed lists full URLs`);
    },
  };
}
