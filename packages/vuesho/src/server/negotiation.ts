import type { NitroAppPlugin } from "nitro/types";
import negotiations from "virtual:vuesho/build/negotiations";
import { decodePath } from "../routes/paths";
import { copyResponse, varyOn, copyPlatform } from "./platform";

/** The binding of the assets of a Worker of Cloudflare (https://developers.cloudflare.com/workers/static-assets/binding/). */
interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

/**
 * Applies what the `build` hooks gave `negotiate` on a server, for a host that has no rules on the headers of a request:
 * a Node.js server, where the static handler of Nitro answers a request for a file of the build before any code, and a
 * Worker of Cloudflare, which runs first on these paths (`run_worker_first`, `vite/host-config.ts`) and reads the files
 * from its assets. Nitro runs a middleware that a plugin puts first in `nitroApp.h3["~middleware"]` before its own, the
 * static handler included (https://nitro.build/docs/plugins), so the server checks the header before it serves the
 * file. The `response` hook, which runs for every response, adds `Vary` to the file the static handler or this
 * middleware serves, as Nitro's docs show.
 */
const plugin: NitroAppPlugin = (nitroApp) => {
  // Keyed by the decoded path without a trailing slash, as the static handler finds a file by either form of its URL.
  const byPath = new Map<string, { header: string; value: RegExp; to: string }[]>();

  for (const { url, to, header, value } of negotiations) {
    const key = decodePath(url);
    if (key === undefined) continue;
    const rules = byPath.get(key) ?? [];
    rules.push({ header, value: new RegExp(value), to });
    byPath.set(key, rules);
  }

  const findRules = (pathname: string) => byPath.get(decodePath(pathname) ?? "") ?? [];

  // Nitro creates the app of H3 with the app, before its plugins run.
  nitroApp.h3!["~middleware"].unshift(async (event, next) => {
    const { method, headers } = event.req;
    const rules = method === "GET" || method === "HEAD" ? findRules(event.url.pathname) : [];
    if (rules.length === 0) return next();
    const rule = rules.find(({ header, value }) => value.test(headers.get(header) ?? ""));
    const { runtime } = event.req as {
      runtime?: { cloudflare?: { env?: { ASSETS?: AssetsBinding } } };
    };

    const assets = runtime?.cloudflare?.env?.ASSETS;
    if (!rule && !assets) return next();
    const target = rule ? new Request(new URL(rule.to, event.url), { method, headers }) : event.req;
    const response = assets
      ? await assets.fetch(target)
      : await nitroApp.fetch(copyPlatform(target, event.req));

    // A copy, whose headers the `response` hook and this one can set. The hook adds `Vary` to this response too.
    const out = copyResponse(response);

    if (rule) out.headers.set("Cache-Control", "private");
    return out;
  });

  nitroApp.hooks.hook("response", (response, event) => {
    for (const { header } of findRules(new URL(event.req.url).pathname)) {
      varyOn(response.headers, header);
    }
  });
};

export default plugin;
