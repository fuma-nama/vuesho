import type { PresetName } from "nitro/types";

const createPresetSet = (...names: PresetName[]): ReadonlySet<string> => new Set(names);

export const ON_VERCEL = createPresetSet("vercel", "vercel-static");

export const ON_AZURE = createPresetSet("azure-swa");

export const ON_NETLIFY = createPresetSet("netlify", "netlify-edge", "netlify-static");

export const ON_CLOUDFLARE_WORKERS = createPresetSet("cloudflare-module", "cloudflare-durable");

export const ON_CLOUDFLARE = createPresetSet(
  "cloudflare-module",
  "cloudflare-durable",
  "cloudflare-pages",
  "cloudflare-pages-static",
);
