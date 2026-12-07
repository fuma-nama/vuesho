import type { NitroAppPlugin } from "nitro/types";
import negotiations from "virtual:vuesho/build/negotiations";
import { decodePath } from "../routes/paths";
import { copyResponse, varyOn, copyPlatform } from "./platform";

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

// Nitro runs a middleware that a plugin puts first in `nitroApp.h3["~middleware"]` before its static handler
// (https://nitro.build/docs/plugins).
const plugin: NitroAppPlugin = (nitroApp) => {
  const byPath = new Map<string, { header: string; value: RegExp; to: string }[]>();

  for (const { url, to, header, value } of negotiations) {
    const key = decodePath(url);
    if (key === undefined) continue;
    const rules = byPath.get(key) ?? [];
    rules.push({ header, value: new RegExp(value), to });
    byPath.set(key, rules);
  }

  const findRules = (pathname: string) => byPath.get(decodePath(pathname) ?? "") ?? [];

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
