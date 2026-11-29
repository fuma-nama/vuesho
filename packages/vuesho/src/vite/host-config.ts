import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NitroModule } from "nitro/types";
import { decodePath, encodePath, escapeRegExp } from "../routes/paths";
import type { BuildResult, Negotiation } from "../server/build";
import { ON_AZURE, ON_CLOUDFLARE_WORKERS, ON_NETLIFY, ON_VERCEL } from "../host-presets";
import { resolveBuiltFile } from "./deps";

type Nitro = Parameters<NitroModule["setup"]>[0];

/** The config of the output of the Vercel preset, made when the site gives none. */
function ensureVercelConfig(options: Nitro["options"]) {
  options.vercel ??= {};
  options.vercel.config ??= { version: 3 };
  return options.vercel.config;
}

/**
 * Gives the hosts that read the files of Nitro's prerenderer those of the generation, which replaces it. The presets of
 * Vercel and Azure read Nitro's private `_prerenderedRoutes`, which only its prerenderer fills, so they get the files
 * through their documented options, as those presets would write them.
 */
export async function applyGeneratedFiles(
  nitro: Nitro,
  files: BuildResult["generated"],
): Promise<void> {
  const { options } = nitro;

  if (ON_VERCEL.has(options.preset)) {
    // The overrides of the generated files (https://vercel.com/docs/build-output-api/configuration#overrides), as the
    // preset writes them for its prerenderer (`getPrerenderOverrides()`): a page written as `x.html`, by
    // `autoSubfolderIndex: false`, is served at `/x`, and a file without an extension gets the type of its response.
    // The files are in `static`, under the base path.
    const overrides: Record<string, { path?: string; contentType?: string }> = {};
    // Nitro gives `baseURL` with a slash at each end.
    const prefix = options.baseURL.replace(/^\//, "");

    for (const { file, path: at, type } of files) {
      const key = prefix + file;
      const url = (prefix + at.replace(/^\//, "")).replace(/\/$/, "");
      const own: { path?: string; contentType?: string } = {};

      if (key !== url && key.replace(/(^|\/)index\.html$/, "") !== url) own.path = url;
      if (!/\.[^/]+$/.test(file)) own.contentType = type;
      if (own.path !== undefined || own.contentType) overrides[key] = own;
    }

    const config = ensureVercelConfig(options);
    config.overrides = { ...overrides, ...config.overrides };
  }

  // With a base path, the preset writes its file and routes at the root of the output, outside the site.
  if (ON_AZURE.has(options.preset) && options.baseURL === "/") {
    // A route of `azure.config.routes` replaces the preset's of the same `route`, so the site's own routes stay first.
    options.azure ??= {};
    options.azure.config ??= {};

    const config = options.azure.config;
    const routes = (config.routes ?? []) as { route: string }[];

    // The routes of the generated pages, as `writeSWARoutes()` of the preset writes them for its prerenderer: a page
    // written as `x.html`, by `autoSubfolderIndex: false`, or `x/index.html` is served at `/x`. Without them, a request
    // of `/x` falls back to the function. The preset routes `/` to the function and redirects `/index.html` to `/`
    // unless it generated the home page, so a generated one gets `/` and keeps `/index.html`.
    const generated: { route: string; rewrite?: string }[] = [];

    for (const { file } of files) {
      if (!file.endsWith(".html")) continue;
      const rewrite = `/${file}`;

      if (file === "index.html") generated.push({ route: "/", rewrite }, { route: rewrite });
      else generated.push({ route: rewrite.replace(/(\/index)?\.html$/, ""), rewrite });
    }

    const own = new Set(routes.map(({ route }) => route));
    config.routes = [...routes, ...generated.filter((each) => !own.has(each.route))];
    if (!files.some(({ file }) => file === "index.html")) return;
    // Without a generated home page, `writeSWARoutes()` writes an empty `index.html`. The file is written back once the
    // preset wrote its output, as the hooks of Nitro's options, those of the preset, run before those of its modules.
    const file = path.join(options.output.publicDir, "index.html");
    const home = await readFile(file);
    nitro.hooks.hook("compiled", () => writeFile(file, home));
  }
}

/**
 * Has the host apply what the `build` hooks gave `negotiate`, by the preset of Nitro, before Nitro bundles the server
 * and writes the output of the platform. Vercel and Netlify route on the header before their files, so a request
 * without it never runs code: Vercel by routes of its `config.json`, and Netlify by an edge function, which the Nitro
 * module writes once Nitro wrote the output (`writeNetlifyEdgeFunctions()`). Another preset with a server gets the
 * plugin of Nitro of `server/negotiation.ts`, which checks the header before the files on a server that serves them
 * itself, like `node-server`. A static host without such rules, like GitHub Pages, serves the files as they are.
 *
 * Cloudflare serves a file of the assets before the Worker whatever the headers of the request, and runs the Worker
 * first only by path (https://developers.cloudflare.com/workers/static-assets/binding/#run_worker_first). So the paths
 * of the negotiated files run the Worker first, where the plugin answers from the assets: a run of the Worker for each
 * view of such a page, which Cloudflare bills while it serves files for free, as the docs say.
 */
export function applyNegotiations({ options }: Nitro, negotiations: readonly Negotiation[]): void {
  if (negotiations.length === 0) return;

  if (ON_VERCEL.has(options.preset)) {
    const config = ensureVercelConfig(options);

    // Nitro's type of a route leaves out `has` and `caseSensitive` of the Build Output API, which it writes as they are.
    config.routes = [...(config.routes ?? []), ...(createVercelRoutes(negotiations) as never[])];
    return;
  }

  if (ON_NETLIFY.has(options.preset) || options.static) return;

  if (ON_CLOUDFLARE_WORKERS.has(options.preset)) {
    // Nitro merges the options of `wrangler` into the config it writes for the Worker.
    options.cloudflare ??= {};
    options.cloudflare.wrangler ??= {};
    options.cloudflare.wrangler.assets ??= {};

    const { assets } = options.cloudflare.wrangler;
    if (assets.run_worker_first !== true) {
      const paths = new Set(assets.run_worker_first || []);
      for (const { url } of negotiations) paths.add(url);
      assets.run_worker_first = [...paths];
    }
  }

  // Nitro reads its plugins when it bundles the server, after the files are generated.
  options.plugins.push(resolveBuiltFile("negotiation"));
}

/** The longest `src` of a route that Vercel takes (`routesSchema` of `@vercel/routing-utils`). */
const MAX_SOURCE = 4096;

/** A route of `config.json` of Vercel's Build Output API (https://vercel.com/docs/build-output-api/configuration#routes). */
export interface VercelRoute {
  src: string;
  dest?: string;
  has?: { type: "header"; key: string; value: string }[];
  headers: Record<string, string>;
  continue: true;
  caseSensitive: true;
}

/**
 * The routes that apply the negotiated files on Vercel, which run before its files: a route with `has` on the header
 * rewrites the path to the other file, and one more adds `Vary` to both, which costs nothing there, since Vercel's CDN
 * keys its cache by `Accept` already (https://vercel.com/docs/caching/cdn-cache#vary-header). Each route continues, so
 * the routes that Nitro writes for the route rules still apply, and the filesystem serves the file.
 *
 * Vercel takes 2,048 routes per deployment, so the files of one rule share their routes: the path of each, without the
 * trailing slash of `trailingSlash`, decoded and encoded, is a branch of a pattern, and the other file is that
 * path with a suffix, like `.md`, or `/index.md` for the root, whose path is empty.
 */
export function createVercelRoutes(negotiations: readonly Negotiation[]): VercelRoute[] {
  const groups = new Map<
    string,
    { header: string; value: string; dest: string; paths: string[] }
  >();

  for (const { url, to, header, value } of negotiations) {
    // The URL is encoded, and the root of a site without a base path is empty here.
    const own = url.endsWith("/") ? url.slice(0, -1) : url;
    const dest = to.startsWith(own) ? `$1${to.slice(own.length)}` : to;
    const key = JSON.stringify([header, value, dest]);
    let group = groups.get(key);
    if (!group) {
      group = { header, value, dest, paths: [] };
      groups.set(key, group);
    }

    const decoded = own && (decodePath(own) ?? own);
    // A route of Vercel matches the decoded path as it is and as a URL encodes it. Vercel documents that `src` matches
    // the path of a request (https://vercel.com/docs/build-output-api/configuration#routes), but not in which form,
    // while its compiler of `vercel.json` keeps a source as it is written (`sourceToRegex()` of
    // `@vercel/routing-utils`), a browser sends the path encoded, and `vercel dev` matches it encoded (`devRouter()` of
    // `packages/cli/src/util/dev/router.ts` of `vercel/vercel`). The two differ only for a path with characters that a
    // URL encodes, like `/ガイド`.
    const encoded = encodePath(decoded);
    group.paths.push(escapeRegExp(decoded));
    if (encoded !== decoded) group.paths.push(escapeRegExp(encoded));
  }

  const routes: VercelRoute[] = [];

  for (const { header, value, dest, paths } of groups.values()) {
    // The patterns `^(a|b|…)/?$` of the paths, each at most `MAX_SOURCE` long.
    const sources: string[] = [];
    let branches: string[] = [];
    // The length of `^(`, `)/?$` and of the branches, each with its `|`.
    let length = 5;

    for (const branch of paths) {
      if (branches.length > 0 && length + branch.length + 1 > MAX_SOURCE) {
        sources.push(`^(${branches.join("|")})/?$`);
        branches = [];
        length = 5;
      }

      branches.push(branch);
      length += branch.length + 1;
    }

    if (branches.length > 0) sources.push(`^(${branches.join("|")})/?$`);

    for (const src of sources) {
      routes.push({ src, headers: { Vary: header }, continue: true, caseSensitive: true });
      routes.push({
        src,
        has: [{ type: "header", key: header, value }],
        dest,
        headers: { "Cache-Control": "private" },
        continue: true,
        caseSensitive: true,
      });
    }
  }

  return routes;
}

/** The edge functions of a build, in `.netlify/v1/edge-functions` (https://docs.netlify.com/frameworks-api/). */
const EDGE_FUNCTION = /^vuesho-negotiation(-\d+)?\.mjs$/;

/**
 * Writes the edge functions that apply the negotiated files on Netlify: one per header and expression, declared on the
 * paths of its files and on the header (https://docs.netlify.com/build/edge-functions/declarations/#match-by-headers),
 * so Netlify runs it before its files for a request that matches only. It fetches the other file, which Netlify serves
 * from its files. The file of the page keeps the headers of Netlify's
 * CDN, without `Vary`, since Netlify adds the values of the headers that `Vary` names to the keys of its cache
 * (https://docs.netlify.com/build/caching/caching-overview/), which would keep a copy of every page for each `Accept`
 * of the browsers, while the edge function answers a request with the header before the cache.
 *
 * The declaration names no method, so it covers every method, and the function passes on a request whose method is
 * neither `GET` nor `HEAD`. A declaration takes `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` only
 * (https://docs.netlify.com/build/frameworks/frameworks-api/), and the build of Netlify fails on a manifest of edge
 * functions that names `HEAD` (`methods` in the schema of `@netlify/edge-bundler`, which
 * `validateEdgeFunctionsManifest()` of `@netlify/build` checks).
 *
 * The folder isn't an output of Nitro's preset, so the edge functions of an earlier build are removed first.
 */
export async function writeNetlifyEdgeFunctions(
  rootDir: string,
  negotiations: readonly Negotiation[],
): Promise<void> {
  const dir = path.join(rootDir, ".netlify/v1/edge-functions");
  const earlier = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  for (const file of earlier) if (EDGE_FUNCTION.test(file)) await rm(path.join(dir, file));

  const groups = new Map<string, { header: string; value: string; files: Map<string, string> }>();

  for (const { url, to, header, value } of negotiations) {
    const key = JSON.stringify([header, value]);
    let group = groups.get(key);
    if (!group) {
      group = { header, value, files: new Map() };
      groups.set(key, group);
    }

    group.files.set(url, to);
  }

  if (groups.size === 0) return;

  await mkdir(dir, { recursive: true });

  let index = 0;

  for (const { header, value, files } of groups.values()) {
    // The declaration takes static values only, so it is written out. A path is a pattern of `URLPattern`, whose syntax
    // has characters that an encoded path keeps, like `(` and `*`.
    const config = {
      path: Array.from(files.keys(), (url) => url.replace(/[\\:*?+(){}]/g, "\\$&")),
      header: { [header]: value },
      // A failure serves the page itself, as a request without the header gets it.
      onError: "bypass",
      name: "vuesho negotiation",
      generator: "vuesho",
    };

    const code = `const files = ${JSON.stringify(Object.fromEntries(files))};

export default async (request) => {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const to = files[new URL(request.url).pathname];
  if (to === undefined) return;
  const response = await fetch(new URL(to, request.url), { method: request.method, headers: request.headers });
  const out = new Response(response.body, response);
  out.headers.append("Vary", ${JSON.stringify(header)});
  out.headers.set("Cache-Control", "private");
  return out;
};

export const config = ${JSON.stringify(config, null, 2)};
`;

    const suffix = index === 0 ? "" : `-${index}`;
    await writeFile(path.join(dir, `vuesho-negotiation${suffix}.mjs`), code);
    index++;
  }
}
