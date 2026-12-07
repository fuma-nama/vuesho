import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

type OmissionReasons = Record<string, string>;

interface ThemeCopy {
  copy: string;
  packageFiles?: string[];
  upstreamFiles?: string[];
  omits?: string[];
}

function read(file: string): string {
  if (!statSync(file).isDirectory()) return readFileSync(file, "utf8");
  return readdirSync(file)
    .filter((name) => /\.(vue|ts)$/.test(name))
    .map((name) => readFileSync(path.join(file, name), "utf8"))
    .join("\n");
}

const hasClassCharacters = (token: string) =>
  /^[a-z0-9!*@[\]()/:._%&>~+,#=-]+$/i.test(token) && /[-:[]/.test(token) && !/^-+$/.test(token);

const isPathOrUrl = (token: string) =>
  /^(https?:|\.\/|\.\.\/|@|#)/.test(token) || /^[a-z]+:\/\//.test(token);

const withoutArbitraryValues = (token: string) => token.replace(/\[[^\]]*\]/g, "");

const isCodeOfTemplateLiteral = (token: string) =>
  /[:,]$/.test(token) ||
  /^(\(|\[(?!&))/.test(token) ||
  /[^-]\(/.test(withoutArbitraryValues(token));

const looksLikeClass = (token: string) =>
  hasClassCharacters(token) && !isPathOrUrl(token) && !isCodeOfTemplateLiteral(token);

function addStrings(code: string, out: Set<string>[]): void {
  const strings = /((?<![\w-])(?:[:@#]|v-)[\w:.[\]-]*=)?(["'`])((?:\\.|(?!\2)[^\\])*)\2/gs;
  for (const match of code.matchAll(strings)) {
    const [, vueBinding, quote] = match;
    const text = match[3]!;
    const classes = new Set(text.split(/[\s;]+/).filter((token) => token && looksLikeClass(token)));
    if (classes.size > 0) out.push(classes);
    if (vueBinding) addStrings(text, out);
    else if (quote === "`") {
      for (const [, inner] of text.matchAll(/\$\{([^}]*)\}/g)) addStrings(inner!, out);
    }
  }
}

const withoutComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const withoutImports = (code: string) =>
  code
    .replace(/^\s*(?:import|export)\b[^;'"]*?\bfrom\s*(["'])[^"']*\1/gm, "")
    .replace(/^\s*import\s*(["'])[^"']*\1/gm, "")
    .replace(/\bimport\(\s*(["'])[^"']*\1\s*\)/g, "");

function classStrings(source: string): Set<string>[] {
  const out: Set<string>[] = [];
  addStrings(withoutImports(withoutComments(source)), out);
  return out;
}

const classesOf = (source: string) =>
  new Set(classStrings(source).flatMap((string) => [...string]));

function compare(source: string, target: string, omitted: OmissionReasons = {}) {
  const strings = classStrings(read(source));
  const ported = classStrings(read(target));
  const before = new Set(strings.flatMap((string) => [...string]));
  const after = new Set(ported.flatMap((string) => [...string]));
  const lost = new Set<string>();
  for (const string of strings) {
    const classes = [...string].filter((token) => !omitted[token]);
    const missingFromClosestString = ported
      .map((other) =>
        classes.filter(
          (token) =>
            !other.has(token) &&
            !hasRekaCounterpart(token, other) &&
            !isCarriedToAnimation(token, other),
        ),
      )
      .reduce((fewest, left) => (left.length < fewest.length ? left : fewest), classes);
    for (const token of missingFromClosestString) {
      if (!hasRekaCounterpart(token, after)) lost.add(token);
    }
  }
  return {
    before,
    after,
    lost: [...lost].sort(),
    added: [...after].filter((token) => !before.has(token)).sort(),
  };
}

const ANY_REKA_PRIMITIVE = "\0";

const BASE_UI_TO_REKA: [RegExp, string][] = [
  [/data-\[?(?:open|popup-open|panel-open)\]?(?=[:/])/g, "data-[state=open]"],
  [/data-\[?closed\]?(?=[:/])/g, "data-[state=closed]"],
  [/data-\[?(active|inactive|checked|unchecked)\]?(?=[:/])/g, "data-[state=$1]"],
  [/data-starting-style:/g, "starting:"],
  [/--anchor-width\b/g, `--reka-${ANY_REKA_PRIMITIVE}-trigger-width`],
  [/--available-(height|width)\b/g, `--reka-${ANY_REKA_PRIMITIVE}-content-available-$1`],
  [/--transform-origin\b/g, `--reka-${ANY_REKA_PRIMITIVE}-content-transform-origin`],
];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function hasRekaCounterpart(token: string, port: Set<string>): boolean {
  const has = (pattern: RegExp) => [...port].some((other) => pattern.test(other));
  if (
    token.includes("data-starting-style:") &&
    has(/^data-\[(state=open|motion=from-[a-z]+)\]:animate-/)
  ) {
    return true;
  }
  if (
    token.includes("data-ending-style:") &&
    has(/^data-\[(state=closed|motion=to-[a-z]+)\]:animate-/)
  ) {
    return true;
  }
  let counterpart = token;
  for (const [pattern, replacement] of BASE_UI_TO_REKA) {
    counterpart = counterpart.replace(pattern, replacement);
  }
  if (counterpart === token) return false;
  return has(
    new RegExp(`^${escapeRegExp(counterpart).replaceAll(ANY_REKA_PRIMITIVE, "[a-z-]+")}$`),
  );
}

function isCarriedToAnimation(token: string, string: Set<string>): boolean {
  const timing =
    /^duration-(\d+)$/.exec(token)?.[1]?.concat("ms") ?? /^ease-\[(.+)\]$/.exec(token)?.[1];
  if (timing) {
    return [...string].some((other) => other.includes("animate-[") && other.includes(`_${timing}`));
  }
  return (
    /(^|:)transition-none$/.test(token) &&
    string.has(token.replace(/transition-none$/, "animate-none"))
  );
}

const ACCORDION_PANEL: OmissionReasons = {
  "h-(--accordion-panel-height)":
    "`animate-fd-accordion-*` reads the height from `--reka-accordion-content-height`, as in the Radix UI version",
  "ease-out":
    "in `animate-fd-accordion-*`: Reka UI waits for an animation, not a transition, as Radix UI does",
  "transition-[height]": "`animate-fd-accordion-*`, as in the Radix UI version",
};

const COLLAPSIBLE_PANEL: OmissionReasons = {
  "h-(--collapsible-panel-height)":
    "`animate-fd-collapsible-*` reads the height from `--reka-collapsible-content-height`, as in the Radix UI version",
  "transition-[height,opacity]": "`animate-fd-collapsible-*`, as in the Radix UI version",
};

const CODE_THEME =
  "a code theme, which `getHighlighter()` of `vuesho/client` gives from the site's code themes";

const CODE_ATTRIBUTE =
  "an attribute of the code block, which the source passes in an object of props and the template writes as an attribute";

const KNOWN_OMISSIONS: Record<string, Record<string, OmissionReasons>> = {
  "vuesho/src/ui": {
    "components/codeblock": {
      "text-fd-primary":
        "`s.active` of the tabs trigger is `data-[state=active]:text-fd-primary`, as in the Radix UI version",
    },
    "components/dynamic-codeblock": { "github-dark": CODE_THEME, "github-light": CODE_THEME },
    "components/ui/accordion": ACCORDION_PANEL,
    "components/ui/collapsible": COLLAPSIBLE_PANEL,
    "layouts/home/navbar": {
      "h-full":
        "the contents share the viewport of Reka UI, which takes the height of the open one",
      "max-w-(--available-width)":
        "a variable of the positioner of Base UI: the contents fill the viewport of Reka UI",
      "w-(--anchor-width)":
        "a variable of the positioner of Base UI: the contents fill the viewport of Reka UI",
    },
    "layouts/home/slots/header": {
      "data-instant:transition-none":
        "an attribute of the positioner of Base UI, which Reka UI doesn't have",
      "h-(--popup-height)":
        "the popup and viewport of Base UI are the viewport of Reka UI, `--reka-navigation-menu-viewport-height`",
      "h-(--positioner-height)":
        "the positioner of Base UI is a block under the list, as tall as the viewport",
      "h-full":
        "the contents share the viewport of Reka UI, which takes the height of the open one",
      "max-w-(--available-width)":
        "the positioner of Base UI is a block under the list, as wide as the list",
      "w-(--anchor-width)":
        "the positioner of Base UI is a block under the list, as wide as the list, and the contents fill the viewport of Reka UI",
      "size-full":
        "the viewport of Base UI is the one of Reka UI, `w-full` and as tall as the open content",
    },
    "layouts/shared/slots/language-select": {
      "bg-fd-accent":
        "`s.open` of the popover trigger is `data-[state=open]:bg-fd-accent`, as in the Radix UI version",
    },
  },
  "api-docs/src/ui": {
    "components/accordion": ACCORDION_PANEL,
    "components/collapsible": COLLAPSIBLE_PANEL,
    "components/defaults": {
      "github-dark": CODE_THEME,
      "github-light": CODE_THEME,
      "language-":
        "the source's `Pre` reads the language of a code block from its class, while `Markdown` renders the trees of the server, whose code blocks have their `lang`",
    },
    "components/segmented": {
      "h-(--active-tab-height)":
        "a variable of the indicator of Base UI: the one of Reka UI is `--reka-tabs-indicator-thickness`",
      "top-(--active-tab-top)":
        "a variable of the indicator of Base UI: Reka UI measures no offset across the list, so the top centers it",
      "translate-x-(--active-tab-left)":
        "a variable of the indicator of Base UI: the one of Reka UI is `--reka-tabs-indicator-position`",
      "w-(--active-tab-width)":
        "a variable of the indicator of Base UI: the one of Reka UI is `--reka-tabs-indicator-size`",
    },
  },
  "ai/src/ui": { index: COLLAPSIBLE_PANEL },
  "notion/src/ui": {
    "components/collapsible": COLLAPSIBLE_PANEL,
    renderer: { "data-notion-block": CODE_ATTRIBUTE, "data-notion-language": CODE_ATTRIBUTE },
  },
  "twoslash/src/ui": {
    popup: {
      "fd-twoslash-popover-positioner":
        "the class of the positioner of Base UI: the wrapper of Reka UI takes the z-index of the content, which `fd-twoslash-popover` sets",
    },
  },
};

const THEME_COPIES: ThemeCopy[] = [
  { copy: "src/markdown/elements", upstreamFiles: ["mdx.tsx"] },
  {
    copy: "src/theme/layouts/Home.vue",
    packageFiles: [
      "src/ui/layouts/docs/page/DocsTitle.vue",
      "src/ui/layouts/docs/page/DocsDescription.vue",
      "src/ui/layouts/docs/page/DocsBody.vue",
    ],
    omits: ["mb-8"],
  },
];

const sourceFiles = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));

const args = process.argv.slice(2);
if (args[0] === "--all" && args[1] && args[2]) {
  const [, sourceRoot, uiRoot] = args;
  const omissions =
    KNOWN_OMISSIONS[path.relative(path.join(import.meta.dirname, "../.."), path.resolve(uiRoot))] ??
    {};
  let failed = 0;
  for (const source of sourceFiles(sourceRoot).sort()) {
    const module = path.relative(sourceRoot, source).replace(/\.tsx?$/, "");
    const at = path.join(uiRoot, module.replace(/(^|\/)index$/, ""));
    const target = existsSync(path.join(at, "index.ts")) ? at : `${at}.ts`;
    if (!existsSync(target)) continue;
    const { lost } = compare(source, target, omissions[module]);
    if (lost.length > 0) failed++;
    console.log(
      `${lost.length === 0 ? "ok  " : "LOST"} ${module}${lost.length > 0 ? `: ${lost.join(" ")}` : ""}`,
    );
  }
  const pkg = path.join(import.meta.dirname, "..");
  const copies = path.resolve(uiRoot) === path.join(pkg, "src/ui") ? THEME_COPIES : [];
  for (const { copy, packageFiles = [], upstreamFiles = [], omits = [] } of copies) {
    const copied = classesOf(read(path.join(pkg, copy)));
    const lost = [
      ...packageFiles.map((file) => path.join(pkg, file)),
      ...upstreamFiles.map((file) => path.join(sourceRoot, file)),
    ]
      .flatMap((file) => [...classesOf(read(file))])
      .filter(
        (token) =>
          !copied.has(token) && !hasRekaCounterpart(token, copied) && !omits.includes(token),
      );
    if (lost.length > 0) failed++;
    console.log(
      `${lost.length === 0 ? "ok  " : "LOST"} ${copy}${lost.length > 0 ? `: ${lost.join(" ")}` : ""}`,
    );
  }
  process.exit(failed > 0 ? 1 : 0);
}

const [source, target] = args;
if (!source || !target) {
  console.error("usage: node scripts/check-port.ts <source.tsx> <ported folder or file>");
  console.error("       node scripts/check-port.ts --all <source root> <ui root>");
  process.exit(2);
}

const { before, after, lost, added } = compare(source, target);
console.log(
  `${path.basename(source)}: ${before.size} classes in the source, ${after.size} in the port`,
);
console.log(`lost (${lost.length}):${lost.map((token) => `\n  ${token}`).join("")}`);
console.log(`added (${added.length}):${added.map((token) => `\n  ${token}`).join("")}`);
process.exit(lost.length > 0 ? 1 : 0);
