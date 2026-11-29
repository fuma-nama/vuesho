import type { ServerRequest } from "nitro/types";

// srvx, the server of Nitro, gives a request the fields of its platform, like `runtime.cloudflare.env`, which
// `new Request()` drops, so a request made from another one gets them again.
const FIELDS = ["runtime", "ip", "waitUntil"] as const satisfies readonly (keyof ServerRequest)[];

export function copyPlatform(out: Request, request: Request): Request {
  for (const field of FIELDS) {
    const value = (request as unknown as Record<string, unknown>)[field];
    if (value !== undefined) Object.defineProperty(out, field, { value, enumerable: true });
  }
  return out;
}

// A request made from another one, which the site serves in its place, keeps the `context` that srvx gives the code
// serving it too. A request that Nitro serves again, like in `server/negotiation.ts`, gets a context of its own.
export function copyContext(out: Request, request: Request): Request {
  copyPlatform(out, request);

  const { context } = request as { context?: unknown };
  if (context !== undefined)
    Object.defineProperty(out, "context", { value: context, enumerable: true });

  return out;
}

export const cloneRequest = (url: URL, request: Request): Request =>
  copyContext(new Request(url, request), request);

// On Node.js, srvx gives a request that only acts as a `Request` over Node's own, which undici's constructor can't
// read, so `new Request(request)` throws "Cannot read private member #state". srvx documents the native request behind
// it, `_request`, as the one to build on (https://srvx.h3.dev/guide/node#noderequest), as Nitro's `fetch()` does, so the
// code of a site gets that one, with the fields of srvx. Other runtimes give a native request already.
export function toNativeRequest(request: Request): Request {
  const native = (request as { _request?: Request })._request;
  return native ? copyContext(native, request) : request;
}

/** Adds `header` to `Vary` of `headers`, unless `Vary` names it already. */
export function varyOn(headers: Headers, header: string): void {
  const names = (headers.get("Vary") ?? "").split(",").map((name) => name.trim().toLowerCase());
  if (!names.includes(header.toLowerCase()) && !names.includes("*")) headers.append("Vary", header);
}

/**
 * A copy of a response, whose headers can change. Nitro's `Response` on Node.js is srvx's, which spreads the init of a
 * response once its headers changed (`NodeResponse` of `srvx/dist/adapters/node.mjs`, srvx 1.0.8), and the fields of a
 * `Response` given as the init are getters that a spread drops, so a 404 copied twice answers 200. A plain init keeps them.
 */
export const copyResponse = (response: Response): Response =>
  new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
