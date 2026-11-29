// First, since a built server on Node runs from the root in its output, where the build copied the files of the
// `serverFiles` of the plugins.
import "virtual:vuesho/build/files";
// The theme is resolved when the module loads, which checks the themes of the plugins when the server starts.
import { createSiteApp, theme } from "../app/site-app";
import { buildSite, type Generate } from "./build";
import { RELOAD_EVENT } from "./dev-events";
import { createFetchHandler, toSiteEnv, type ServerOptions } from "./handler";
import { createStart, type SiteEnv, type Start } from "../site/context";
import { renderPage } from "./render";
import nitroOptions from "virtual:vuesho/build/nitro-options";
import site from "virtual:vuesho/config";
import { pages, version as pagesVersion } from "virtual:vuesho/pages";
import { built } from "virtual:vuesho/theme";
import assets from "virtual:vuesho/assets";

const options = {
  site,
  base: import.meta.env.BASE_URL,
  trailingSlash: import.meta.env.VUESHO_TRAILING_SLASH,
  assets,
  head: theme.head,
  bodies: theme.bodies,
  builtPlugins: built,
  routeRules: nitroOptions.routeRules,
  static: nitroOptions.static,
  nitroPreset: nitroOptions.preset,
  // The components of the pages load the first time a Markdown form writes a component by its name.
  components: () => import("virtual:vuesho/components").then((mod) => mod.default),
  pages,
  // In development the server runs in Vite's module runner, whose HMR channel sends the event that the Vite plugin
  // answers with a reload of the browser.
  reload: import.meta.hot && (() => import.meta.hot!.send(RELOAD_EVENT)),
  render: (env) => renderPage(createSiteApp, env),
  redirects: nitroOptions.redirects,
  // The start of the site, which the server, the build and `vuesho run` share.
  start: () => getStart()(),
} satisfies ServerOptions;

// A start, with what the site started with, which `import.meta.hot.data` keeps for the next evaluation of this module.
interface KeptStart {
  start: Start;
  env: SiteEnv;
  site: typeof site;
  nitroOptions: typeof nitroOptions;
  pagesVersion: string;
}

let own: Start | undefined;

/**
 * The start of the site, made on first use. In development, Nitro's dev worker imports this module again after an edit
 * of a module it imports, like a component, and keeps `import.meta.hot.data` (`ViteEnvRunner.reload()` of
 * `nitro/dist/runtime/internal/vite/dev-worker.mjs`). The start of the evaluation before goes on with the new theme and
 * `render`, unless the config, Nitro's options or the options of the custom pages changed, which the site starts with:
 * then that start is aborted.
 */
function getStart(): Start {
  if (own) return own;

  const data: { kept?: KeptStart } = import.meta.hot?.data ?? {};
  const { kept } = data;

  if (
    kept &&
    kept.site === site &&
    kept.nitroOptions === nitroOptions &&
    kept.pagesVersion === pagesVersion
  ) {
    Object.assign(kept.env, options);
    own = kept.start;
  } else {
    kept?.start.abort();

    const env = toSiteEnv(options);
    own = createStart(site, env);
    data.kept = { start: own, env, site, nitroOptions, pagesVersion };
  }

  return own;
}

// A built server answers a reader whose page failed with the page of an error, and reports the error to Nitro, which
// gives it to the `error` hook of its plugins with the request, as Nitro reports an error that fails a request
// (https://nitro.build/docs/plugins#hooks). The build fails on the page instead, and development shows the error.
const served: ServerOptions = {
  ...options,
  onError: import.meta.hot
    ? undefined
    : (error, request) => {
        console.error(error);
        void import("nitro/app").then(({ useNitroApp }) =>
          useNitroApp().captureError?.(error as Error, { event: { req: request } }),
        );
      },
};
const fetch = createFetchHandler(served);

export default { fetch };

export const generate: Generate = (output, build) => buildSite(options, output, build);

// `vuesho run` starts the site before it runs a script.
export const start = options.start;

// Nitro calls it when it closes the server, like at the end of `vuesho dev`.
export const close = () => getStart().abort();
