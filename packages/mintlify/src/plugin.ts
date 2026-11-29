import path from "node:path";
import type { AppShape, HeadTag, LayoutProps, PageData, Plugin } from "vuesho/config";
import type { I18nConfig } from "vuesho/i18n";
import { readMintlifyDocs, type MintlifyDocsJson, type ReadMintlifyDocsOptions } from "./docs-json";
import { createSiteHead } from "./head";
import { createMintlifyI18n, getMintlifyLanguages, type MintlifyI18nOptions } from "./i18n";
import { LOGO_CSS, createNavbarLinks, createNavTitle } from "./navbar";
import { buildPageTree, createPageIndex, isNavigable, collectNavigablePages } from "./navigation";
import { BANNER_CSS, resolveParts } from "./parts";
import { createRedirects, parseRedirects, redirectRules } from "./redirects";
import { MINTLIFY_DATA_ROUTE, type MintlifyData, type NotFoundProps } from "./theme/data";

interface MintlifyFeatures {
  /** The sidebar, from `navigation`. */
  navigation?: boolean;
  /** The navbar's links and button, and its title from `name` and `logo`. */
  navbar?: boolean;
  /**
   * Every page's head: `colors`, `background`, `fonts`, `favicon`, `description`, `seo` and `integrations`, and
   * `noindex` on pages outside the navigation.
   */
  head?: boolean;
  /** The color mode, from `appearance`. */
  appearance?: boolean;
  /** The announcement from `banner`. */
  banner?: boolean;
  /** The links and social accounts from `footer`. */
  footer?: boolean;
  /** The `redirects`, as Nitro route rules where possible, and on the server otherwise. */
  redirects?: boolean;
  /** The not found page from `errors.404`. */
  notFound?: boolean;
  /** The search placeholder, from `search.prompt`. */
  search?: boolean;
  /** A page's last update date, shown only with `metadata.timestamp`. */
  metadata?: boolean;
}

export interface CreateMintlifyOptions extends ReadMintlifyDocsOptions, MintlifyI18nOptions {}

export interface MintlifyPluginOptions {
  /**
   * The page tree folder that holds the Mintlify project's pages, where the paths in `navigation` start.
   *
   * @defaultValue "", the root of the content
   */
  docsDir?: string;
  /** The parts of `docs.json` the plugin applies. Each is on unless set to `false`, which leaves it to the site. */
  features?: MintlifyFeatures;
}

/** The types of the plugin: the props of its not found page. */
type MintlifyPluginTypes = { views: { "mintlify.404": NotFoundProps } };

interface Mintlify {
  /** `docs.json`, with the keys that the package reads validated. */
  docs: MintlifyDocsJson;
  /** The `i18n` of `createSite()`, from `navigation.languages`, or `undefined` without them. */
  i18n: I18nConfig<string> | undefined;
  /** The name of each language, for `site.languages` of `.config()`, or `undefined` without `navigation.languages`. */
  languages: Record<string, { label: string }> | undefined;
  /** The plugin that applies `docs.json` to the site. */
  plugin<C extends AppShape>(options?: MintlifyPluginOptions): Plugin<C, MintlifyPluginTypes>;
}

/**
 * Reads `docs.json` of a Mintlify project, with the JSON files that its `$ref` keys reference, and gives the plugin that
 * applies it, with the languages of the site.
 */
export function createMintlify(options: CreateMintlifyOptions = {}): Mintlify {
  const { localeMap, defaultLanguage, ...read } = options;
  // `docs.json` and the files of its `$ref`s, which a built server reads again when the config runs.
  const files = new Set<string>();
  const docs = readMintlifyDocs(read, (file) => files.add(file));
  // The tags of every page, made once for the context of a site, whose base path they have.
  const siteHeads = new WeakMap<object, HeadTag[]>();
  const { i18n, languages, languageOf } = createMintlifyI18n(docs, { localeMap, defaultLanguage });

  return {
    docs,
    i18n,
    languages,
    // Applies `docs.json` to the site, with the features that `features` leaves on.
    plugin<C extends AppShape>({ docsDir = "", features = {} }: MintlifyPluginOptions = {}): Plugin<
      C,
      MintlifyPluginTypes
    > {
      const isEnabled = (feature: keyof MintlifyFeatures) => features[feature] !== false;
      const mintlifyLanguages = getMintlifyLanguages(docs);
      const appearance = isEnabled("appearance") ? docs.appearance : undefined;
      const prompt = isEnabled("search") ? docs.search?.prompt : undefined;

      const redirects = parseRedirects(isEnabled("redirects") ? (docs.redirects ?? []) : []);
      const { rules, others } = redirectRules(redirects);
      const redirect = others.length > 0 ? createRedirects(others) : undefined;

      const navigable =
        isEnabled("head") && docs.seo?.indexing !== "all"
          ? collectNavigablePages(docs.navigation)
          : undefined;
      // The not found page of `errors.404`, unless it asks for the not found page of the site. Mintlify sends a URL
      // without a page to the home page, unless `redirect: false` asks for a page.
      const error404 = docs.errors?.["404"] ?? {};
      const usesSiteNotFound =
        error404.redirect === false &&
        error404.title === undefined &&
        error404.description === undefined;
      const notFound =
        isEnabled("notFound") && !usesSiteNotFound
          ? {
              title: error404.title,
              description: error404.description,
              redirect: error404.redirect !== false,
            }
          : undefined;
      const banner =
        isEnabled("banner") &&
        (!!docs.banner || mintlifyLanguages.some((language) => language.banner));
      const footer =
        isEnabled("footer") &&
        (!!docs.footer || mintlifyLanguages.some((language) => language.footer));
      // The banner and the footer of the theme read the data route, which exists whenever the theme loads.
      const theme = banner || footer || !!notFound;

      return {
        name: "mintlify",
        serverFiles: () => [...files],
        // In development, an edit of `docs.json` or of a file of its `$ref`s restarts the dev server, which reads it
        // again, since it sets the languages, the theme and the page tree, which only a start of the site applies.
        vitePlugins: () => ({
          name: "vuesho-mintlify:docs-json",
          hotUpdate({ file, server }) {
            if (this.environment.name !== "client" || !files.has(path.resolve(file))) return;
            void server.restart();
            return [];
          },
        }),
        theme: theme ? "@vuesho/mintlify/theme" : undefined,
        translations: prompt
          ? { "*": { "Search(search trigger)": prompt, "Search(search dialog)": prompt } }
          : undefined,
        init() {
          if (mintlifyLanguages.length > 0 && !this.i18n) {
            console.warn(
              "[Vuesho] docs.json has `navigation.languages`, while the site has no `i18n`: give `createSite()` the `i18n` of `createMintlify()`.",
            );
          }
        },
        transformPageTree: isEnabled("navigation")
          ? {
              root(root) {
                const children = buildPageTree(docs.navigation, createPageIndex(root), {
                  docsDir,
                  language: languageOf(this.locale),
                });
                if (children.length > 0) return { ...root, name: docs.name, children };
                console.warn(
                  "[Vuesho] No page of the navigation of docs.json matches a page of the site, so the sidebar lists the files of the content.",
                );
                return root;
              },
            }
          : undefined,
        layoutProps({ lang }) {
          const props: LayoutProps = {};
          // `appearance.strict` hides the switch of the color mode, which it fixes.
          if (appearance?.strict) props.colorModeSwitch = { enabled: false };
          if (isEnabled("navbar")) {
            props.links = createNavbarLinks(languageOf(lang)?.navbar ?? docs.navbar);
            props.nav = createNavTitle(docs, (path) => this.addBasePath(path));
          }
          if (Object.keys(props).length > 0) return props;
        },
        rootProps() {
          if (!appearance) return;

          // `appearance.strict` fixes the color mode of `appearance.default`, unless it follows the system.
          const { default: mode, strict } = appearance;
          const fixed = strict && mode && mode !== "system";
          return { colorMode: fixed ? { default: mode, fixed: true } : { default: mode } };
        },
        head({ route, lang, pageData }) {
          const tags: HeadTag[] = [];

          if (isEnabled("head")) {
            let siteHead = siteHeads.get(this);
            if (!siteHead) {
              siteHead = createSiteHead(docs, (path) => this.addBasePath(path));
              siteHeads.set(this, siteHead);
            }

            tags.push(...siteHead);
            // The description of the site, for a page without its own, unless the site has one.
            if (docs.description && !pageData.description && !this.getSite(lang).description) {
              tags.push({ tag: "meta", attrs: { name: "description", content: docs.description } });
            }
          }

          if (isEnabled("navbar") && typeof docs.logo === "object") {
            tags.push({ tag: "style", content: LOGO_CSS });
          }
          if (banner) tags.push({ tag: "style", content: BANNER_CSS });

          if (notFound?.redirect && route?.path === this.localizePath(lang, "/404")) {
            const home = this.addBasePath(this.getHomeUrl(lang));
            tags.push({
              tag: "meta",
              attrs: { "http-equiv": "refresh", content: `0;url=${home}` },
            });
          }

          return tags;
        },
        transformPage(data, { page }) {
          const out: Partial<PageData> = {};
          if (page && navigable && !isNavigable(navigable, page)) out.noindex = true;
          // Mintlify shows the date of the last update only with `metadata.timestamp`.
          if (isEnabled("metadata") && docs.metadata?.timestamp !== true && data.lastModified) {
            out.lastModified = undefined;
          }
          if (Object.keys(out).length > 0) return out;
        },
        routes({ createDataRoute, createView }) {
          if (theme) {
            createDataRoute({
              path: MINTLIFY_DATA_ROUTE,
              shared: true,
              load: () => {
                const data: MintlifyData = {};
                for (const lang of this.languages) {
                  data[lang] = resolveParts(docs, languageOf(lang), { banner, footer });
                }
                return data;
              },
            });
          }

          if (notFound) {
            const getNotFoundTitle = (lang: string) =>
              notFound.title ??
              this.translations[lang]?.["Page Not Found(404 not found page)"] ??
              "Page Not Found";
            createView({
              path: "/404",
              data: ({ lang }) => ({ title: getNotFoundTitle(lang), noindex: true }),
              view: ({ lang }) => ({
                type: "mintlify.404",
                props: {
                  title: getNotFoundTitle(lang),
                  description: notFound.description,
                  redirect: notFound.redirect,
                  home: this.getHomeUrl(lang),
                },
              }),
            });
          }
        },
        // A host applies the route rules of the redirects before the site, also on a static output that it serves.
        nitro: Object.keys(rules).length > 0 ? { routeRules: rules } : undefined,
        middleware: redirect
          ? {
              async handle(request, next) {
                // The patterns of `redirects` are paths of the site as written, without its base path, which the URL of
                // the request encodes. A path with a malformed escape never reaches a middleware, since it names no
                // page (`server/handler.ts` of `vuesho`).
                const pathname = decodeURI(new URL(request.url).pathname);
                if (!(pathname + "/").startsWith(this.base)) return next();

                const found = redirect(`/${pathname.slice(this.base.length)}`);
                if (!found) return next();

                const { destination, permanent } = found;
                const location = URL.canParse(destination)
                  ? destination
                  : this.addBasePath(encodeURI(destination));
                return new Response(null, {
                  status: permanent ? 308 : 307,
                  headers: { Location: location },
                });
              },
            }
          : undefined,
      };
    },
  };
}
