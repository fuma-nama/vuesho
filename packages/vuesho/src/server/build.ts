import { escapeUTF8 } from "entities/escape";
import { PAGE_CHUNKS, parsePageChunkFile } from "../assets/client-build";
import { findLanguageRedirect, matchPreferredLanguage } from "../i18n/i18n";
import { normalizeUrlPath, listServedPaths, toSitePath, toSiteUrl } from "../routes/paths";
import { toNotFoundPath } from "../routes/routes";
import { createStart, type Context } from "../site/context";
import { getErrorDetail, VueshoError, warn } from "../site/error";
import { createQueue } from "../site/queue";
import type { BuildFile, BuildOutput } from "../site/plugin";
import { answerRequest, toSiteEnv, type MiddlewareChanges, type ServerOptions } from "./handler";
import { recordModules } from "../pages/pages";
import { renderHtmlDocument, toHtmlJson } from "./document";
import { extractLinks } from "./html-links";

export interface BuildOptions {
  // Nitro's `prerender.autoSubfolderIndex`, which a preset sets: `x/index.html` rather than `x.html`.
  subfolderIndex?: boolean;
}

export interface PublicOutput {
  write(file: string, content: string | Uint8Array): Promise<void>;
  // Synchronous, since the `links` getter of a hook's output reads the pages with it.
  read(file: string): Uint8Array<ArrayBuffer>;
  remove(file: string): Promise<void>;
  // With the files of `public/` and of the client build.
  list(): Promise<string[]>;
}

// A file the host serves in place of another to a request whose header matches `value`, the anchored expression of a
// `build` hook; `url` and `to` are the URLs of the two files, with the base path.
export interface Negotiation {
  url: string;
  to: string;
  header: string;
  value: string;
}

export interface BuildResult {
  // The URLs of the files the build wrote, with the base path.
  paths: string[];
  // Each file the build generated, by its name in the output, with the path of the site it answers and its type.
  generated: { file: string; path: string; type: string }[];
  // The chunks of `PAGE_CHUNKS` that no file of the build loads, which the server serves (`assets/vite.ts`).
  modules: { file: string; code: string }[];
  negotiated: Negotiation[];
  // The files that the server reads by path, from the folder the site runs in, by the `serverFiles` of the plugins.
  serverFiles: string[];
}

export type Generate = (output: PublicOutput, options: BuildOptions) => Promise<BuildResult>;

// Static hosts serve this file for a URL without a file, at the root and under the prefix of each language.
const NOT_FOUND_FILE = "/404.html";

// The size of the files that a build holds before it awaits their writes. On the Vitest docs, 16 MB lowers the peak of
// the build by about 20 MB against no bound, in the same time, and 64 MB changes nothing.
const WRITE_BUDGET = 16 * 1024 * 1024;

/** The file a static host serves at each URL, of the files of an output. */
function mapServedFiles(files: Iterable<string>): Map<string, string> {
  const served = new Map<string, string>();
  for (const file of files) {
    for (const at of listServedPaths(file)) served.set(at, file);
  }

  return served;
}

/** The first path, and how many more paths there are. */
const summarizePaths = (paths: readonly string[]) =>
  `"${paths[0]}"${paths.length > 1 ? ` and ${paths.length - 1} more paths` : ""}`;

// A response that sets a cookie, or varies with one, differs between readers, so no file stands for it.
const isPerReader = (response: Response) =>
  response.headers.has("Set-Cookie") || /\bcookie\b/i.test(response.headers.get("Vary") ?? "");

function toOutputFile(path: string, type: string, subfolderIndex: boolean): string {
  if (path.endsWith(".html") || !type.includes("html")) return path;
  if (path === "/") return "/index.html";

  return subfolderIndex ? `${path}/index.html` : `${path}.html`;
}

// A static host can't redirect, so it serves this page. A redirect to the reader's language has a location per tag,
// which a script picks from `navigator.languages` with the function the server negotiates with.
function redirectPage(
  ctx: Context,
  location: string,
  choices?: readonly (readonly [tag: string, location: string])[],
) {
  const { pathname } = new URL(location, "http://localhost");
  // A redirect rule can send a path to another site, or outside the base path, which is then the canonical URL.
  const inSite = URL.canParse(location) ? undefined : toSitePath(pathname, ctx.base);
  const { baseUrl } = ctx.site;

  let canonical = location;
  if (inSite !== undefined) canonical = ctx.absoluteUrl(inSite);
  else if (baseUrl) canonical = new URL(location, baseUrl).href;

  const href = escapeUTF8(location);
  const negotiate = choices && {
    tag: "script",
    content: `location.replace((${matchPreferredLanguage.toString()})(navigator.languages||[navigator.language],${toHtmlJson(choices)},${toHtmlJson(location)})+location.search+location.hash)`,
  };

  return renderHtmlDocument(
    [
      { tag: "html", attrs: { lang: ctx.getSite(ctx.defaultLanguage).lang } },
      { tag: "meta", attrs: { charset: "utf-8" } },
      ...(negotiate ? [negotiate] : []),
      { tag: "meta", attrs: { "http-equiv": "refresh", content: `0; url=${location}` } },
      { tag: "link", attrs: { rel: "canonical", href: canonical } },
      { tag: "title", content: location },
    ],
    `<a href="${href}">${href}</a>`,
  );
}

export async function buildSite(
  options: ServerOptions,
  output: PublicOutput,
  { subfolderIndex: ofPreset = true }: BuildOptions = {},
): Promise<BuildResult> {
  const runtime = await (options.start ?? createStart(options.site, toSiteEnv(options)))();
  const { ctx, routes, plugins } = runtime;
  const fetch = (request: Request, changes?: MiddlewareChanges) =>
    answerRequest(options, runtime, request, changes);

  // A host serves the URL `/x/` from `x/index.html` only.
  const subfolderIndex = ofPreset || runtime.trailingSlash;

  // A static host answers with a 404 whatever needs a server, so a static output fails on it, naming each.
  if (routes.isStatic) {
    const { ownPlugins, content } = runtime;
    const issues: string[] = [];

    if (ctx.i18n?.hideLocale === "always") {
      issues.push(
        '`i18n.hideLocale` is "always", so a URL shows its page in the language of the reader\'s cookie: use "default-locale" or "never", which give each language its own URLs.',
      );
    }

    for (const key of content.audienceKeys) {
      // A package can give the source its `audience`, like the preview of Sanity, so the fix names both.
      issues.push(
        `The source${key === undefined ? "" : ` "${key}"`} has an \`audience\`, so its files depend on each request, which a static output never receives: leave out its \`audience\`, or the option that gives it one, or give the site a server.`,
      );
    }

    // A site sets the routes of a plugin through its options, and a built-in plugin renders a route on demand only when
    // a page it lists does, whose own issue gives the fix.
    const ofSite = new Set(ownPlugins.map((plugin) => plugin.name));
    const fix =
      "change the plugin or its options so that it needs no server, or leave the plugin out of the site";

    const describeOnDemand = (owner: string, plugin: string) =>
      ofSite.has(plugin)
        ? `${owner} renders on demand: ${fix}.`
        : `${owner} renders on demand, since a page it lists does.`;

    const entries = routes.listAll();

    for (const { route, owner, plugin } of entries) {
      if (route?.render !== "dynamic") continue;

      issues.push(
        plugin === undefined
          ? `${owner} renders on demand at "${route.path}": give it \`render: "static"\`, with \`staticParams\` for its params.`
          : describeOnDemand(owner, plugin),
      );
    }

    const pages = new Set<string>();
    for (const page of ctx.getLoader().getPages()) pages.add(page.url);
    for (const route of ctx.getPageRoutes()) {
      for (const page of route.pages) pages.add(page.path);
    }

    for (const path of pages) {
      if (routes.getPageRender(path) !== "dynamic") continue;

      issues.push(
        `The route rules exclude the page "${path}" from prerendering: remove its \`prerender: false\` rule.`,
      );
    }

    for (const { server, render, owner, plugin } of entries) {
      if (!server) continue;

      const methods = Object.keys(server).filter(
        (key) => /^[A-Z]+$/.test(key) && key !== "GET" && key !== "HEAD" && key !== "ALL",
      );

      if (render === "dynamic") {
        issues.push(describeOnDemand(owner, plugin!));
      } else if (methods.length > 0) {
        issues.push(`${owner} handles ${methods.join(", ")}, which only a server answers: ${fix}.`);
      }
    }

    if (issues.length > 0) {
      throw new VueshoError(
        `The output is static, so no server renders on demand, and the site needs one:\n${issues.map((issue) => `- ${issue}`).join("\n")}\nOr give the site a server: remove \`static: true\` or the static preset from \`nitro\` in \`vite.config.ts\`.`,
      );
    }
  }

  // A host serves a file the output has before the build, like one of `public/`, before the server, so it wins over
  // the response at its path. Nitro copies `public/` before the build runs (`vite/nitro.ts`).
  const before = new Set(await output.list());
  const written = new Map<string, string>();
  // The render of the pages runs on promises that settle at once and never lets the event loop reach its I/O, so the
  // writes the build starts progress only once it awaits them. It awaits them once their files pass a budget, so it
  // writes in batches and holds a bounded part of the output, and every write is done before anything reads it.
  let writes: Promise<void>[] = [];
  let pending = 0;
  const generated: BuildResult["generated"] = [];
  const write = async (
    path: string,
    file: string,
    content: string | Uint8Array,
    from: string,
    type = "text/html; charset=utf-8",
  ) => {
    if (before.has(file.slice(1))) return false;

    if (written.has(file)) {
      throw new VueshoError(`${from} writes "${file}", which the build has written already.`);
    }

    written.set(file, path);
    generated.push({ file: file.slice(1), path, type });

    const done = output.write(file.slice(1), content);
    // The build awaits it with the others, so a failure fails the build there, and isn't unhandled before.
    done.catch(() => {});
    writes.push(done);
    pending += content.length;

    if (pending > WRITE_BUDGET) {
      // Taken out before it is awaited, so the writes that other requests start in the meantime go into the next batch.
      const batch = writes;
      writes = [];
      pending = 0;
      await Promise.all(batch);
    }

    return true;
  };

  const toUrlPath = (path: string) => toSiteUrl(ctx.base, path, runtime.trailingSlash);
  const createRequest = (path: string, headers?: HeadersInit) =>
    new Request(`http://localhost${toUrlPath(path)}`, { headers });

  const byReaderPaths: string[] = [];
  const changedBy = new Map<string, Set<string>>();
  // The modules of the pages the files of the build use.
  const used = new Set<string>();
  const get = async (path: string) => {
    const modules = new Set<string>();

    // Only a static build collects what its middleware changed, which no request of its output runs.
    const response = await recordModules(modules, () =>
      fetch(
        createRequest(path),
        routes.isStatic
          ? (plugin) => {
              let paths = changedBy.get(plugin);
              if (!paths) {
                paths = new Set();
                changedBy.set(plugin, paths);
              }

              paths.add(path);
            }
          : undefined,
      ),
    );

    return { response, use: () => modules.forEach((module) => used.add(module)) };
  };

  // Every request of the build reads the content the site started with. What the plugins started with the site's
  // `signal`, like a watcher, stops once the files are generated.
  const files = runtime.run({ refresh: false }, async () => {
    // The pages of a file with params share its module, with the content of every value, which a generated page makes
    // public, so a route rule that renders some of them on demand would leave their content in the public output. A
    // page of another language with the same params shows the content of a generated page.
    if (!routes.isStatic) {
      const contentPages = ctx.getLoader().getPages();
      const generatedPages = contentPages.map(
        (page) => routes.getPageRender(page.url) === "static",
      );

      if (generatedPages.includes(true) && generatedPages.includes(false)) {
        const byFile = new Map<string, { url: string; params: string; generated: boolean }[]>();

        for (const [i, page] of contentPages.entries()) {
          const generated = generatedPages[i]!;
          const body = await ctx.getPageBody(page);
          if (!body || !("file" in body)) continue;

          const params = JSON.stringify(Object.entries(page.params ?? {}).sort());
          let ofFile = byFile.get(body.file);
          if (!ofFile) {
            ofFile = [];
            byFile.set(body.file, ofFile);
          }

          ofFile.push({ url: page.url, params, generated });
        }

        for (const [module, ofFile] of byFile) {
          // The module of a file of a collection has the query of the collection.
          const file = module.split("?")[0];
          // The params of the generated pages, and the first of them.
          const values = new Set<string>();
          let other: string | undefined;

          for (const each of ofFile) {
            if (!each.generated) continue;
            other ??= each.url;
            values.add(each.params);
          }

          const onDemand = ofFile.find((each) => !each.generated && !values.has(each.params));
          if (!onDemand || other === undefined) continue;

          // Only a route rule renders one page of a file apart from the others.
          const rule = routes.prerenderRule(onDemand.url);
          const split = rule
            ? `The route rule "${rule.pattern}" renders "${onDemand.url}" on demand, while the build generates "${other}"`
            : `The route rule "${routes.prerenderRule(other)!.pattern}" generates "${other}", while "${onDemand.url}" renders on demand`;

          throw new VueshoError(
            `${split}, and both are pages of "${file}": the pages of a file share its module, which a page the build generates makes public, with the content of every page. Give the pages of the file the same \`prerender\`, or write the content of "${onDemand.url}" in a file of its own.`,
          );
        }
      }
    }

    // The paths the build requests, and those of `prerender: true` rules that nothing answers, which a hook must emit.
    const generatedPaths = await routes.listGenerated();
    const notFoundPages = new Set(ctx.languages.map((lang) => toNotFoundPath(ctx, lang)));

    const listed = new Set<string>();
    for (const path of generatedPaths.paths) if (!notFoundPages.has(path)) listed.add(path);

    // The root of the site and of each language redirect to a home when no page is there.
    const addRoot = (path: string) => {
      if (
        !routes.resolve(normalizeUrlPath(path)) &&
        findLanguageRedirect(ctx, path) !== undefined
      ) {
        listed.add(path);
      }
    };

    addRoot("/");
    for (const lang of ctx.languages) addRoot(ctx.localizePath(lang, "/"));

    const unanswered: string[] = [];

    for (const path of generatedPaths.rules) {
      if (listed.has(path) || routes.prerenderRule(path)?.prerender === false) continue;

      const answered =
        routes.resolve(path) !== undefined ||
        findLanguageRedirect(ctx, path) !== undefined ||
        (await routes.find(path, "GET")).handler !== undefined;

      if (answered) listed.add(path);
      else unanswered.push(path);
    }

    const paths = [...listed].filter((path) => routes.prerenderRule(path)?.prerender !== false);

    const pages: { file: string; path: string }[] = [];

    const generatePath = async (path: string) => {
      const { response, use } = await get(path);

      if (isPerReader(response)) {
        byReaderPaths.push(path);
        return;
      }

      const location = response.headers.get("Location");

      if (response.status >= 300 && response.status < 400 && location) {
        // A redirect that varies with `Accept-Language` has a location per language.
        const byLanguage = /\baccept-language\b/i.test(response.headers.get("Vary") ?? "");
        const choices = byLanguage
          ? await Promise.all(
              ctx.languages.map(async (lang) => {
                const tag = ctx.getSite(lang).lang;
                const other = await fetch(createRequest(path, { "Accept-Language": tag }));
                return [tag, other.headers.get("Location") ?? location] as const;
              }),
            )
          : undefined;

        const file = toOutputFile(path, "text/html", subfolderIndex);
        await write(path, file, redirectPage(ctx, location, choices), `The redirect at "${path}"`);
        return;
      }

      if (response.status !== 200) {
        throw new VueshoError(
          `"${path}" responds with the status ${response.status}: the build generates it.`,
        );
      }

      const type = response.headers.get("Content-Type") ?? "";
      // A host serves a file with the type of its name, so a file without an extension loses the type of its response.
      if (!/\.[a-z0-9]+$/i.test(path.slice(path.lastIndexOf("/"))) && !type.includes("html")) {
        const slash = runtime.trailingSlash
          ? `, and a static host serves it at "${path}" only, while \`trailingSlash\` ends its URL with a slash`
          : "";
        warn(
          `"${path}" responds with "${type}" and its path has no extension: a host serves its file by its name, without that type${slash}. Give its route a path with an extension, like "${path}.json".`,
        );
      }

      const file = toOutputFile(path, type, subfolderIndex);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!(await write(path, file, bytes, `"${path}"`, type))) return;

      use();
      if (type.includes("html")) pages.push({ file, path });
    };

    // Pages render on this thread, so rendering several at once is no faster. But while a page waits for work done
    // elsewhere, like its Open Graph image, which Takumi draws on libuv's thread pool, other pages can render. The pool
    // has 4 threads (https://docs.libuv.org/en/v1.x/threadpool.html), so more requests at once would only wait for it,
    // and there are never more than the machine's cores. On the tsdown docs, this took generation from 7.0 s to about
    // 3 s, and 16 requests were no faster unless the pool had 16 threads.
    const queueRequest = createQueue(Math.min(4, navigator.hardwareConcurrency));
    await Promise.all(paths.map((path) => queueRequest(() => generatePath(path))));

    // Requests end in any order, so the lists go back to the order of `paths`, which keeps the output the same from one
    // build to the next.
    const pathIndexes = new Map<string, number>();
    for (const [i, path] of paths.entries()) pathIndexes.set(path, i);
    const comparePaths = (a: string, b: string) =>
      (pathIndexes.get(a) ?? paths.length) - (pathIndexes.get(b) ?? paths.length);
    generated.sort((a, b) => comparePaths(a.path, b.path));
    pages.sort((a, b) => comparePaths(a.path, b.path));
    byReaderPaths.sort(comparePaths);

    // The not found page of each language, which a host serves at any URL without a file, so its relative links have
    // no single target, and the links of the build leave them out.
    const notFoundFiles = new Set([
      NOT_FOUND_FILE,
      ...ctx.languages.map((lang) => ctx.localizePath(lang, NOT_FOUND_FILE)),
    ]);

    for (const file of notFoundFiles) {
      if (written.has(file) || routes.prerenderRule(file)?.prerender === false) continue;

      const { response, use } = await get(file);
      if (response.status !== 404) continue;

      if (isPerReader(response)) {
        byReaderPaths.push(file);
        continue;
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (await write(file, file, bytes, `"${file}"`)) use();
    }

    // A static host that reads no route rules serves a page that redirects, where the site has none.
    for (const [path, to] of Object.entries(options.redirects ?? {})) {
      const file = toOutputFile(path, "text/html", subfolderIndex);
      if (!written.has(file)) {
        await write(path, file, redirectPage(ctx, to), `The redirect rule of "${path}"`);
      }
    }

    if (routes.isStatic) {
      // A static host serves only the files of the build, and runs no middleware for a request.
      if (byReaderPaths.length > 0) {
        warn(
          `The output is static, and ${summarizePaths(byReaderPaths)} respond with \`Set-Cookie\` or vary with \`Cookie\`, so no file can stand for them, and a static host answers them with a 404.`,
        );
      }

      for (const [plugin, paths] of changedBy) {
        warn(
          `The output is static, so no middleware runs for a request: the middleware of "${plugin}" changed the status or the headers of ${summarizePaths([...paths].sort(comparePaths))} while the build generated them, which a file doesn't keep. A middleware runs on a server, for the pages it renders on demand.`,
        );
      }
    }

    await Promise.all(writes);

    // Before the `build` hooks, so their output lists only the files a host serves. A page that renders on demand
    // reaches middleware, so its content is no file of the build: a chunk of `PAGE_CHUNKS` is public only when a file
    // of the build loads it, and the others leave the output for the server. A static output has no server, so it keeps
    // every chunk.
    const { assets } = options;
    const unused = routes.isStatic ? [] : (assets?.findUnusedPageChunks?.(used) ?? []);
    const modules: BuildResult["modules"] = [];

    if (assets && unused.length > 0) {
      // The server serves a chunk from a URL of the site, from which it loads the chunks of the app by relative URLs.
      const app = (await assets.getModuleFiles(assets.app))?.js ?? [];
      const onSite = (url: string) => url.startsWith(ctx.base);
      if (!unused.every(onSite) || !app.every(onSite)) {
        throw new VueshoError(
          "The server serves the modules of the pages that render on demand, which load the scripts of the app by relative URLs on the site, while `experimental.renderBuiltUrl` of the Vite config moves those scripts to another origin: return nothing from it for a `.js` file, or let the build generate every page.",
        );
      }

      const decoder = new TextDecoder();

      for (const url of unused) {
        const file = parsePageChunkFile(url)!;
        modules.push({ file, code: decoder.decode(output.read(PAGE_CHUNKS + file)) });
        await output.remove(PAGE_CHUNKS + file);
      }
    }

    const negotiated: Negotiation[] = [];
    // The files the `build` hooks emit.
    const emitted = new Set<string>();

    if (plugins.some((plugin) => plugin.build)) {
      // The links of the generated pages, read once a hook asks. The HTML of a route without a page, like a file a
      // plugin serves, is no page, as link validation reads them.
      let links: BuildOutput["links"] | undefined;
      const createBuildFile = (file: string): BuildFile => ({
        path: written.get(`/${file}`) ?? `/${file}`,
        file,
        bytes: async () => output.read(file),
        text: async () => new TextDecoder().decode(output.read(file)),
      });

      const buildFiles = (await output.list()).sort().map(createBuildFile);
      const servedFiles = mapServedFiles(buildFiles.map(({ file }) => file));

      for (const plugin of plugins) {
        if (!plugin.build) continue;

        const emits: Promise<void>[] = [];
        const own: BuildFile[] = [];

        await plugin.build.call(ctx, {
          // A hook sees the files written before it, and the files it emits reach only the hooks after it.
          files: Object.freeze([...buildFiles]),
          get links() {
            if (links) return links;

            const out: { href: string; fromPathname: string }[] = [];

            for (const { file, path } of pages) {
              if (!ctx.getPageRender(path)) continue;

              for (const href of extractLinks(output.read(file.slice(1)))) {
                out.push({ href, fromPathname: path });
              }
            }

            links = Object.freeze(out);
            return links;
          },
          negotiate(file, alternate, { header, value }) {
            // Each host matches the expression with its own engine once deployed, so one JavaScript can't read fails
            // now.
            const whole = `^(?:${value})$`;

            try {
              new RegExp(whole);
            } catch (error) {
              throw new VueshoError(
                `The plugin "${plugin.name}" negotiates "${file.path}" on \`${header}\` with the value ${JSON.stringify(value)}, which is no regular expression: ${getErrorDetail(error)}.`,
              );
            }

            negotiated.push({
              url: toUrlPath(file.path),
              to: toUrlPath(alternate.path),
              header,
              value: whole,
            });
          },
          emitFile(file, content) {
            const path = `/${file.replace(/^\/+/, "")}`;
            const at = listServedPaths(path.slice(1));
            // An emitted file has no route on the server, so one that a rule excludes would be in no output.
            const excluded = at.find((each) => routes.prerenderRule(each)?.prerender === false);
            if (excluded !== undefined) {
              throw new VueshoError(
                `The plugin "${plugin.name}" emits "${path}", which the route rules exclude from prerendering, and no server serves it: add the rule \`"${excluded}": { prerender: true }\` to \`routeRules\`.`,
              );
            }

            // A page or a file of `public/` keeps its path, and a later file replaces one that a hook emitted.
            const taken = at.find((each) => {
              const other = servedFiles.get(each);
              return other !== undefined && !emitted.has(`/${other}`);
            });
            if (taken !== undefined) {
              const other = servedFiles.get(taken)!;
              throw new VueshoError(
                `The plugin "${plugin.name}" emits "${path}", which the output has already${other === path.slice(1) ? "" : `: "${other}" is served at "${taken}"`}. Emit it at another path.`,
              );
            }

            for (const each of at) {
              const other = servedFiles.get(each);
              if (other === undefined) continue;

              emitted.delete(`/${other}`);
              for (const list of [buildFiles, own]) {
                const i = list.findIndex((file) => file.file === other);
                if (i !== -1) list.splice(i, 1);
              }
              for (const served of listServedPaths(other)) {
                if (servedFiles.get(served) === other) servedFiles.delete(served);
              }
              if (other !== path.slice(1)) emits.push(output.remove(other));
            }

            for (const each of at) servedFiles.set(each, path.slice(1));
            emitted.add(path);
            own.push(createBuildFile(path.slice(1)));

            const writing = output.write(path.slice(1), content);
            emits.push(writing);

            return writing;
          },
        } satisfies BuildOutput);

        await Promise.all(emits);
        buildFiles.push(...own);
      }
    }

    // A `prerender: true` rule that no route answers must match a file of the build or one a hook emitted.
    const files = new Set(written.values());
    for (const path of emitted) {
      for (const at of listServedPaths(path.slice(1))) files.add(at);
    }

    const missing = unanswered.filter((path) => !files.has(path));
    if (missing.length > 0) {
      const many = missing.length > 1;
      throw new VueshoError(
        `${missing.map((path) => `"${path}"`).join(", ")} ${many ? "have" : "has"} a \`prerender: true\` rule, and no route or plugin gives ${many ? "them" : "it"}: add a route, emit ${many ? "them" : "it"} from a \`build\` hook, or remove the rule.`,
      );
    }

    const outputPaths = new Set<string>();
    for (const { path } of generated) outputPaths.add(path);
    for (const path of emitted) outputPaths.add(path);

    const serverFiles = await Promise.all(
      runtime.plugins.map(async (plugin) => (await plugin.serverFiles?.call(ctx)) ?? []),
    );

    return {
      paths: Array.from(outputPaths, (path) => toSiteUrl(ctx.base, path)),
      generated,
      modules,
      negotiated,
      serverFiles: serverFiles.flat(),
    };
  });

  return files.finally(() => runtime.controller.abort());
}
