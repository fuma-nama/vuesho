// Ported from `packages/openapi/src/server/proxy.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.

import type { LookupFunction } from "node:net";
import type { Readable, Transform } from "node:stream";
import type { Document, ServerObject } from "./types";
import { dereferenceBundledDocument } from "@vuesho/api-docs/json-schema";
import { createCache } from "vuesho/config";
import { methodKeys } from "./document/schema";
import type { OpenAPIServer } from "./server";

const methods = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD"] as const;

// https://fetch.spec.whatwg.org/#redirect-status
const redirectStatus = new Set([301, 302, 303, 307, 308]);
const maxRedirects = 20;

class ProxyError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

type Handler = (req: Request) => Promise<Response>;
type OriginMatcher = string | RegExp;

function matchOrigin(origin: string, matcher: OriginMatcher): boolean {
  if (typeof matcher === "string") return matcher === origin;
  // A regex with the `g` or `y` flag keeps `lastIndex` between calls, so it is reset to give the same result each
  // time.
  matcher.lastIndex = 0;
  return matcher.test(origin);
}

export interface Proxy extends Record<(typeof methods)[number], Handler> {
  handle: Handler;
}

/** The origins the proxy may reach: a list of trusted origins, or `"public"`. */
export type AllowedOrigins = OriginMatcher[] | "public";

export interface ProxyOptions {
  /** Whether to allow the proxied request. A refused request gets a 403. */
  filterRequest?: (request: Request) => boolean;

  /**
   * Replaces the proxied request or response with yours.
   */
  overrides?: {
    request?: (request: Request) => Request;
    response?: (response: Response) => Response;
  };
}

export type CreateProxyOptions = ProxyOptions &
  (
    | {
        /** The documents of `createOpenAPI()`, whose servers the proxy reaches by default. */
        openapi: OpenAPIServer;
        /** Origins the proxy may forward requests to, or `"public"` for any non-private host. */
        allowedOrigins?: AllowedOrigins;
      }
    | {
        openapi?: undefined;
        /** Origins the proxy may forward requests to, or `"public"` for any non-private host. */
        allowedOrigins: AllowedOrigins;
      }
  );

/**
 * Creates a proxy served outside the site, like a function of your host, whose URL `proxy: { url }` of
 * `openapiPlugin()` names. The requests of the playground to APIs that don't allow requests from your site go through
 * it.
 */
export function createProxy({ openapi, ...options }: CreateProxyOptions): Proxy {
  return buildProxy({
    ...options,
    documents: async () => (openapi ? Object.values(await openapi.getAll()) : []),
  });
}

/** By default, the proxy reaches the origins of the `servers` of `documents`. */
export function buildProxy({
  allowedOrigins,
  documents,
  filterRequest,
  overrides,
}: ProxyOptions & {
  allowedOrigins?: AllowedOrigins;
  documents: () => Promise<Document[]>;
}): Proxy {
  // Listed origins are trusted with the cookies of your site.
  const trusted = Array.isArray(allowedOrigins);
  const isPublic = allowedOrigins === "public";
  const handlers: Partial<Proxy> = {
    handle: handler,
  };

  function isAllowed(url: URL, matchers: OriginMatcher[] | undefined): boolean {
    if (matchers) return matchers.some((matcher) => matchOrigin(url.origin, matcher));
    return url.protocol === "http:" || url.protocol === "https:";
  }

  async function handler(req: Request): Promise<Response> {
    const reqUrl = new URL(req.url);
    const searchParams = reqUrl.searchParams;
    const rawUrl = searchParams.get("url");

    if (!rawUrl)
      return Response.json(
        "[Vuesho] The proxy needs the URL to reach in the `url` query parameter.",
        {
          status: 400,
        },
      );

    const targetUrl = URL.parse(rawUrl);
    if (!targetUrl)
      return Response.json("[Vuesho] The `url` query parameter of the proxy isn't a URL.", {
        status: 400,
      });

    // The origins the proxy may reach, or `undefined` for any public one.
    let matchers: OriginMatcher[] | undefined;
    try {
      if (Array.isArray(allowedOrigins)) matchers = allowedOrigins;
      else if (!isPublic)
        matchers = (
          await Promise.all(
            (await documents()).map((document) =>
              originsCache([document], () => collectOrigins(document)),
            ),
          )
        ).flat();
    } catch (e) {
      return Response.json(
        `[Vuesho] The proxy can't read the OpenAPI documents: ${e instanceof Error ? e.message : "unknown reason"}`,
        { status: 500 },
      );
    }
    if (!isAllowed(targetUrl, matchers)) {
      return Response.json(`[Vuesho] The proxy doesn't allow the origin "${targetUrl.origin}".`, {
        status: 400,
      });
    }

    try {
      const proxied = await rewriteRequest(req, targetUrl, searchParams);
      if (filterRequest && !filterRequest(proxied)) {
        return Response.json("[Vuesho] The proxy doesn't allow this request.", {
          status: 403,
        });
      }

      return await proxyFetch(proxied, matchers);
    } catch (e) {
      // `fetch()` wraps connection errors.
      const err = e instanceof Error && e.cause instanceof ProxyError ? e.cause : e;
      if (err instanceof ProxyError) {
        return Response.json(`[Vuesho] ${err.message}`, { status: err.status });
      }

      return Response.json(
        `[Vuesho] The proxy failed to send the request: ${err instanceof Error ? err.message : "unknown reason"}`,
        {
          status: 500,
        },
      );
    }
  }

  async function proxyFetch(
    initial: Request,
    matchers: OriginMatcher[] | undefined,
  ): Promise<Response> {
    const send: Fetch = isPublic ? await getPublicFetch() : fetch;
    let method = initial.method;
    let url = new URL(initial.url);
    const headers = new Headers(initial.headers);
    // `fetch()` sets it from the body, and Node.js appends it to a forwarded one, giving "5, 5".
    headers.delete("content-length");
    let body = initial.body ? await initial.arrayBuffer() : undefined;

    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      const response = await send(url, {
        method,
        headers,
        body,
        cache: "no-cache",
        redirect: "manual",
        signal: initial.signal,
      });

      const location = response.headers.get("location");
      if (!redirectStatus.has(response.status) || !location) return rewriteResponse(response, url);
      await response.body?.cancel();

      const next = new URL(location, url);
      if (!isAllowed(next, matchers)) {
        throw new ProxyError(
          `The proxy doesn't allow the origin "${next.origin}" of the redirect.`,
        );
      }

      // As with `fetch()`, credentials aren't sent to other origins.
      if (next.origin !== url.origin) {
        headers.delete("authorization");
        headers.delete("proxy-authorization");
        headers.delete("cookie");
      }

      // As with `fetch()`, 301 and 302 turn a POST into a GET without a body, and 303 does so to anything but GET and
      // HEAD.
      switch (response.status) {
        case 301:
        case 302:
          if (method !== "POST") break;
        case 303:
          if (method === "GET" || method === "HEAD") break;
          method = "GET";
          body = undefined;
          headers.delete("content-type");
          break;
      }

      url = next;
    }

    throw new ProxyError("The proxy followed too many redirects.", 508);
  }

  async function rewriteRequest(
    request: Request,
    url: URL,
    searchParams: URLSearchParams,
  ): Promise<Request> {
    const headers = new Headers(request.headers);
    headers.delete("origin");
    // Only listed origins are trusted with the cookies of your site.
    if (!trusted) headers.delete("cookie");
    const cookie = searchParams.get("cookie");
    if (cookie) headers.set("Cookie", cookie);
    // The playground sends a POST with the method in `method`.
    const method = searchParams.get("method") ?? request.method;
    const body = await request.arrayBuffer();

    let proxied: Request;
    try {
      proxied = new Request(url, {
        method,
        cache: "no-cache",
        headers,
        body: body.byteLength > 0 ? body : null,
        // The upstream request stops when the client disconnects.
        signal: request.signal,
      });
    } catch (e) {
      // `fetch()` throws for a body with GET, or for the methods it forbids.
      throw new ProxyError(
        `The proxy can't send the request: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    return overrides?.request ? overrides.request(proxied) : proxied;
  }

  async function rewriteResponse(response: Response, url: URL): Promise<Response> {
    if (overrides?.response) {
      response = overrides.response(response);
    }

    // `Response` accepts only statuses from 200 to 599.
    if (response.status < 200 || response.status > 599) {
      await response.body?.cancel();
      throw new ProxyError(
        `The API responded through the proxy with the unsupported status ${response.status}.`,
        502,
      );
    }

    const headers = new Headers();
    response.headers.forEach((value, key) => {
      if (key.startsWith("access-control-")) return;
      switch (key) {
        case "set-cookie":
          if (!trusted) return;
          break;
        // `fetch()` already decoded the body, so the upstream `content-encoding` and `content-length` no longer
        // describe the bytes forwarded. Kept, they make the browser decode plain data again
        // (ERR_CONTENT_DECODING_FAILED).
        case "content-encoding":
        case "content-length":
        case "alt-svc":
        case "clear-site-data":
        case "nel":
        case "refresh":
        case "report-to":
        case "reporting-endpoints":
        case "set-login":
        case "strict-transport-security":
          return;
      }

      headers.append(key, value);
    });

    headers.set("X-Forwarded-Host", url.href);
    // Proxied content is served from your origin, so it must not run scripts when opened as a page.
    headers.append("Content-Security-Policy", "sandbox");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  for (const key of methods) {
    handlers[key] = handler;
  }

  return handlers as Proxy;
}

type Fetch = (
  url: URL,
  init: RequestInit & { method: string; headers: Headers; body?: ArrayBuffer },
) => Promise<Response>;

// The loopback, private, link-local, CGNAT and reserved ranges, IPv4-mapped IPv6 addresses included, and the IPv6
// transition ranges (Teredo, 6to4, NAT64), which can embed private IPv4 addresses.
const privateRanges: [address: string, prefix: number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  // This range has the legacy metadata endpoint of Oracle Cloud.
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  // Some Kubernetes clusters use this range for pods.
  ["240.0.0.0", 4],
  ["::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["2001::", 32],
  ["2002::", 16],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
];

let publicFetch: Promise<Fetch> | undefined;

/** The `fetch()` of `allowedOrigins: "public"`, made once, and again on the next call after it failed. */
function getPublicFetch() {
  return (publicFetch ??= createPublicFetch().catch((error: unknown) => {
    publicFetch = undefined;
    throw error;
  }));
}

let networks:
  | Promise<{ isIP: (input: string) => number; isPrivate: (address: string) => boolean }>
  | undefined;

/** Checks whether an IP address is in {@link privateRanges}, with the `BlockList` of Node.js. */
function loadPrivateNetworks() {
  return (networks ??= import("node:net").then(({ BlockList, isIP }) => {
    const ipType = (address: string) => (isIP(address) === 6 ? "ipv6" : "ipv4");
    const blockList = new BlockList();
    for (const [address, prefix] of privateRanges) {
      blockList.addSubnet(address, prefix, ipType(address));
    }
    return { isIP, isPrivate: (address: string) => blockList.check(address, ipType(address)) };
  }));
}

// Statuses whose response has no body, which `Response` refuses one for.
const nullBodyStatus = new Set([204, 205, 304]);
// The headers of the connection to the proxy, which `fetch()` sets itself for the connection to the API.
const connectionHeaders = [
  "connection",
  "host",
  "keep-alive",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

/**
 * Creates a `fetch()` that refuses hosts on private networks, checked against the resolved addresses of every
 * connection. The built-in `fetch()` can't check them, so it sends the request with `node:http` and `node:https`,
 * whose `lookup` resolves the host of each connection, and decodes the body as `fetch()` does.
 */
async function createPublicFetch(): Promise<Fetch> {
  const [http, https, dns, zlib, stream, { isIP, isPrivate }] = await Promise.all([
    import("node:http"),
    import("node:https"),
    import("node:dns"),
    import("node:zlib"),
    import("node:stream"),
    loadPrivateNetworks(),
  ]);
  // DNS errors are refused the same way, so the proxy doesn't reveal which hosts exist in your network.
  const refuse = (hostname: string) =>
    new ProxyError(
      `The host "${hostname}" doesn't resolve to a public address: add its origin to \`allowedOrigins\` of the proxy to reach a private host.`,
    );
  const lookup: LookupFunction = (hostname, options, callback) => {
    dns.lookup(hostname, options, (err, address, family) => {
      const addresses = typeof address === "string" ? [{ address }] : address;
      if (err || addresses.some((item) => isPrivate(item.address))) {
        callback(refuse(hostname), address, family);
      } else {
        callback(null, address, family);
      }
    });
  };
  // The agents have their own connection pools, since a reused socket skips `lookup`.
  const agents = {
    "http:": new http.Agent({ keepAlive: true, lookup }),
    "https:": new https.Agent({ keepAlive: true, lookup }),
  };
  const decoders: Record<string, () => Transform> = {
    gzip: () => zlib.createGunzip(),
    "x-gzip": () => zlib.createGunzip(),
    deflate: () => zlib.createInflate(),
    br: () => zlib.createBrotliDecompress(),
    zstd: () => zlib.createZstdDecompress(),
  };

  return (url, init) => {
    // An IP address skips `lookup`, so it is checked here.
    const hostname = url.hostname.replace(/^\[(.*)\]$/, "$1");
    if (isIP(hostname) && isPrivate(hostname)) return Promise.reject(refuse(hostname));
    const { request } = url.protocol === "https:" ? https : http;
    const headers = new Headers(init.headers);
    for (const name of connectionHeaders) headers.delete(name);

    return new Promise<Response>((resolve, reject) => {
      const req = request(
        url,
        {
          method: init.method,
          headers: Object.fromEntries(headers),
          agent: agents[url.protocol as keyof typeof agents],
          signal: init.signal ?? undefined,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status < 200 || status > 599) {
            res.destroy();
            reject(
              new ProxyError(
                `The API responded through the proxy with the unsupported status ${status}.`,
                502,
              ),
            );
            return;
          }
          const received = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            for (const item of [value ?? []].flat()) received.append(key, item);
          }
          let body: Readable | null = res;
          if (init.method === "HEAD" || nullBodyStatus.has(status)) {
            res.resume();
            body = null;
          } else {
            // The codings apply in their order, so they are undone from the last.
            const steps = (res.headers["content-encoding"] ?? "")
              .toLowerCase()
              .split(",")
              .reverse()
              .flatMap((coding) => decoders[coding.trim()]?.() ?? []);
            // `compose()` passes an error of the response, like an abort, on to the decoded body.
            for (const step of steps) body = stream.compose(body, step);
          }
          resolve(
            new Response(body && (stream.Readable.toWeb(body) as ReadableStream), {
              status,
              statusText: res.statusMessage,
              headers: received,
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(init.body ? Buffer.from(init.body) : undefined);
    });
  };
}

// A proxy reads the origins of the servers of each document on every request, so they are cached.
const originsCache = createCache<Promise<string[]>>();

/**
 * Gives the public origins of the `servers` of a document, of its paths and of its operations, with each combination
 * of the values of the variables a URL uses, as the proxy of `fumadocs-openapi-standalone` has them. A server on the
 * machine of the site or on a private network, like `http://localhost:3000`, is left out, as `allowedOrigins:
 * "public"` refuses it, since a reader of the site would reach it through the proxy.
 */
async function collectOrigins(document: Document): Promise<string[]> {
  const { isIP, isPrivate } = await loadPrivateNetworks();
  const origins = new Set<string>();
  const add = (servers: ServerObject[] | undefined) => {
    for (const server of servers ?? []) addOrigins(origins, server);
  };
  const { dereferenced, resolve } = dereferenceBundledDocument(document);
  add(dereferenced.servers);
  for (const item of Object.values(dereferenced.paths ?? {})) {
    const pathItem = resolve(item);
    if (!pathItem) continue;
    add(pathItem.servers);
    for (const method of methodKeys) add(pathItem[method]?.servers);
  }

  return [...origins].filter((origin) => {
    const hostname = new URL(origin).hostname.replace(/^\[(.*)\]$/, "$1");
    if (hostname === "localhost" || hostname.endsWith(".localhost")) return false;
    return !(isIP(hostname) && isPrivate(hostname));
  });
}

function addOrigins(origins: Set<string>, { url, variables = {} }: ServerObject) {
  if (!url) return;

  let urls = [url];
  for (const [name, variable] of Object.entries(variables)) {
    if (!url.includes(`{${name}}`)) continue;

    const values = variable.enum?.length ? variable.enum : [variable.default];
    const next: string[] = [];
    for (const item of urls) {
      for (const value of values) next.push(item.replaceAll(`{${name}}`, String(value)));
    }
    urls = next;
  }

  for (const item of urls) {
    const origin = URL.parse(item)?.origin;
    if (origin && origin !== "null") origins.add(origin);
  }
}
