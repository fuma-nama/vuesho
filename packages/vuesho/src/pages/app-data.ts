import {
  escapeSitePath,
  normalizeUrlPath,
  toReservedPath,
  unescapeSitePath,
} from "../routes/paths";
import type { ColorModeOptions } from "../site/color-mode";
import type { LayoutProps, NavOptions, RootProps } from "../site/plugin";
import type { SerializedPageTree, SiteConfig } from "../site/types";

const PAGE_DATA = toReservedPath("/pages");
export const PAGE_DATA_ROUTE = `${PAGE_DATA}/[...path]` as const;

export const toPageDataPath = (url: string) => `${PAGE_DATA}${url === "/" ? "/index" : url}.json`;

export const toPageDataParam = (url: string) =>
  toPageDataPath(url)
    .slice(PAGE_DATA.length + 1)
    .split("/")
    .map(unescapeSitePath);

export function parsePageDataParam(segments: string[]): string | undefined {
  const match = /^(.*)\.json$/.exec(segments.map(escapeSitePath).join("/"));
  if (match) return match[1] === "index" ? "/" : `/${match[1]}`;
}

const REST_GLOB = /\/\*\*(?::\w+)?$/;

export function toPageDataPatterns(pattern: string): string[] {
  if (pattern.startsWith(toReservedPath("/"))) return [];
  const restGlob = REST_GLOB.exec(pattern);
  if (restGlob) {
    const parent = pattern.slice(0, restGlob.index);
    return parent ? [PAGE_DATA + pattern, toPageDataPath(parent)] : [PAGE_DATA + pattern];
  }

  const lastSegment = pattern.slice(pattern.lastIndexOf("/") + 1);
  const lastSegmentIsPattern = /[*:]/.test(lastSegment);
  return [lastSegmentIsPattern ? PAGE_DATA + pattern : toPageDataPath(normalizeUrlPath(pattern))];
}

export const toSiteDataPath = (lang: string) => toReservedPath(`/site/${lang}.json`);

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

export const BUILD_ERRORS = "vuesho:buildErrors";

export const DOCUMENT = { root: "app", payload: "__VUESHO__" } as const;

/** What the app shows at a URL in place of its page: the not found page, or the page of an error. */
export type Fallback = "not-found" | "error";

export interface DocumentPayload {
  lang: string;
  loaded: Record<string, unknown>;
  shared: string[];
  missing: string[];
  fallback?: Fallback;
}
