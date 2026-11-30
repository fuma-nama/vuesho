import { normalizeUrlPath, toReservedPath } from "../routes/paths";
import type { ColorModeOptions } from "../site/color-mode";
import type { LayoutProps, NavOptions, RootProps } from "../site/plugin";
import type { SerializedPageTree, SiteConfig } from "../site/types";

// What the server sends the app: the data of a site in a language, and that of each page, at reserved paths.

const PAGE_DATA = toReservedPath("/pages");
export const PAGE_DATA_ROUTE = `${PAGE_DATA}/[...path]` as const;

export const toPageDataPath = (url: string) => `${PAGE_DATA}${url === "/" ? "/index" : url}.json`;

export const toPageDataParam = (url: string) =>
  toPageDataPath(url)
    .slice(PAGE_DATA.length + 1)
    .split("/");

export function parsePageDataParam(segments: string[]): string | undefined {
  const match = /^(.*)\.json$/.exec(segments.join("/"));
  if (match) return match[1] === "index" ? "/" : `/${match[1]}`;
}

// The patterns of route rules, in the syntax of rou3, that match the data of the pages a pattern matches: `/a/**` gives
// `/_vuesho/pages/a/**` and the data of `/a`, and `/a/b` gives `/_vuesho/pages/a/b.json`.
export function toPageDataPatterns(pattern: string): string[] {
  if (pattern.startsWith(toReservedPath("/"))) return [];
  const rest = /\/\*\*(?::\w+)?$/.exec(pattern);
  if (rest) {
    const parent = pattern.slice(0, rest.index);
    return parent ? [PAGE_DATA + pattern, toPageDataPath(parent)] : [PAGE_DATA + pattern];
  }

  // A param or a glob of the last segment matches the extension of the data too.
  const last = pattern.slice(pattern.lastIndexOf("/") + 1);
  return [/[*:]/.test(last) ? PAGE_DATA + pattern : toPageDataPath(normalizeUrlPath(pattern))];
}

export const toSiteDataPath = (lang: string) => toReservedPath(`/site/${lang}.json`);

// The props of the i18n provider of Fumadocs UI.
export type SiteI18n = { translations?: Partial<Record<string, string>> } & (
  | {
      locale: string;
      defaultLanguage: string;
      hideLocale: "always" | "default-locale" | "never";
      /** The languages of the site's pages, whose prefixes its paths have. */
      languages: string[];
      /** The items of the language switch: the site's languages, then the external languages. */
      locales: { locale: string; name: string; link?: string }[];
    }
  | {
      locale?: undefined;
      defaultLanguage?: undefined;
      hideLocale?: undefined;
      languages?: undefined;
      locales?: undefined;
    }
);

// An icon is its HTML, and a title that isn't a text is its HTML in `{ html }`.
export type SerializedLayoutProps = Omit<LayoutProps, "nav"> & {
  nav?: Omit<NavOptions, "title"> & { title?: string | { html: string } };
};

export function mapIcons<P extends Omit<LayoutProps, "nav">>(
  props: P,
  map: <T extends { icon?: unknown }>(item: T, field: string) => T,
): P {
  const out = { ...props };

  if (props.links) {
    out.links = props.links.map((link, i) => {
      const item = map(link, `links[${i}]`);
      if (item.type !== "menu") return item;
      return { ...item, items: item.items.map((each, j) => map(each, `links[${i}].items[${j}]`)) };
    });
  }

  if (props.tabs) out.tabs = props.tabs.map((tab, i) => map(tab, `tabs[${i}]`));

  return out;
}

export interface SiteData {
  layoutProps: SerializedLayoutProps;
  rootProps: RootProps;
  site: Pick<SiteConfig, "name" | "description">;
  tree: SerializedPageTree;
  i18n?: SiteI18n;
  dir: "ltr" | "rtl";
  colorMode: Required<ColorModeOptions>;
  notFound: string;
}

/** The key of the SSR context under which `useBuildError()` collects the errors of a page. */
export const BUILD_ERRORS = "vuesho:buildErrors";

/** The ids of the element of the app in the document, and of the script of its payload. */
export const DOCUMENT = { root: "app", payload: "__VUESHO__" } as const;

/** What the app shows at a URL in place of its page: the not found page, or the page of an error. */
export type Fallback = "not-found" | "error";

/** What the document sends the app with the page, as JSON. */
export interface DocumentPayload {
  /** The key of the language the server rendered, even on the not found page. `<html lang>` has its language tag. */
  lang: string;
  /** The values of the data routes the page read, by path. */
  loaded: Record<string, unknown>;
  /** The shared data routes the page read, which the app reads before it hydrates, rather than the document sending them. */
  shared: string[];
  /** The data routes the page read without a value, which the app doesn't request again. */
  missing: string[];
  /**
   * Whether this is the not found page, which a static host serves at any URL without a file, or the page of an error.
   */
  fallback?: Fallback;
}
