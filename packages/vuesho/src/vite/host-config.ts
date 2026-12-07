import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NitroModule } from "nitro/types";
import { decodePath, encodePath, escapeRegExp, unescapeSitePath } from "../routes/paths";
import type { BuildResult, Negotiation } from "../server/build";
import { ON_AZURE, ON_CLOUDFLARE_WORKERS, ON_NETLIFY, ON_VERCEL } from "../host-presets";
import { resolveBuiltFile } from "./deps";

type Nitro = Parameters<NitroModule["setup"]>[0];

function ensureVercelConfig(options: Nitro["options"]) {
  options.vercel ??= {};
  options.vercel.config ??= { version: 3 };
  return options.vercel.config;
}

// The presets of Vercel and Azure read Nitro's private `_prerenderedRoutes`, which only its prerenderer fills.
export async function applyGeneratedFiles(
  nitro: Nitro,
  files: BuildResult["generated"],
): Promise<void> {
  const { options } = nitro;

  if (ON_VERCEL.has(options.preset)) {
    // As the preset writes the overrides for its prerenderer (`getPrerenderOverrides()`,
    // https://vercel.com/docs/build-output-api/configuration#overrides).
    const overrides: Record<string, { path?: string; contentType?: string }> = {};
    // Nitro gives `baseURL` with a slash at each end.
    const prefix = options.baseURL.replace(/^\//, "");

    for (const { file, path: at, type } of files) {
      const key = prefix + unescapeSitePath(file);
      const url = (prefix + unescapeSitePath(at).replace(/^\//, "")).replace(/\/$/, "");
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
    options.azure ??= {};
    options.azure.config ??= {};

    const config = options.azure.config;
    const routes = (config.routes ?? []) as { route: string }[];

    // As `writeSWARoutes()` of the preset writes them for its prerenderer: without them, a request of `/x` falls back
    // to the function.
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
    // Without a generated home page, `writeSWARoutes()` writes an empty `index.html`, and the hooks of the preset run
    // before those of Nitro's modules.
    const file = path.join(options.output.publicDir, "index.html");
    const home = await readFile(file);
    nitro.hooks.hook("compiled", () => writeFile(file, home));
  }
}

// Cloudflare serves a file of the assets before the Worker whatever the headers of the request, and runs the Worker
// first only by path (https://developers.cloudflare.com/workers/static-assets/binding/#run_worker_first).
export function applyNegotiations({ options }: Nitro, negotiations: readonly Negotiation[]): void {
  if (negotiations.length === 0) return;

  if (ON_VERCEL.has(options.preset)) {
    const config = ensureVercelConfig(options);

    // Nitro's type of a route leaves out `has` and `caseSensitive` of the Build Output API, which it writes as they
    // are.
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

// The longest `src` that Vercel takes (`routesSchema` of `@vercel/routing-utils`).
const MAX_SOURCE = 4096;

export interface VercelRoute {
  src: string;
  dest?: string;
  has?: { type: "header"; key: string; value: string }[];
  headers: Record<string, string>;
  continue: true;
  caseSensitive: true;
}

const toVercelSource = (branches: readonly string[]) => `^(${branches.join("|")})/?$`;
const EMPTY_SOURCE_LENGTH = toVercelSource([]).length;
const MATCHED_PATH = "$1";

// Vercel takes 2,048 routes per deployment, so the files of one rule share their routes.
export function createVercelRoutes(negotiations: readonly Negotiation[]): VercelRoute[] {
  const groups = new Map<
    string,
    { header: string; value: string; dest: string; paths: string[] }
  >();

  for (const { url, to, header, value } of negotiations) {
    const pathWithoutSlash = url.endsWith("/") ? url.slice(0, -1) : url;
    const dest = to.startsWith(pathWithoutSlash)
      ? `${MATCHED_PATH}${to.slice(pathWithoutSlash.length)}`
      : to;
    const key = JSON.stringify([header, value, dest]);
    let group = groups.get(key);
    if (!group) {
      group = { header, value, dest, paths: [] };
      groups.set(key, group);
    }

    const sitePath = pathWithoutSlash && decodePath(pathWithoutSlash);
    const decoded = sitePath ? unescapeSitePath(sitePath) : pathWithoutSlash;
    // Vercel doesn't document whether `src` matches the decoded or the encoded path
    // (https://vercel.com/docs/build-output-api/configuration#routes), and `vercel dev` matches it encoded
    // (`devRouter()` of `packages/cli/src/util/dev/router.ts` of `vercel/vercel`).
    const encoded = sitePath ? encodePath(sitePath) : pathWithoutSlash;
    group.paths.push(escapeRegExp(decoded));
    if (encoded !== decoded) group.paths.push(escapeRegExp(encoded));
  }

  const routes: VercelRoute[] = [];

  for (const { header, value, dest, paths } of groups.values()) {
    const sources: string[] = [];
    let branches: string[] = [];
    let length = EMPTY_SOURCE_LENGTH;

    for (const branch of paths) {
      if (branches.length > 0 && length + "|".length + branch.length > MAX_SOURCE) {
        sources.push(toVercelSource(branches));
        branches = [];
        length = EMPTY_SOURCE_LENGTH;
      }

      if (branches.length > 0) length += "|".length;
      length += branch.length;
      branches.push(branch);
    }

    if (branches.length > 0) sources.push(toVercelSource(branches));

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

const EDGE_FUNCTION = /^vuesho-negotiation(-\d+)?\.mjs$/;

// Netlify's build fails on a manifest of edge functions that names `HEAD` (`validateEdgeFunctionsManifest()` of
// `@netlify/build`), so the declaration names no method. The file keeps no `Vary`, since Netlify keys its cache by the
// headers that `Vary` names (https://docs.netlify.com/build/caching/caching-overview/).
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
