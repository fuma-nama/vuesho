import { getCookie } from "h3";
import type { SiteI18n } from "../pages/app-data";
import type { Context } from "../site/context";
import { VueshoError } from "../site/error";
import type { AnyPlugin } from "../site/plugin";
import type { LanguageConfig, SiteConfig } from "../site/types";
import { packs as uiPacks, type Translations } from "../ui/.translations";
import type { I18nConfig } from "./index";
import { getOwnUiTexts, type OwnUiKey } from "./own-ui-texts";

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

export function detectReaderLanguage(ctx: Context, request: Request): string {
  const own = getCookie({ req: request }, ctx.i18n?.cookieName ?? LANGUAGE_COOKIE);
  if (own !== undefined && ctx.languages.includes(own)) return own;

  const header = request.headers.get("Accept-Language") ?? "";
  return negotiateLanguage(header, listTags(ctx), ctx.defaultLanguage);
}

export function findLanguageRedirect(ctx: Context, path: string, header = ""): string | undefined {
  const { i18n } = ctx;
  if (!i18n) return;

  const redirectTo = (lang: string, pathname: string) => {
    const other = pathname === "/" ? ctx.getHomeUrl(lang) : ctx.localizePath(lang, pathname);
    return other !== path && ctx.getPageRender(other) !== undefined ? other : undefined;
  };

  const segments = path.split("/");
  const first = segments[1] ?? "";
  if (i18n.languages.includes(first)) return redirectTo(first, `/${segments.slice(2).join("/")}`);

  if ((i18n.hideLocale ?? "never") !== "never") return;

  const preferred = negotiateLanguage(header, listTags(ctx), ctx.defaultLanguage);
  for (const lang of new Set([preferred, ctx.defaultLanguage])) {
    const other = redirectTo(lang, path);
    if (other) return other;
  }
}

// The redirect page of a static output embeds the source of this function, so it reads nothing outside its arguments.
export function negotiateLanguage<T>(
  header: string,
  choices: readonly (readonly [tag: string, value: T])[],
  fallback: T,
): T {
  const ranges: { tag: string; subtags: number; quality: number }[] = [];
  for (const item of header.split(",")) {
    const [range = "", ...params] = item.split(";");
    const tag = range.trim().toLowerCase();
    let quality = 1;
    for (const param of params) {
      const [name = "", value = ""] = param.split("=");
      if (name.trim().toLowerCase() === "q") quality = Number.parseFloat(value);
    }

    if (tag && quality >= 0 && quality <= 1) {
      ranges.push({ tag, subtags: tag.split("-").length, quality });
    }
  }

  const isPrefix = (prefix: string, tag: string) =>
    tag.startsWith(prefix) && (tag.length === prefix.length || tag[prefix.length] === "-");

  let result = fallback;
  let best: { quality: number; order: number; distance: number } | undefined;

  for (const [own, value] of choices) {
    const tag = own.toLowerCase();
    const subtags = tag.split("-").length;
    let match: typeof best;

    for (let order = 0; order < ranges.length; order++) {
      const range = ranges[order]!;
      let distance: number;
      if (range.tag === "*") distance = Infinity;
      else if (isPrefix(range.tag, tag) || isPrefix(tag, range.tag)) {
        distance = Math.abs(range.subtags - subtags);
      } else continue;

      if (
        !match ||
        distance < match.distance ||
        (distance === match.distance && range.quality > match.quality)
      ) {
        match = { quality: range.quality, order, distance };
      }
    }

    if (!match || match.quality === 0) continue;
    if (
      !best ||
      match.quality > best.quality ||
      (match.quality === best.quality &&
        (match.order < best.order ||
          (match.order === best.order && match.distance < best.distance)))
    ) {
      best = match;
      result = value;
    }
  }

  return result;
}

/** The texts of a language, by key. */
export type Texts<K extends string> = Partial<Record<K, string>>;
/** The texts of a language, or a function that loads them when a site has the language. */
export type Pack<K extends string> = Texts<K> | (() => Promise<Texts<K>>);
export type UIKey = keyof Translations | OwnUiKey;

export function getUiTranslations(): Record<string, () => Promise<Texts<UIKey>>> {
  const out: Record<string, () => Promise<Texts<UIKey>>> = {};

  for (const [tag, load] of Object.entries(uiPacks)) {
    out[tag] = async () => ({ ...(await load()), ...getOwnUiTexts(tag) });
  }

  return out;
}

export async function mergeTranslations(
  languages: readonly { lang: string; tag: string }[],
  plugins: readonly AnyPlugin[],
  own: (lang: string) => Texts<string> | undefined,
): Promise<Record<string, Readonly<Record<string, string>>>> {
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
      if (key === undefined) continue;

      const pack = layer[key];
      assign(typeof pack === "function" ? await pack() : pack);
    }

    assign(own(lang));
    out[lang] = Object.freeze(texts);
  }

  return out;
}

// The lookup of RFC 4647 (https://www.rfc-editor.org/rfc/rfc4647#section-3.4).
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
