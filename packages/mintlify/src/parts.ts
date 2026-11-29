import type { MintlifyDocsJson, MintlifyLanguage } from "./docs-json";
import { pickForeground } from "./head";
import type { MintlifyParts } from "./theme/data";

/** The colors of the banner of its type, or of `primary`, which its own colors replace. */
const TYPE_COLORS: Record<string, string> = { warning: "#d97706", critical: "#dc2626" };

/** The banner and the footer of a language of `docs.json`, or else those of the root, for the data route. */
export function resolveParts(
  docs: MintlifyDocsJson,
  language: MintlifyLanguage | undefined,
  { banner: withBanner, footer: withFooter }: { banner: boolean; footer: boolean },
): MintlifyParts {
  const parts: MintlifyParts = {};

  const banner = language?.banner ?? docs.banner;
  if (withBanner && banner) {
    // The background and the text of the banner in each color mode.
    const typeColor = TYPE_COLORS[banner.type ?? "info"] ?? docs.colors.primary;
    const light = banner.color?.light ?? banner.color?.dark ?? typeColor;
    const dark = banner.color?.dark ?? light;
    parts.banner = {
      content: banner.content,
      dismissible: banner.dismissible,
      colors: {
        light: { background: light, text: pickForeground(light) },
        dark: { background: dark, text: pickForeground(dark) },
      },
    };
  }

  const footer = language?.footer ?? docs.footer;
  if (withFooter && footer) parts.footer = { socials: footer.socials, links: footer.links };

  return parts;
}

// The UI's banner has a background of its own, which a class of the same specificity can't replace in every order of
// the stylesheets. Its colors are the CSS variables that `theme/Banner.vue` sets.
/** The CSS of the banner: its colors in each color mode, and its links. */
export const BANNER_CSS = [
  ".mintlify-banner{background-color:var(--mintlify-banner-light) !important;color:var(--mintlify-banner-light-text) !important;}",
  ".dark .mintlify-banner{background-color:var(--mintlify-banner-dark) !important;color:var(--mintlify-banner-dark-text) !important;}",
  ".mintlify-banner a{text-decoration:underline;font-weight:600;}",
].join("\n");
