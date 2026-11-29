/** The languages of a site, the option `i18n` of `createSite()`. */
export interface I18nConfig<Languages extends string = string> {
  /** The site's languages. */
  languages: Languages[];
  /** The language of a file or URL without one, and for a reader whose languages the site lacks. */
  defaultLanguage: NoInfer<Languages>;
  /** The languages without a prefix in their URLs: none, the default one, or all. @defaultValue "never" */
  hideLocale?: "always" | "default-locale" | "never";
  /** How a file names its language: `page.cn.md`, `cn/page.md`, or not at all. @defaultValue "dot" */
  parser?: "dot" | "dir" | "none";
  /** The language a page without a translation shows, or `null` for none. @defaultValue the default language */
  fallbackLanguage?: NoInfer<Languages> | null;
  /** The cookie that stores the reader's language, with `hideLocale: "always"`. @defaultValue "FD_LOCALE" */
  cookieName?: string;
}

/** Defines the languages of a site. */
export function defineI18n<const Languages extends string>(
  config: I18nConfig<Languages>,
): I18nConfig<Languages> {
  return config;
}
