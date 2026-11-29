import { icons } from "@lucide/vue";
import { h, type VNode } from "vue";
import type { MintlifyIcon } from "./docs-json";

// Mintlify names icons after Font Awesome by default, or after Lucide or Tabler. They are drawn with the icons of Lucide:
// a Lucide name maps as it is, and a Font Awesome or Tabler name through the table of common names, while an unknown
// name is left out with one warning per build of the navigation.

/** `book-open` as Lucide names it in `@lucide/vue`, `BookOpen`. */
const toPascalCase = (name: string) =>
  name.replace(/(^|-)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase());

/**
 * The icon of an `icon` field of `docs.json`, which the server renders to HTML. An unknown name is warned of once per set
 * of `warned`, which a build of the navigation gives.
 */
export function renderMintlifyIcon(
  icon: MintlifyIcon | undefined,
  warned: Set<string>,
): VNode | undefined {
  const name = typeof icon === "string" ? icon : icon?.name;
  if (!name) return;

  // The icon of Lucide of a name of Font Awesome, Lucide or Tabler, or none with a warning.
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/^fa-/, "")
    .replace(/[\s_]+/g, "-");
  const alias = ICON_ALIASES[normalized] ?? "";
  const Icon =
    icons[toPascalCase(normalized) as keyof typeof icons] ??
    icons[toPascalCase(alias) as keyof typeof icons];
  if (Icon) return h(Icon);

  if (!warned.has(normalized)) {
    warned.add(normalized);
    console.warn(
      `[Vuesho] Lucide has no icon for "${name}" of docs.json, which is left out: give it the name of an icon of Lucide (https://lucide.dev/icons).`,
    );
  }
}

/** Common names of Font Awesome and Tabler, with the name of their Lucide equivalent, from `@fumapress/mintlify`. */
const ICON_ALIASES: Record<string, string> = {
  home: "house",
  gear: "settings",
  gears: "settings",
  cog: "settings",
  envelope: "mail",
  bolt: "zap",
  "bolt-lightning": "zap",
  "circle-info": "info",
  "info-circle": "info",
  "circle-question": "circle-help",
  "question-circle": "circle-help",
  "circle-exclamation": "circle-alert",
  "exclamation-circle": "circle-alert",
  "triangle-exclamation": "triangle-alert",
  "exclamation-triangle": "triangle-alert",
  warning: "triangle-alert",
  "pen-to-square": "pencil",
  edit: "pencil",
  "file-lines": "file-text",
  "file-alt": "file-text",
  "shield-halved": "shield",
  "shield-half": "shield",
  "play-circle": "circle-play",
  "chart-simple": "chart-bar",
  "chart-column": "chart-bar",
  "chart-area": "chart-line",
  "wand-magic-sparkles": "wand-sparkles",
  "wand-magic": "wand-sparkles",
  magic: "wand-sparkles",
  "screwdriver-wrench": "wrench",
  tools: "wrench",
  "grid-2": "layout-grid",
  "grid-4": "grid-3x3",
  "table-cells": "table",
  "location-dot": "map-pin",
  "map-location": "map-pin",
  "map-location-dot": "map-pin",
  "earth-americas": "earth",
  "globe-americas": "earth",
  "paper-plane": "send",
  "share-nodes": "share-2",
  "share-alt": "share-2",
  "arrow-up-right-from-square": "external-link",
  "up-right-from-square": "external-link",
  "trash-can": "trash-2",
  "trash-alt": "trash-2",
  "floppy-disk": "save",
  flask: "flask-conical",
  vial: "flask-conical",
  microchip: "cpu",
  robot: "bot",
  "user-group": "users",
  "user-friends": "users",
  "people-group": "users",
  "money-bill": "banknote",
  "circle-dollar": "circle-dollar-sign",
  "hand-holding-heart": "hand-heart",
  "rectangle-terminal": "square-terminal",
  "terminal-window": "square-terminal",
  "code-branch": "git-branch",
  "code-merge": "git-merge",
  "code-commit": "git-commit-horizontal",
  "code-pull-request": "git-pull-request",
  "list-ul": "list",
  "list-check": "list-checks",
  "check-square": "square-check",
  comment: "message-square",
  comments: "messages-square",
  "comment-dots": "message-square-more",
  message: "message-square",
  "book-open-cover": "book-open",
  "book-blank": "book",
  books: "library",
  "building-columns": "landmark",
  "cart-shopping": "shopping-cart",
  "bag-shopping": "shopping-bag",
  mobile: "smartphone",
  "mobile-screen": "smartphone",
  desktop: "monitor",
  display: "monitor",
  sitemap: "network",
  "diagram-project": "network",
  "plug-circle-bolt": "plug-zap",
  "right-to-bracket": "log-in",
  "arrow-right-to-bracket": "log-in",
  "right-from-bracket": "log-out",
  "arrow-right-from-bracket": "log-out",
  sliders: "sliders-horizontal",
  "sliders-up": "sliders-vertical",
  "circle-nodes": "waypoints",
  spinner: "loader",
  rotate: "rotate-cw",
  "arrows-rotate": "refresh-cw",
  "clock-rotate-left": "history",
  stopwatch: "timer",
  "hourglass-half": "hourglass",
  "cloud-arrow-up": "cloud-upload",
  "cloud-arrow-down": "cloud-download",
  "file-arrow-up": "file-up",
  "file-arrow-down": "file-down",
  "user-circle": "circle-user",
  "id-badge": "badge-check",
  certificate: "badge-check",
  "ranking-star": "trophy",
  cube: "box",
  cubes: "boxes",
  "box-open": "package-open",
  "boxes-stacked": "boxes",
  "truck-fast": "truck",
  "paintbrush-pencil": "paintbrush",
  swatchbook: "swatch-book",
  "eye-slash": "eye-off",
  "bell-slash": "bell-off",
  "volume-high": "volume-2",
  "volume-xmark": "volume-x",
  microphone: "mic",
  "microphone-slash": "mic-off",
  "video-slash": "video-off",
  "magnifying-glass": "search",
  "magnifying-glass-plus": "zoom-in",
  "magnifying-glass-minus": "zoom-out",
  xmark: "x",
  times: "x",
  "check-double": "check-check",
  "plus-large": "plus",
  "minus-large": "minus",
  language: "languages",
  "earth-europe": "earth",
  "earth-asia": "earth",
  "globe-pointer": "globe",
};
