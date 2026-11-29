import { lookup, REGEX_VAR, type TranslationValues } from "../ui/translate/context";
import type { SiteI18n } from "../pages/app-data";
import { normalizeUrlPath } from "../routes/paths";
import type { I18nConfig } from "./index";

export type LocaleRules = Pick<I18nConfig, "languages" | "defaultLanguage" | "hideLocale">;

export function localizePath(i18n: LocaleRules | undefined, lang: string, path: string): string {
  if (!i18n || (i18n.hideLocale === "default-locale" && lang === i18n.defaultLanguage)) return path;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

// The language is `undefined` for a path that needs a prefix and has none.
export function parseLocale(i18n: LocaleRules, path: string): { lang?: string; pathname: string } {
  // The first segment, after the leading `/`, and the rest of the path from the `/` after it.
  const end = path.indexOf("/", 1);
  const first = end === -1 ? path.slice(1) : path.slice(1, end);
  const hidden = i18n.hideLocale === "default-locale" ? i18n.defaultLanguage : undefined;

  if (first !== hidden && i18n.languages.includes(first)) {
    return { lang: first, pathname: end === -1 ? "/" : path.slice(end) };
  }

  return { lang: hidden, pathname: path };
}

// With `hideLocale: "always"`, the path of a page keeps its prefix while its URL has none, so one URL shows the page in
// every language. These convert between the two in a document of `lang`, where a URL with another prefix keeps it.
export function toPagePath(i18n: LocaleRules | undefined, url: string, lang: string): string {
  if (i18n?.hideLocale !== "always" || parseLocale(i18n, url).lang !== undefined) return url;
  return localizePath(i18n, lang, url);
}

export function toPageUrl(i18n: LocaleRules | undefined, path: string, lang?: string): string {
  if (i18n?.hideLocale !== "always") return path;

  // A path in the language of the document, or in any with no document language, loses its prefix.
  const own = parseLocale(i18n, path);
  const sameLanguage = own.lang !== undefined && (lang === undefined || own.lang === lang);
  return sameLanguage ? own.pathname : path;
}

/** How the paths of the site name their language, from the data the app has of it. A site without `i18n` has none. */
export const toLocaleRules = ({ i18n }: { i18n?: SiteI18n }): LocaleRules | undefined =>
  i18n?.locales && {
    languages: i18n.locales.map(({ locale }) => locale),
    defaultLanguage: i18n.defaultLanguage,
    hideLocale: i18n.hideLocale,
  };

/** Where the language switch of the app goes for `lang` from a page: the language's `link`, or the page in `lang`. */
export function resolveLanguageLink(
  app: { site: { i18n?: SiteI18n } },
  lang: string,
  pathname: string,
) {
  const rules = toLocaleRules(app.site);
  const link = app.site.i18n?.locales?.find((item) => item.locale === lang)?.link;
  if (link !== undefined || !rules) return link ?? pathname;

  return localizePath(rules, lang, parseLocale(rules, normalizeUrlPath(pathname)).pathname);
}

/** The language of a path in the app, which is the language of the document for a site without `i18n`. */
export function resolveLanguage(
  app: { site: { i18n?: SiteI18n }; lang: string },
  pathname: string,
) {
  const rules = toLocaleRules(app.site);
  if (!rules) return app.lang;
  return parseLocale(rules, normalizeUrlPath(pathname)).lang ?? rules.defaultLanguage;
}

export interface UiText {
  text: string;
  notes: readonly string[];
}

// The texts Vuesho renders outside the UI port, which `ui.translations` translates with those of the UI.
export const FOOTNOTE_TEXTS = {
  heading: { text: "Footnotes", notes: ["footnotes"] },
  backReference: { text: "Back to reference {reference}", notes: ["footnotes", "aria-label"] },
} as const satisfies Record<string, UiText>;

// The keys `lookup()` of the UI finds these texts under: the text followed by each note in parentheses, which it builds
// inside itself, since the mirrored source exports no function for it. `test/i18n/i18n.test.ts` checks them.
export const FOOTNOTE_KEYS = {
  heading: "Footnotes(footnotes)",
  backReference: "Back to reference {reference}(footnotes)(aria-label)",
} as const;

export function createUiTexts(translations: TranslationValues | undefined) {
  return (text: string, notes: readonly string[], values?: Readonly<Record<string, string>>) =>
    lookup(translations, text, [...notes]).replaceAll(REGEX_VAR, (match, name: string) => {
      if (match[0] === "\\") return match.slice(1);
      return values && Object.hasOwn(values, name) ? values[name]! : match;
    });
}
