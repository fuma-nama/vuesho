import { defineComponent, h, provide, type Component } from "vue";
import { normalizeUrlPath } from "../routes/paths";
import type { ContentPage, CustomPage, ErrorPage, NotFoundPage, ViewPage } from "../site/site";
import type { HeadTag } from "../site/head";
import type { PageBodyContent, PageContent, TOCEntry } from "../site/types";
import { setTocComponents } from "./toc";
import { loadComponent, loadComponentModule } from "../site/lazy-component";
import type { PageModule } from "../markdown/outputs-server";
import { headingIdsKey } from "./outputs";
import { toPageDataPath, type Fallback } from "../pages/app-data";
import type { AppState } from "./app";
import { imageSizesKey, linksKey } from "./composables";
import { addLink } from "./head";
import { hotUpdatedModules, pagesOfModules } from "./page-hot-update";
import { VueshoError } from "../site/error";

/**
 * A page as the browser receives it: a content page, a view, a custom page, or the not found page of the language, which
 * the page of an error shows too.
 */
export type LoadedPage = ContentPage | ViewPage | CustomPage | NotFoundPage | ErrorPage;

export interface ShownPage {
  page: LoadedPage;
  component: Component;
  head: HeadTag[];
  /** The files of the modules of the bodies the page renders, its own or those of other pages. */
  files: string[];
  /** The stylesheets of those modules, which the browser has only preloaded until the page shows. */
  css: string[];
}

async function loadNotFound(state: AppState): Promise<PageContent> {
  const path = state.site.notFound;
  const content = checkSameBuild(state, await state.load<PageContent>(toPageDataPath(path)));
  if (!content) throw new VueshoError(`The not found page "${path}" failed to load.`);
  return content;
}

/**
 * The data of a page names the modules of its build, whose chunks import that build's copy of Vue and of the theme. The
 * app of another build, like in a tab opened before a deployment, would run them with its own copies, so it fails the
 * navigation, which then loads the document.
 */
function checkSameBuild(
  state: AppState,
  content: PageContent | undefined,
): PageContent | undefined {
  const sameBuild =
    !content?.build ||
    !state.build ||
    new URL(content.build, document.baseURI).href === state.build;
  if (sameBuild) return content;

  throw new VueshoError(
    `The page "${content.url}" is of another build of the site than the app, like after a deployment, so it loads from the server.`,
  );
}

/**
 * The files of the modules of the bodies a page renders, which a hot update of one forgets the page with in
 * development, and the stylesheets that a navigation applies before it shows the page.
 */
function collectBodyModules(
  url: string,
  bodies: readonly PageBodyContent[],
): Pick<ShownPage, "files" | "css"> {
  const files: string[] = [];
  const css: string[] = [];

  for (const { body } of bodies) {
    if (!body || !("module" in body)) continue;
    files.push(body.file);
    if (body.css) css.push(...body.css);
  }

  if (import.meta.hot && typeof window !== "undefined") {
    for (const file of files) {
      let urls = pagesOfModules.get(file);
      if (!urls) {
        urls = new Set();
        pagesOfModules.set(file, urls);
      }

      urls.add(url);
    }
  }

  return { files, css };
}

/**
 * The component provides what the server resolved for the content, so it goes with the content wherever it renders,
 * like in a page that renders the content of others: the URLs of its links to files, the sizes of its images of other
 * sites, and the ids of its headings that the render gives. With `toc`, the table of contents of the page, the module
 * that renders the content gives it its components, a compiled page or a body of the theme.
 */
async function loadContentComponent(
  state: AppState,
  { url, body, links, imageSizes, headingIds, params }: PageBodyContent,
  toc?: readonly TOCEntry[],
): Promise<Component> {
  // A page without content is rendered by its layout, from its page data.
  if (!body) return () => null;
  if ("html" in body) return () => h("div", { innerHTML: body.html });

  if ("type" in body) {
    const { type, props } = body;
    const { bodies } = state.theme;
    if (!Object.hasOwn(bodies, type)) {
      throw new VueshoError(
        `The page "${url}" has the body "${type}", which the theme has no component for in \`bodies\`: list the plugin whose theme gives it, or give a component in \`bodies\` of the theme of the site.`,
      );
    }

    const { default: component } = await loadComponentModule(bodies[type]!);
    return () => h(component, props);
  }

  // In development, a page whose module took a hot update renders the new module.
  let mod = body.file !== undefined && !body.load ? hotUpdatedModules.get(body.file) : undefined;

  if (!mod) {
    // Preloads the stylesheets and chunks of the module with it, so they load at once rather than as the module finds
    // its imports. A stylesheet is only preloaded, since a prefetch loads the page too, and the style of a page that a
    // reader only pointed at mustn't apply.
    if (typeof document !== "undefined") {
      for (const href of body.js ?? []) addLink("modulepreload", href);
      for (const href of body.css ?? []) addLink("preload", href, "style");
    }

    mod = (await (body.load?.() ?? import(/* @vite-ignore */ body.module))) as PageModule;
  }

  if (toc) setTocComponents(toc, mod.tocComponents ?? {});

  const Content = mod.default as Component;
  const hasParams = Object.keys(params).length > 0;
  if (!links && !imageSizes && !headingIds && !hasParams) return Content;

  return defineComponent({
    name: "PageContent",
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      if (links) provide(linksKey, links);
      if (imageSizes) provide(imageSizesKey, imageSizes);
      // Each render of the content claims the ids of its headings again.
      if (headingIds) provide(headingIdsKey, { ids: headingIds, claimed: new Map() });

      return () => h(Content, hasParams ? { ...params, ...attrs } : attrs, slots);
    },
  });
}

export async function loadPage(
  state: AppState,
  pathname: string,
  fallback?: Fallback,
): Promise<ShownPage | undefined> {
  const url = normalizeUrlPath(pathname);
  let content: PageContent | undefined;

  if (fallback) content = await loadNotFound(state);
  else {
    // The server decides which page renders a URL, so a path like `/v1.2/guide` or `/a.b` is a page when the server
    // says so. A URL the server answers otherwise, like a file of `public/` or a redirect, gives nothing, so the
    // browser requests it as a document.
    content = checkSameBuild(state, await state.load<PageContent>(toPageDataPath(url)));

    // Loading the document on every 404 would show a static host's root `404.html`, in the default language, so the
    // app asks the server about the path with a `HEAD` request first. When this request fails, the app loads the
    // document, and the browser reports the error. The server answers every path itself.
    if (!content && !(await state.load.canAnswer(url).catch(() => true))) {
      content = await loadNotFound(state);
    }
  }

  if (!content) return;
  const { pageData } = content;
  const common = { head: content.head ?? [], files: [], css: [] };
  const { theme } = state;
  let shown: Promise<ShownPage>;

  if (fallback === "error") {
    if (!theme.ServerError) {
      throw new VueshoError(
        "The theme has no `ServerError`, which renders a page that failed to render: add one, or extend the default theme.",
      );
    }

    shown = loadComponent(theme.ServerError).then((component) => ({
      page: { kind: "error", url, pageData },
      component,
      ...common,
    }));
  } else if (content.kind === "not-found") {
    if (!theme.NotFound) {
      throw new VueshoError(
        "The theme has no `NotFound`, which renders a URL without a page: add one, or extend the default theme.",
      );
    }

    shown = loadComponent(theme.NotFound).then((component) => ({
      page: { kind: "not-found", url, pageData },
      component,
      ...common,
    }));
  } else if (content.kind === "custom" || content.kind === "view") {
    const { params, props } = content;
    let component: Promise<Component>;

    if (content.kind === "custom") {
      // The server decides which page renders a URL, so the custom page is the one its answer names.
      const { route } = content;
      const record = state.routes.find((each) => each.path === route);
      if (!record) {
        throw new VueshoError(
          `The server renders "${url}" with the custom page "${route}", which the app doesn't have: the app is older than the server, like in a tab opened before a deployment, so the page loads from the server.`,
        );
      }

      component = record.component().then((mod) => mod.default);
    } else {
      const { type } = content;
      if (!Object.hasOwn(theme.views, type)) {
        throw new VueshoError(
          `The theme has no \`views["${type}"]\` for the view "${type}": the plugin that creates the view gives no component for it in its theme, so give one in \`views\` of the theme of the site.`,
        );
      }

      component = loadComponent(theme.views[type]!);
    }

    const own =
      content.kind === "custom"
        ? { kind: content.kind, route: content.route }
        : { kind: content.kind, type: content.type };
    const bodies = content.contentOf ?? {};

    shown = Promise.all([
      component,
      // The components of the content of other pages that the page shows, by their keys.
      Promise.all(
        Object.entries(bodies).map(
          async ([key, each]) => [key, await loadContentComponent(state, each)] as const,
        ),
      ),
    ]).then(([component, contentEntries]) => ({
      page: { ...own, url, params, props, contentOf: Object.fromEntries(contentEntries), pageData },
      component,
      ...common,
      ...collectBodyModules(url, Object.values(bodies)),
    }));
  } else {
    const { type, params, data, toc, body, links, imageSizes, headingIds } = content;
    const { layouts } = theme;
    const { layout } = pageData;

    // The `layout` of the page data names the layout, and otherwise the page takes the layout of its source, or the
    // default one.
    const ofSource = type !== undefined && Object.hasOwn(layouts, type) ? type : "default";
    const key = layout ?? ofSource;

    if (!Object.hasOwn(layouts, key) && layout !== undefined) {
      throw new VueshoError(
        `The page "${url}" has \`layout: "${layout}"\`, and the theme has no \`layouts["${layout}"]\`: add it, or remove \`layout\` from its page data.`,
      );
    }

    if (!Object.hasOwn(layouts, key)) {
      throw new VueshoError(
        `The theme has no layout for the pages of ${type === undefined ? "the content" : `the source "${type}"`}: add \`layouts.default\`${type === undefined ? "" : ` or \`layouts["${type}"]\``}.`,
      );
    }

    shown = Promise.all([
      loadComponent(layouts[key]!),
      loadContentComponent(state, { url, body, links, imageSizes, headingIds, params }, toc),
    ]).then(([component, Content]) => ({
      page: { kind: "content", type, url, params, data, pageData, toc, Content },
      component,
      ...common,
      ...collectBodyModules(url, [{ url, params, body }]),
    }));
  }

  // The data routes that the page data names load too, so the content has their values when it mounts.
  const [page] = await Promise.all([
    shown,
    Promise.all((pageData.dataRoutes ?? []).map((path) => state.load(path))),
  ]);

  return page;
}
