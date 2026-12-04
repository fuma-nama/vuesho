import {
  computed,
  inject,
  onMounted,
  onServerPrefetch,
  shallowReactive,
  shallowRef,
  toRef,
  toValue,
  watch,
  type InjectionKey,
  type MaybeRefOrGetter,
  type Ref,
  useSSRContext,
} from "vue";
import type { ColorMode } from "./color-mode";
import { joinBase } from "../routes/paths";
import type { CustomPageOptions } from "../site/plugin";
import type {
  ContentPage,
  CustomPage,
  ErrorPage,
  NotFoundPage,
  PageOf,
  Site,
  SiteLang,
  SitePageType,
  ViewPage,
} from "../site/site";
import type { PageTree } from "../site/types";
import { toLocaleRules, localizePath, createUiTexts } from "../i18n/locale";
import { BUILD_ERRORS } from "../pages/app-data";
import type { AppState } from "./app";
import type { SentSize } from "../markdown/remote-sizes";
import type { AppRouter, Route, Router } from "./router";
import { getErrorDetail, VueshoError } from "../site/error";

export const appStateKey: InjectionKey<AppState> = Symbol.for("vuesho");

export function useAppState(composable = "useAppState"): AppState {
  return inject(appStateKey) ?? failOutsideApp(composable);
}

function failOutsideApp(composable: string): never {
  throw new VueshoError(
    `\`${composable}()\` is called outside of a Vuesho app: call it in the \`setup\` of a component the app renders, like \`<script setup>\`.`,
  );
}

export const routerKey: InjectionKey<AppRouter> = Symbol.for("vuesho:router");

export function useAppRouter(composable = "useAppRouter"): AppRouter {
  return inject(routerKey) ?? failOutsideApp(composable);
}

/**
 * The page on screen: a content page, a view, a custom page, the not found page or the page of an error.
 * `usePage<typeof app>()` types it as one of the pages of the site, which you narrow by `kind` and `type`, and in a
 * custom page, `vuesho/type-check` types the params of `kind: "custom"` by the path of its file.
 */
export function usePage<A extends Site<any, any> = never, P extends string = string>(): Readonly<
  Ref<
    | ([A] extends [never] ? ContentPage | ViewPage : PageOf<A, SitePageType<A>>)
    | CustomPage<P>
    | NotFoundPage
    | ErrorPage
  >
> {
  const { shown } = useAppState("usePage");
  // `A` is the site of `vuesho.config`, so the loaded page is one of its pages.
  return computed(() => shown.value?.page as never);
}

const ROUTE_KEYS = ["path", "query", "hash", "params", "href"] as const satisfies (keyof Route)[];

/**
 * The route of the page on screen, as a reactive object like the one of Vue Router. Its `path` has no base path, and
 * `href` is the URL in the address bar.
 */
export function useRoute(): Readonly<Route> {
  const { currentRoute } = useAppRouter("useRoute");
  const route = {} as Route;

  for (const key of ROUTE_KEYS) {
    Object.defineProperty(route, key, { get: () => currentRoute.value[key], enumerable: true });
  }

  return shallowReactive(route);
}

/**
 * The router of the app. `push()` and `replace()` take a path of the site without the base path, `resolve()` tells
 * where a link leads, and `beforeEach()` and `afterEach()` add router hooks.
 */
export function useRouter(): Router {
  return useAppRouter("useRouter");
}

export const linksKey: InjectionKey<Record<string, string>> = Symbol.for("vuesho:links");

/** With `base`, the URL includes the base path, for an `<a>` that the router doesn't render. */
export function useLinks() {
  const links = inject(linksKey, undefined);
  return (key: string, href: string, base?: boolean) => {
    const url = links?.[key];
    if (url === undefined) return href;
    return base ? addBasePath(url) : url;
  };
}

export const imageSizesKey: InjectionKey<Record<string, SentSize>> =
  Symbol.for("vuesho:image-sizes");

/**
 * The heading ids that the server gave a page, listed by the headings' keys, and the indexes in each list that rendered
 * headings have taken.
 */
export const headingIdsKey: InjectionKey<{
  ids: Readonly<Record<string, readonly string[]>>;
  claimed: Map<string, Set<number>>;
}> = Symbol.for("vuesho:heading-ids");

/**
 * The size of an image of another site on the content, as attributes of the image: none while it is unknown, and
 * `undefined` for an image that the page leaves out.
 */
export function useImageSizes() {
  const sizes = inject(imageSizesKey, undefined);
  return (url: string): { width: number; height: number } | Record<string, never> | undefined => {
    const size = sizes?.[url];
    if (size === null) return;
    return size ? { width: size[0], height: size[1] } : {};
  };
}

export function useUiTexts() {
  const state = useAppState("useUiTexts");
  return createUiTexts(state.site.i18n?.translations);
}

/** The site in the language of the document: its name, description, language key and text direction. */
export function useSite(): {
  /** The site's name in this language. */
  name: Readonly<Ref<string | undefined>>;
  /** The site's description in this language. */
  description: Readonly<Ref<string | undefined>>;
  /** The document's language. */
  lang: Readonly<Ref<string>>;
  /** The text direction in this language. */
  dir: Readonly<Ref<"ltr" | "rtl">>;
  /**
   * Gives a path in a language, with its prefix unless `i18n.hideLocale: "default-locale"` hides it. Throws for an
   * unknown language.
   */
  localizePath: (lang: string, path: string) => string;
} {
  const state = useAppState("useSite");

  return {
    name: toRef(() => state.site.site.name),
    description: toRef(() => state.site.site.description),
    lang: toRef(() => state.lang),
    dir: toRef(() => state.site.dir),
    localizePath(lang, path) {
      const rules = toLocaleRules(state.site);
      // A site without `i18n` has one language, the one of the document.
      const languages = rules?.languages ?? [state.lang];

      if (!languages.includes(lang)) {
        throw new VueshoError(
          `\`localizePath()\` was given "${lang}", which is not a language of the site: its languages are ${languages.map((each) => `"${each}"`).join(", ")}.`,
        );
      }

      return localizePath(rules, lang, path);
    },
  };
}

/** The page tree of the language of the document. Its names and icons are components that render HTML. */
export function usePageTree(): Readonly<Ref<PageTree.Root>> {
  const state = useAppState("usePageTree");
  return toRef(() => state.site.tree);
}

/**
 * The color mode. `preference` is the reader's choice, which you can set, and `isDark` tells whether the page is dark.
 * Both are `undefined` on the server and until the app is mounted, unless the color mode is fixed.
 */
export function useColorMode(): ColorMode {
  const { preference, isDark } = useAppState("useColorMode").colorMode;
  return { preference, isDark };
}

/**
 * Reads the data route at `path`, which can be a ref or a getter. The value is `undefined` until it is read, and the
 * server sends it with the page, so hydration makes no request.
 */
export function useDataRoute<T = unknown>(
  path: MaybeRefOrGetter<string>,
): Readonly<Ref<T | undefined>> {
  const { load } = useAppState("useDataRoute");
  const known = load.peek(toValue(path));
  const value = shallowRef(known?.value as T | undefined);
  // A response for an earlier path is ignored, so a slow request can't overwrite a newer value.
  let current = toValue(path);

  // An error here fails the page, as an error of its render would.
  onServerPrefetch(async () => {
    if (!known) value.value = await load<T>(current);
  });

  function read(at: string) {
    current = at;

    const own = load.peek(at);
    value.value = own?.value as T | undefined;
    if (own) return;

    load<T>(at).then(
      (result) => {
        if (current === at) value.value = result;
      },
      (error: unknown) =>
        console.error(
          new VueshoError(
            `\`useDataRoute("${at}")\` failed to read the data route: ${getErrorDetail(error)}`,
            { cause: error },
          ),
        ),
    );
  }

  onMounted(() => {
    if (!known) read(current);
  });

  watch(() => toValue(path), read);

  return value;
}

/**
 * Gives a function that fails the build with an error of the page on screen, for a mistake that would show only once
 * the site is deployed, like an image that the image optimizer refuses. The build reports every error of a page, and
 * a server fails the render of a page the build would generate, as in development. A page rendered on demand can
 * change after the build, so it renders. In the browser, the function does nothing.
 */
export function useBuildError(): (message: string) => void {
  // Vite replaces `import.meta.env.SSR`, so the browser's build leaves this out.
  const context: Record<string, unknown> | undefined = import.meta.env.SSR
    ? useSSRContext()
    : undefined;

  return (message) => {
    if (!context) return;

    context[BUILD_ERRORS] ??= new Set<string>();
    (context[BUILD_ERRORS] as Set<string>).add(message);
  };
}

/**
 * Adds the base path to a path of the site, as the browser requests it: `addBasePath("/logo.png")`. The path is encoded,
 * and ends with `/` with `trailingSlash` of the Vite plugin, unless it has a file extension. A URL of another site, a
 * hash or a relative path stays as it is.
 */
export function addBasePath(path: string): string {
  return joinBase(import.meta.env.BASE_URL, path, import.meta.env.VUESHO_TRAILING_SLASH);
}

/**
 * Declares the page route of a custom page: its `data`, the `props` its component receives from the server,
 * `staticParams`, `lang` and `render`. It is a macro: call it once at the top level of the script, with an object
 * literal that refers only to imports. `definePage<typeof app>()` types `lang` by the languages of the site, and
 * `vuesho/type-check` types the params by the path of the file.
 *
 * @example definePage({ data: { title: "About" } })
 */
export function definePage<A extends Site<any, any> = never, P extends string = string>(
  _options: CustomPageOptions<[A] extends [never] ? string : SiteLang<A>, P>,
): void {
  throw new VueshoError(
    "`definePage()` is a macro, compiled in the `.vue` files of the pages directory: this call wasn't compiled. Import `definePage` by name from `vuesho/client`, in the file of the page.",
  );
}
