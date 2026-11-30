import { getCookie } from "h3";
import type { SiteI18n } from "../pages/app-data";
import type { Context } from "../site/context";
import { VueshoError } from "../site/error";
import type { AnyPlugin } from "../site/plugin";
import type { LanguageConfig, SiteConfig } from "../site/types";
import type { Translations } from "../ui/.translations";
import type { I18nConfig } from "./index";
import { FOOTNOTE_KEYS } from "./locale";
import uiPacks from "./ui-packs.json";

// The name the middleware of Fumadocs gives the cookie (`i18n/middleware.ts`).
export const LANGUAGE_COOKIE = "FD_LOCALE";

export interface SiteOfLanguage {
  name?: string;
  description?: string;
  /** The language tag. */
  lang: string;
  label?: string;
  link?: string;
  dir: "ltr" | "rtl";
}

export function resolveLanguages(site: SiteConfig, i18n: I18nConfig | undefined) {
  const defaultLanguage = i18n?.defaultLanguage ?? site.lang ?? "en";
  const languages: readonly string[] = i18n?.languages ?? [defaultLanguage];
  const configs: Partial<Record<string, LanguageConfig>> = site.languages ?? {};
  const sites = new Map<string, SiteOfLanguage>();

  for (const lang of languages) {
    const {
      label,
      link,
      name = site.name,
      description = site.description,
      ...own
    } = configs[lang] ?? {};

    // The tag of the language: its own, or with i18n its key, or the site's `lang`.
    const tag = own.lang ?? (i18n ? lang : (site.lang ?? lang));

    let locale: Intl.Locale;
    try {
      locale = new Intl.Locale(tag);
    } catch {
      throw new VueshoError(
        tag === lang
          ? `The language "${lang}" is not a language tag, which \`<html lang>\` and \`hreflang\` take: give it one in \`site.languages\`, like \`{ "${lang}": { lang: "en-US" } }\`.`
          : `The language tag of "${lang}" is "${tag}", which is not one: write one like "en-US" or "zh-CN".`,
      );
    }

    // TypeScript's `es2023` lib has no `getTextInfo()`, which Node 24 has.
    const { direction } = (
      locale as Intl.Locale & { getTextInfo(): { direction?: string } }
    ).getTextInfo();

    sites.set(lang, {
      name,
      description,
      lang: tag,
      label,
      link,
      dir: direction === "rtl" ? "rtl" : "ltr",
    });
  }

  // A key that isn't a language of the site is an external language, on another site, which only the language switch
  // lists.
  const externalLanguages: ExternalLanguage[] = [];
  for (const [key, config] of Object.entries(configs)) {
    if (languages.includes(key) || config === undefined) continue;

    if (config.link === undefined) {
      const fix = i18n
        ? "or add it to `languages` of `defineI18n()` to have pages in it"
        : `or, for the site's own language, write it under "${defaultLanguage}"`;
      throw new VueshoError(
        `The language "${key}" of \`site.languages\` isn't a language of the site: give it a \`link\` to the site in that language, which the language switch lists, ${fix}.`,
      );
    }

    const fields = (["lang", "name", "description"] as const).filter(
      (field) => config[field] !== undefined,
    );
    if (fields.length > 0) {
      throw new VueshoError(
        `The language "${key}" of \`site.languages\` is external, so only its \`label\` and \`link\` apply: remove \`${fields.join("`, `")}\`.`,
      );
    }

    externalLanguages.push({ locale: key, name: config.label ?? key, link: config.link });
  }

  return {
    i18n,
    languages,
    defaultLanguage,
    externalLanguages,
    findSite: (lang: string) => sites.get(lang)!,
  };
}

/** An external language: a key of `site.languages` on another site, which the language switch links to. */
export interface ExternalLanguage {
  locale: string;
  name: string;
  link: string;
}

const listTags = (ctx: Context) =>
  ctx.languages.map((lang) => [ctx.getSite(lang).lang, lang] as const);

// The language of a request with `hideLocale: "always"`: its cookie, then `Accept-Language`, then the default.
export function detectReaderLanguage(ctx: Context, request: Request): string {
  const own = getCookie({ req: request }, ctx.i18n?.cookieName ?? LANGUAGE_COOKIE);
  if (own !== undefined && ctx.languages.includes(own)) return own;

  const accepted = parseAcceptLanguage(request.headers.get("Accept-Language"));
  return matchPreferredLanguage(accepted, listTags(ctx), ctx.defaultLanguage);
}

// Where a path without a page redirects when another language has the page, by the reader's languages.
export function findLanguageRedirect(
  ctx: Context,
  path: string,
  accepted: readonly string[] = [],
): string | undefined {
  const { i18n } = ctx;
  if (!i18n) return;

  // The page of a pathname in a language, when it is another page that renders.
  const redirectTo = (lang: string, pathname: string) => {
    const other = pathname === "/" ? ctx.getHomeUrl(lang) : ctx.localizePath(lang, pathname);
    return other !== path && ctx.getPageRender(other) !== undefined ? other : undefined;
  };

  const segments = path.split("/");
  const first = segments[1] ?? "";
  if (i18n.languages.includes(first)) return redirectTo(first, `/${segments.slice(2).join("/")}`);

  // A path without a prefix is of the default language with "default-locale", and with "always" the server gave it the
  // reader's prefix before.
  if ((i18n.hideLocale ?? "never") !== "never") return;

  const preferred = matchPreferredLanguage(accepted, listTags(ctx), ctx.defaultLanguage);
  for (const lang of new Set([preferred, ctx.defaultLanguage])) {
    const other = redirectTo(lang, path);
    if (other) return other;
  }
}

export function parseAcceptLanguage(header: string | null): string[] {
  const tags: { tag: string; quality: number }[] = [];

  for (const part of header?.split(",") ?? []) {
    const [tag, ...params] = part.split(";").map((each) => each.trim());

    // A weight that isn't a number counts as 1, as Fumadocs reads it (`utils/accept-language.ts`).
    const weight = params.find((param) => /^q=/i.test(param))?.slice(2);
    const q = Number.parseFloat(weight ?? "");
    const quality = Number.isNaN(q) ? 1 : q;
    if (tag && quality > 0) tags.push({ tag, quality });
  }

  return tags.sort((a, b) => b.quality - a.quality).map(({ tag }) => tag);
}

// A tag matches an equal tag first, then one that is its base or extends it, so `zh-TW` never matches `zh-CN`. The
// redirect page of a static output embeds the source of this function, so it reads nothing outside its arguments.
export function matchPreferredLanguage<T>(
  preferred: readonly string[],
  choices: readonly (readonly [tag: string, value: T])[],
  fallback: T,
): T {
  for (const each of preferred) {
    const tag = each.toLowerCase();
    if (tag === "*") break;

    const equal = choices.find(([other]) => other.toLowerCase() === tag);
    const match =
      equal ??
      choices.find(
        ([other]) =>
          other.toLowerCase().startsWith(`${tag}-`) || tag.startsWith(`${other.toLowerCase()}-`),
      );
    if (match) return match[1];
  }

  return fallback;
}

/** The texts of a language, by key. */
export type Texts<K extends string> = Partial<Record<K, string>>;
type FootnoteKey = (typeof FOOTNOTE_KEYS)[keyof typeof FOOTNOTE_KEYS];
export type UIKey = keyof Translations | FootnoteKey;

// Fumadocs has no texts for footnotes, so Vuesho translates them for the languages of the packs of the UI. Typed, so a
// pack of the UI without them fails to compile.
const FOOTNOTE_PACKS: Record<keyof typeof uiPacks, Record<FootnoteKey, string>> = {
  ja: { [FOOTNOTE_KEYS.heading]: "脚注", [FOOTNOTE_KEYS.backReference]: "参照 {reference} に戻る" },
  "zh-CN": {
    [FOOTNOTE_KEYS.heading]: "脚注",
    [FOOTNOTE_KEYS.backReference]: "返回引用 {reference}",
  },
  "zh-TW": {
    [FOOTNOTE_KEYS.heading]: "註腳",
    [FOOTNOTE_KEYS.backReference]: "返回引用 {reference}",
  },
};

// Typed, so a pack that misses a key of the UI fails to compile until `scripts/gen-language.ts` runs again.
const UI_PACKS: Record<string, Record<keyof Translations, string>> = uiPacks;

let packs: Record<string, Texts<UIKey>> | undefined;

export function getUiTranslations(): Record<string, Texts<UIKey>> {
  packs ??= Object.fromEntries(
    Object.entries(UI_PACKS).map(([tag, own]) => [
      tag,
      { ...own, ...FOOTNOTE_PACKS[tag as keyof typeof FOOTNOTE_PACKS] },
    ]),
  );

  return packs;
}

// The texts of each language: the packs of its tag, of the UI then of each plugin, where a later one wins, under the
// site's own texts.
export function mergeTranslations(
  languages: readonly { lang: string; tag: string }[],
  plugins: readonly AnyPlugin[],
  own: (lang: string) => Texts<string> | undefined,
): Record<string, Readonly<Record<string, string>>> {
  const layers = [getUiTranslations(), ...plugins.map((plugin) => plugin.translations ?? {})];
  const out: Record<string, Readonly<Record<string, string>>> = {};

  for (const { lang, tag } of languages) {
    const lookup = listLookupKeys(Intl.getCanonicalLocales(tag)[0] ?? tag);
    const texts: Record<string, string> = {};
    const assign = (pack: Readonly<Record<string, string | undefined>> | undefined) => {
      for (const [key, text] of Object.entries(pack ?? {})) {
        if (text !== undefined) texts[key] = text;
      }
    };

    for (const layer of layers) {
      const key = lookup.find((each) => Object.hasOwn(layer, each));
      if (key !== undefined) assign(layer[key]);
    }

    assign(own(lang));
    out[lang] = Object.freeze(texts);
  }

  return out;
}

/**
 * The keys of a pack that the lookup of RFC 4647 tries for a tag: the whole tag, then each shorter prefix, skipping a
 * prefix that ends with a single-letter subtag, then `*` (https://www.rfc-editor.org/rfc/rfc4647#section-3.4).
 */
function listLookupKeys(tag: string): string[] {
  const subtags = tag.split("-");
  const keys = [tag];

  for (let end = subtags.length - 1; end > 0; end--) {
    if (subtags[end - 1]!.length > 1) keys.push(subtags.slice(0, end).join("-"));
  }

  keys.push("*");
  return keys;
}

export function createSiteI18n(
  ctx: Context,
  lang: string,
  externalLanguages: readonly ExternalLanguage[],
): SiteI18n | undefined {
  const own = ctx.translations[lang];
  const translations = own && Object.keys(own).length > 0 ? own : undefined;
  const { i18n, languages } = ctx;
  if (!i18n && externalLanguages.length === 0) return translations && { translations };

  return {
    locale: lang,
    defaultLanguage: ctx.defaultLanguage,
    // A site without `i18n` has one language, whose paths have no prefix, and a language switch for those of other
    // sites.
    hideLocale: i18n ? (i18n.hideLocale ?? "never") : "default-locale",
    languages: [...languages],
    locales: [
      ...languages.map((locale) => {
        const { label, link } = ctx.getSite(locale);
        return { locale, name: label, ...(link !== undefined && { link }) };
      }),
      ...externalLanguages,
    ],
    translations,
  };
}
