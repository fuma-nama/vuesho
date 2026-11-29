import type { PresetName } from "nitro/types";

// The presets of Nitro of each host whose platform a part of Vuesho uses, like its image optimizer or its routing on the
// headers of a request. Nitro names no host per preset, so the lists are Vuesho's, written with Nitro's `PresetName`:
// a preset that Nitro renames or removes fails the type check. A plugin reads the preset as a string
// (`this.nitroPreset`), so the sets are of strings.
const createPresetSet = (...names: PresetName[]): ReadonlySet<string> => new Set(names);

/** The presets whose output Vercel serves. */
export const ON_VERCEL = createPresetSet("vercel", "vercel-static");

/** The presets whose output Azure Static Web Apps serves. */
export const ON_AZURE = createPresetSet("azure-swa");

/** The presets whose output Netlify serves. */
export const ON_NETLIFY = createPresetSet("netlify", "netlify-edge", "netlify-static");

/** The presets that deploy a Worker with its assets to Cloudflare. */
export const ON_CLOUDFLARE_WORKERS = createPresetSet("cloudflare-module", "cloudflare-durable");

/** The presets whose output Cloudflare serves, on Workers or on Pages. */
export const ON_CLOUDFLARE = createPresetSet(
  "cloudflare-module",
  "cloudflare-durable",
  "cloudflare-pages",
  "cloudflare-pages-static",
);
