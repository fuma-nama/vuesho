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

export function copyContext(out: Request, request: Request): Request {
  copyPlatform(out, request);

  const { context } = request as { context?: unknown };
  if (context !== undefined) {
    Object.defineProperty(out, "context", { value: context, enumerable: true });
  }

  return out;
}

export const cloneRequest = (url: URL, request: Request): Request =>
  copyContext(new Request(url, request), request);

// On Node.js, `new Request()` can't read srvx's request, and srvx documents `_request` as the one to build on
// (https://srvx.h3.dev/guide/node#noderequest).
export function toNativeRequest(request: Request): Request {
  const native = (request as { _request?: Request })._request;
  return native ? copyContext(native, request) : request;
}

export function varyOn(headers: Headers, header: string): void {
  const names = (headers.get("Vary") ?? "").split(",").map((name) => name.trim().toLowerCase());
  if (!names.includes(header.toLowerCase()) && !names.includes("*")) headers.append("Vary", header);
}

// srvx 1.0.8 spreads the init of a response (`NodeResponse` of `srvx/dist/adapters/node.mjs`), which drops the getters
// of a `Response` given as the init.
export const copyResponse = (response: Response): Response =>
  new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
