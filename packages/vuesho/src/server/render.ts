import { createSSRApp, isVNode, type App, type Component, type VNode } from "vue";
import { renderToString, type SSRContext } from "vue/server-renderer";
import type { AppRouter } from "../app/router";
import type { AppStart } from "../app/app";
import type { Load } from "../app/data-routes";
import { BUILD_ERRORS } from "../pages/app-data";
import { VueshoError } from "../site/error";
import type { Context } from "../site/context";

/** What the app renders a page with. */
export interface PageRenderEnv {
  ctx: Context;
  /** The URL in the address bar, with the base path and the query. */
  url: string;
  /** The path in the site, decoded and without the base path. */
  path: string;
  /** The language of the page, whose site data the app loads. */
  lang: string;
  /** Reads the data routes with the page's request; what the app loads is sent with the page. */
  load: Load;
  /** Whether the app starts on the not found page, the URL having no page, or on the page of an error. */
  fallback?: AppStart["fallback"];
  /** Renders this in place of the site's root and its page, in the app at the URL. */
  root?: AppStart["root"];
}

export interface RenderOutput {
  html: string;
  /** What the app teleported to `body`, which starts the body of the document. */
  teleports?: string;
  /** The modules that rendered the page, from the project root, whose files the document links. */
  modules?: readonly string[];
  /** The errors of `useBuildError()`, which fail the page when the build generates it. */
  buildErrors?: readonly string[];
  /** A path of the site where a router hook sent the navigation, which the response redirects to. */
  redirect?: string;
}

/** Creates the app of the site at a URL, like `createSiteApp()`. */
export type CreateApp = (
  url: string,
  base: string,
  lang: string,
  load: Load,
  start?: AppStart,
) => Promise<{ app: App; router: AppRouter }>;

// A router hook that sent the first page elsewhere redirects the response there.
export async function renderPage(createApp: CreateApp, env: PageRenderEnv): Promise<RenderOutput> {
  const { ctx, url, lang, load, fallback, root } = env;
  const { app, router } = await createApp(url, ctx.base, lang, load, { fallback, root });

  const { path, query } = router.currentRoute.value;
  if (path !== env.path) {
    const search = new URLSearchParams(query).toString();
    return { html: "", redirect: search ? `${path}?${search}` : path };
  }

  return renderApp(app);
}

/** Whether the HTML of a teleport target has more than comments, the markers a disabled teleport leaves. */
const hasContent = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "") !== "";

/**
 * Renders a component or a VNode alone to HTML, failing as a page fails. It has no document, so a teleport fails, to
 * `body` too.
 */
export async function renderComponent(node: Component | VNode, props?: object): Promise<string> {
  const app = createSSRApp(isVNode(node) ? { render: () => node } : node, props as never);
  const { html, teleports } = await renderApp(app);
  if (teleports !== undefined && hasContent(teleports)) {
    throw new VueshoError(
      'A `<Teleport>` renders to "body" in a component rendered alone, like a body of the theme or an icon, which has no document to hold it: render its content in place, or render the teleport only once the component is mounted, in the browser.',
    );
  }

  return html;
}

// Each SFC and page adds itself to `modules` of the SSR context, as `@vitejs/plugin-vue` does
// (https://vite.dev/guide/ssr#generating-preload-directives), and `useBuildError()` the errors that fail the build of the page.
//
// An error no component handles fails the render, where Vue in production would only log it: its option
// `throwUnhandledErrorInProduction` misses the rejection of an `onServerPrefetch` hook, which the server renderer
// swallows, so an error handler collects them. A teleport to another target than `body` fails too, since the document
// has no other element outside the app, and the browser would miss its HTML when it hydrates.
export async function renderApp(
  app: App,
): Promise<Pick<RenderOutput, "html" | "teleports" | "modules" | "buildErrors">> {
  const errors: unknown[] = [];
  const own = app.config.errorHandler;

  app.config.errorHandler = (error, instance, info) => {
    errors.push(error);
    own?.(error, instance, info);
  };

  const context: SSRContext = {};
  const html = await renderToString(app, context);
  if (errors.length > 0) throw errors[0];

  const { body, ...others } = context.teleports ?? {};

  // A disabled teleport renders in place and leaves only comments at its target.
  const targets = Object.keys(others).filter((to) => hasContent(others[to]!));
  if (targets.length > 0) {
    throw new VueshoError(
      `A \`<Teleport>\` renders to ${targets.map((to) => `"${to}"`).join(", ")} on the server, and the document has no such element outside the app: teleport to "body" with \`to="body"\`, or render the teleport only once the component is mounted, in the browser.`,
    );
  }

  return {
    html,
    teleports: body,
    modules: [...((context.modules as Set<string> | undefined) ?? [])],
    buildErrors: [...((context[BUILD_ERRORS] as Set<string> | undefined) ?? [])],
  };
}
