import { escapeUTF8 } from "entities/escape";
import type { Load } from "../app/data-routes";
import { collectAssets } from "../assets/client-build";
import { parseAcceptLanguage, findLanguageRedirect } from "../i18n/i18n";
import { parseLocale, toPagePath } from "../i18n/locale";
import {
  DOCUMENT,
  toPageDataPath,
  toSiteDataPath,
  type DocumentPayload,
  type Fallback,
  type SiteData,
} from "../pages/app-data";
import type { PageBodyContent } from "../site/types";
import { toSiteUrl } from "../routes/paths";
import { toNotFoundPath } from "../routes/routes";
import type { Runtime } from "../site/context";
import { createColorModeScript } from "./color-mode";
import { getErrorDetail, VueshoError } from "../site/error";
import { mergeHead, type HeadTag } from "../site/head";
import type { ServerOptions } from "./handler";
import type { RenderOutput } from "./render";

const VOID_TAGS = new Set(["meta", "link", "base"]);
// Browsers don't decode entities inside these tags, so only their closing tag is escaped.
const RAW_TAGS = new Set(["script", "style"]);

function renderAttributes(attrs: HeadTag["attrs"] = {}): string {
  let out = "";

  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false || !/^[^\s"'<>/=]+$/.test(name)) continue;
    out += value === true || value === "" ? ` ${name}` : ` ${name}="${escapeUTF8(value)}"`;
  }

  return out;
}

export const toHtmlJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export function renderHtmlDocument(tags: readonly HeadTag[], body: string): string {
  const renderRootAttributes = (tag: "html" | "body") =>
    renderAttributes(tags.find((each) => each.tag === tag)?.attrs);

  let head = "";

  for (const { tag, attrs, content = "" } of tags) {
    if (!/^[a-z][a-z0-9-]*$/i.test(tag) || tag === "html" || tag === "body") continue;
    head += `<${tag}${renderAttributes(attrs)}>`;
    if (VOID_TAGS.has(tag)) continue;
    head += RAW_TAGS.has(tag)
      ? content.replace(/<\/(script|style)/gi, "<\\/$1")
      : escapeUTF8(content);

    head += `</${tag}>`;
  }

  return `<!DOCTYPE html><html${renderRootAttributes("html")}><head>${head}</head><body${renderRootAttributes("body")}>${body}</body></html>`;
}

export async function renderDocument(
  options: ServerOptions,
  runtime: Runtime,
  {
    pathname,
    shown,
    search,
    request,
    showsError = false,
  }: {
    pathname: string;
    shown: string;
    search: string;
    request: Request;
    showsError?: boolean;
  },
): Promise<Response> {
  const { ctx } = runtime;

  const loaded = new Map<string, Promise<{ value: unknown; shared: boolean }>>();
  const read = (path: string) => {
    let entry = loaded.get(path);
    if (!entry) {
      entry = runtime.routes.readData(path, request);
      loaded.set(path, entry);
    }

    return entry.then(({ value }) => value);
  };

  const load = Object.assign(read, {
    peek: () => undefined,
    forget() {},
    canAnswer: async () => true,
  }) as Load;

  const give = (path: string, value: unknown) => {
    loaded.set(path, Promise.resolve({ value, shared: false }));
  };

  const lang = ctx.getLanguage(pathname);

  const path = toPagePath(ctx.i18n, shown, lang);

  const createRenderError = (error: unknown) =>
    new VueshoError(`The page "${path}" failed to render: ${getErrorDetail(error)}`, {
      cause: error,
    });

  const loadContent = (at: string) =>
    ctx.getContent(at, request).catch((error) => {
      throw createRenderError(error);
    });

  const own = showsError ? undefined : await loadContent(pathname);

  if (!showsError) give(toPageDataPath(path), own);

  const notFound = toNotFoundPath(ctx, lang);
  const content = own ?? (await loadContent(notFound));

  if (!own) give(toPageDataPath(notFound), content);
  if (!content) {
    throw new VueshoError(
      `The not found page of "${lang}", at "${notFound}", returns nothing: its \`data\` function returns the data of every path.`,
    );
  }

  let fallback: Fallback | undefined;
  if (showsError) fallback = "error";
  else if (!own) fallback = "not-found";

  const redirect = (to: string, headers: Record<string, string> = {}) =>
    new Response(null, { status: 302, headers: { ...headers, Location: ctx.addBasePath(to) } });

  const other =
    own || showsError
      ? undefined
      : findLanguageRedirect(
          ctx,
          pathname,
          parseAcceptLanguage(request.headers.get("Accept-Language")),
        );

  if (other !== undefined) {
    const negotiated =
      (ctx.i18n?.hideLocale ?? "never") === "never" &&
      parseLocale(ctx.i18n!, pathname).lang === undefined;
    return redirect(other + search, negotiated ? { Vary: "Accept-Language" } : {});
  }

  let output;
  try {
    const render = options.render ?? (async (): Promise<RenderOutput> => ({ html: "" }));
    output = await render({
      ctx,
      url: toSiteUrl(ctx.base, shown, runtime.trailingSlash) + search,
      path,
      lang,
      load,
      fallback,
    });
  } catch (error) {
    throw createRenderError(error);
  }

  if (output.redirect !== undefined) return redirect(output.redirect);

  const buildErrors = output.buildErrors ?? [];
  const page = own ? path : notFound;
  if (!showsError && buildErrors.length > 0 && ctx.getPageRender(page) === "static") {
    throw new VueshoError(
      `The page "${page}" fails the build:\n${buildErrors.map((error) => `- ${error}`).join("\n")}`,
    );
  }

  const { colorMode } = (await read(toSiteDataPath(lang))) as SiteData;
  const payload: DocumentPayload = {
    lang,
    loaded: {},
    shared: [],
    missing: [],
    fallback,
  };

  for (const [at, entry] of loaded) {
    const { value, shared } = await entry;

    if (value === undefined) payload.missing.push(at);
    else if (shared) payload.shared.push(at);
    else payload.loaded[at] = value;
  }

  const bodies: { module: string; file: string }[] = [];

  const add = (body: PageBodyContent["body"]) => {
    if (body && "module" in body) bodies.push(body);
  };

  if (content.kind === "content") {
    add(content.body);
  } else if (content.kind !== "not-found") {
    for (const { body } of Object.values(content.contentOf ?? {})) add(body);
  }

  const assets = options.assets
    ? await collectAssets(options.assets, output.modules ?? [], bodies)
    : { entry: undefined, css: [], js: [] };

  const ofPage = content.pageData.colorMode;
  const pageColorMode = ofPage
    ? {
        default: ofPage,
        fixed: true as const,
        hotKey: false as const,
        attribute: colorMode.attribute,
      }
    : colorMode;

  const first: HeadTag[] = [
    { tag: "meta", attrs: { charset: "utf-8" } },
    { tag: "meta", attrs: { name: "viewport", content: "width=device-width, initial-scale=1" } },
    createColorModeScript(pageColorMode),
  ];

  const stylesheets = assets.css.map((css): HeadTag =>
    "href" in css
      ? { tag: "link", attrs: { rel: "stylesheet", href: css.href } }
      : { tag: "style", attrs: { "data-vite-dev-id": css.id }, content: css.content },
  );

  const preloads = assets.js.map((href): HeadTag => ({
    tag: "link",
    attrs: { rel: "modulepreload", href },
  }));

  // `crossorigin` lets the app's own request of a shared data route reuse the preload.
  const sharedData = payload.shared.map((at): HeadTag => ({
    tag: "link",
    attrs: { rel: "preload", href: ctx.addBasePath(at), as: "fetch", crossorigin: "anonymous" },
  }));

  const tags = mergeHead(first, content.head ?? [], stylesheets, preloads, sharedData);

  const nonce = /'nonce-([^']+)'/.exec(request.headers.get("Content-Security-Policy") ?? "")?.[1];
  const nonceAttribute = nonce ? ` nonce="${escapeUTF8(nonce)}"` : "";

  const script = assets.entry
    ? `<script type="module"${nonceAttribute} src="${escapeUTF8(assets.entry)}"></script>`
    : "";

  // Vue hydrates a teleport from the first child of its target, so what the app teleports to `body` comes first.
  const root = `<div id="${DOCUMENT.root}">${output.html}</div>`;
  const data = `<script type="application/json" id="${DOCUMENT.payload}"${nonceAttribute}>${toHtmlJson(payload)}</script>`;

  const head = nonce
    ? tags.map((tag) =>
        tag.tag === "script" || tag.tag === "style" || tag.attrs?.rel === "modulepreload"
          ? { ...tag, attrs: { ...tag.attrs, nonce } }
          : tag,
      )
    : tags;
  const document = renderHtmlDocument(head, `${output.teleports ?? ""}${root}${data}${script}`);

  let status = 404;
  if (showsError) status = 500;
  else if (own && own.kind !== "not-found") status = 200;

  return new Response(document, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
