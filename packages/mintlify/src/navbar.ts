import { Fragment, h } from "vue";
import type { LinkItem, NavOptions } from "vuesho/config";
import type { MintlifyDocsJson, MintlifyNavbar, MintlifyNavbarLink } from "./docs-json";
import { renderMintlifyIcon } from "./icons";
import { renderSocialIcon } from "./theme/socials";

/** The text of a link: its label, or the name of its platform, or its URL. */
function getLinkLabel(link: MintlifyNavbarLink): string {
  if (link.label) return link.label;
  if (link.type === "github") return "GitHub";
  if (link.type === "discord") return "Discord";
  return link.href;
}

/** The `navbar` links and `primary` button of `docs.json` or of a language, as the links of the layouts. */
export function createNavbarLinks(navbar: MintlifyNavbar | undefined): LinkItem[] {
  const links: LinkItem[] = [];
  const warned = new Set<string>();
  for (const link of navbar?.links ?? []) {
    let icon;
    if (link.icon) icon = renderMintlifyIcon(link.icon, warned);
    else if (link.type === "github" || link.type === "discord") icon = renderSocialIcon(link.type);

    const text = getLinkLabel(link);
    if (!link.label && icon) links.push({ type: "icon", icon, text, label: text, url: link.href });
    else links.push({ text, icon, url: link.href });
  }

  const primary = navbar?.primary;
  if (primary?.type === "button") {
    links.push({ type: "button", text: primary.label ?? primary.href, url: primary.href });
  } else if (primary) {
    links.push({
      type: "icon",
      icon: renderSocialIcon(primary.type),
      text: primary.label ?? getLinkLabel(primary),
      label: primary.label ?? primary.type,
      url: primary.href,
    });
  }

  return links;
}

/**
 * The title of the navbar: the `logo` of `docs.json`, with an image per color mode, or else its `name`. A path of the
 * logo gets the base path from `withBase`.
 */
export function createNavTitle(
  docs: MintlifyDocsJson,
  withBase: (path: string) => string,
): NavOptions {
  const { logo, name } = docs;
  const style = { height: "1.75rem", width: "auto" };
  if (typeof logo === "string") {
    return { title: h("img", { src: withBase(logo), alt: name, style }) };
  }
  if (!logo) return { title: name };

  return {
    title: h(Fragment, [
      h("img", { src: withBase(logo.light), alt: name, class: "mintlify-light", style }),
      h("img", { src: withBase(logo.dark), alt: name, class: "mintlify-dark", style }),
    ]),
    url: logo.href,
  };
}

/** The CSS that shows the image of the logo of the color mode, for a `logo` with one per color mode. */
export const LOGO_CSS =
  ".mintlify-light{display:block}.dark .mintlify-light{display:none}.mintlify-dark{display:none}.dark .mintlify-dark{display:block}";
