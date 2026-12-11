// First, since a built server on Node runs from the root of its output, where the build copied `serverFiles`.
import "virtual:vuesho/build/files";
import { createSiteApp, theme } from "../app/site-app";
import { buildSite, type Generate } from "./build";
import { RELOAD_EVENT } from "./dev-events";
import { createFetchHandler, toSiteEnv, type ServerOptions } from "./handler";
import { createStart, type SiteEnv, type Start } from "../site/context";
import { renderPage } from "./render";
import nitroOptions from "virtual:vuesho/build/nitro-options";
import site from "virtual:vuesho/config";
import { pages, version as pagesVersion, imports as pageImports } from "virtual:vuesho/pages";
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
  components: () => import("virtual:vuesho/components").then((mod) => mod.default),
  pages,
  reload: import.meta.hot && (() => import.meta.hot!.send(RELOAD_EVENT)),
  render: (env) => renderPage(createSiteApp, env),
  redirects: nitroOptions.redirects,
  start: () => getStart()(),
} satisfies ServerOptions;

interface KeptStart {
  start: Start;
  env: SiteEnv;
  site: typeof site;
  nitroOptions: typeof nitroOptions;
  pagesVersion: string;
  pageImports: readonly object[];
}

let currentStart: Start | undefined;

// Nitro's dev worker imports this module again after an edit and keeps `import.meta.hot.data` (`ViteEnvRunner.reload()`
// of `nitro/dist/runtime/internal/vite/dev-worker.mjs`).
function getStart(): Start {
  if (currentStart) return currentStart;

  const data: { kept?: KeptStart } = import.meta.hot?.data ?? {};
  const { kept } = data;

  if (
    kept &&
    kept.site === site &&
    kept.nitroOptions === nitroOptions &&
    kept.pagesVersion === pagesVersion &&
    kept.pageImports.length === pageImports.length &&
    kept.pageImports.every((each, i) => each === pageImports[i])
  ) {
    Object.assign(kept.env, options);
    currentStart = kept.start;
  } else {
    kept?.start.abort();

    const env = toSiteEnv(options);
    currentStart = createStart(site, env);
    data.kept = { start: currentStart, env, site, nitroOptions, pagesVersion, pageImports };
  }

  return currentStart;
}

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

export const start = options.start;

export const close = () => getStart().abort();
