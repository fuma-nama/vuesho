import type { I18nConfig } from "vuesho/i18n";
import type { MintlifyDocsJson, MintlifyLanguage } from "./docs-json";
import { VueshoError } from "vuesho/config";

/** The names of the languages of Mintlify, by their codes, from `@fumapress/mintlify`. */
const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  cn: "Chinese",
  zh: "Chinese",
  "zh-Hans": "Chinese (Simplified)",
  "zh-Hant": "Chinese (Traditional)",
  ja: "Japanese",
  jp: "Japanese",
  "ja-jp": "Japanese",
  fr: "French",
  "fr-ca": "French (Canada)",
  "fr-CA": "French (Canada)",
  de: "German",
  es: "Spanish",
  ko: "Korean",
  pt: "Portuguese",
  "pt-BR": "Portuguese (Brazil)",
  it: "Italian",
  ru: "Russian",
  ar: "Arabic",
  hi: "Hindi",
  tr: "Turkish",
  nl: "Dutch",
  sv: "Swedish",
  no: "Norwegian",
  da: "Danish",
  pl: "Polish",
  uk: "Ukrainian",
  vi: "Vietnamese",
};

export interface MintlifyI18nOptions {
  /** The site language for each `docs.json` language, by Mintlify code, like `{ cn: "zh" }`. */
  localeMap?: Record<string, string>;
  /** The default language's Mintlify code, instead of the one `docs.json` marks `default`, or else its first. */
  defaultLanguage?: string;
}

/** The languages of `navigation.languages` of `docs.json`. */
export function getMintlifyLanguages(docs: MintlifyDocsJson): MintlifyLanguage[] {
  return docs.navigation.languages ?? docs.navigation.global?.languages ?? [];
}

interface MintlifyI18n {
  /** The `i18n` of `createSite()`, without `navigation.languages`. */
  i18n?: I18nConfig<string>;
  /** The name of each language of the site, for `site.languages` of `.config()`. */
  languages?: Record<string, { label: string }>;
  /** The language of `docs.json` of a language of the site, or else its default language. */
  languageOf(lang: string | undefined): MintlifyLanguage | undefined;
}

/** The languages of the site, from `navigation.languages` of `docs.json`. */
export function createMintlifyI18n(
  docs: MintlifyDocsJson,
  { localeMap = {}, defaultLanguage }: MintlifyI18nOptions,
): MintlifyI18n {
  const entries = getMintlifyLanguages(docs);
  if (entries.length === 0) return { languageOf: () => undefined };

  const toSiteLang = (entry: MintlifyLanguage) => localeMap[entry.language] ?? entry.language;
  const bySiteLang = new Map<string, MintlifyLanguage>();
  const languages: Record<string, { label: string }> = {};
  for (const entry of entries) {
    bySiteLang.set(toSiteLang(entry), entry);
    const label = LANGUAGE_LABELS[entry.language];
    if (label) languages[toSiteLang(entry)] = { label };
  }

  const marked = entries.find((entry) => entry.default) ?? entries[0]!;
  const code = defaultLanguage ?? marked.language;
  const fallback = entries.find((entry) => entry.language === code);
  if (!fallback) {
    throw new VueshoError(
      `The \`defaultLanguage\` "${code}" of \`createMintlify()\` is no language of \`navigation.languages\` in docs.json: give one of ${entries.map((entry) => `"${entry.language}"`).join(", ")}.`,
    );
  }

  return {
    i18n: { languages: [...bySiteLang.keys()], defaultLanguage: toSiteLang(fallback) },
    languages,
    languageOf(lang) {
      const language = lang === undefined ? undefined : bySiteLang.get(lang);
      return language ?? fallback;
    },
  };
}
