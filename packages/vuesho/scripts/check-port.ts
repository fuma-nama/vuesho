// Compares the class names of Fumadocs UI source files with their Vue ports.
//
//   node scripts/check-port.ts <source.tsx> <ported folder or file>
//     lists the classes the port lost and the ones it added
//   node scripts/check-port.ts --all <source root> <ui root>
//     lists the lost classes of every source file that has a port at the mirrored path, a folder with an `index.ts` or
//     a script, like the UI of a package against the source it follows, besides the tokens that `KNOWN` lists for the
//     module. For the UI of `vuesho`, it then lists the classes that each copy in the theme lost from the files it
//     copies, ported files or files of the source.
//
// Neither lists a state selector or a variable of Base UI whose counterpart in Reka UI the port has (`data-open:` to
// `data-[state=open]:`). A lost class is a bug.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** A token of the source that a port lacks on purpose, with its reason. */
type Known = Record<string, string>;

/** A part of the theme that copies classes, from the files that it copies them from. */
interface Copy {
  /** The copy, as a path from the package. */
  copy: string;
  /** Ported files of the package, as paths from the package. */
  files?: string[];
  /** Files of the source root. */
  sources?: string[];
  /** The classes that the copy leaves out on purpose. */
  omits?: string[];
}

function read(file: string): string {
  if (!statSync(file).isDirectory()) return readFileSync(file, "utf8");
  return readdirSync(file)
    .filter((name) => /\.(vue|ts)$/.test(name))
    .map((name) => readFileSync(path.join(file, name), "utf8"))
    .join("\n");
}

const looksLikeClass = (token: string) =>
  /^[a-z0-9!*@[\]()/:._%&>~+,#=-]+$/i.test(token) &&
  /[-:[]/.test(token) &&
  !/^(https?:|\.\/|\.\.\/|@|#)/.test(token) &&
  !/^[a-z]+:\/\//.test(token) &&
  // These skip code inside template literals, like `key:`, `[a,` and `fn(arg:`. An arbitrary variant, which starts
  // with `[&`, and an arbitrary value with a CSS function, like `ease-[cubic-bezier(0,0,1,1)]`, are still classes.
  !/[:,]$/.test(token) &&
  !/^(\(|\[(?!&))/.test(token) &&
  !/[^-]\(/.test(token.replace(/\[[^\]]*\]/g, "")) &&
  !/^-+$/.test(token);

/**
 * Adds the classes of each string in the code to `out`, one set per string. The value of an attribute that a Vue
 * template binds, like `:label="t('Copy')"`, and a substitution of a template literal are code, whose strings are read
 * too. A semicolon separates tokens as well, since the formatter writes each policy of an `allow` on a line ending
 * with one.
 */
function addStrings(code: string, out: Set<string>[]): void {
  const strings = /((?<![\w-])(?:[:@#]|v-)[\w:.[\]-]*=)?(["'`])((?:\\.|(?!\2)[^\\])*)\2/gs;
  for (const match of code.matchAll(strings)) {
    const [, binding, quote] = match;
    const text = match[3]!;
    const classes = new Set(text.split(/[\s;]+/).filter((token) => token && looksLikeClass(token)));
    if (classes.size > 0) out.push(classes);
    if (binding) addStrings(text, out);
    else if (quote === "`")
      for (const [, inner] of text.matchAll(/\$\{([^}]*)\}/g)) addStrings(inner!, out);
  }
}

/** The classes of each string of a source file or a port, one set per string. */
function classStrings(source: string): Set<string>[] {
  // Comments are removed first, because an apostrophe in a comment would open a string.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
    // The modules that the code imports aren't classes.
    .replace(/^\s*(?:import|export)\b[^;'"]*?\bfrom\s*(["'])[^"']*\1/gm, "")
    .replace(/^\s*import\s*(["'])[^"']*\1/gm, "")
    .replace(/\bimport\(\s*(["'])[^"']*\1\s*\)/g, "");
  const out: Set<string>[] = [];
  addStrings(code, out);
  return out;
}

const classesOf = (source: string) =>
  new Set(classStrings(source).flatMap((string) => [...string]));

/**
 * Compares the classes of a source file with those of its port, where `known` lists the classes the port lacks on
 * purpose. A class is lost when the counterpart of its string in the port, the string that misses the fewest of its
 * classes, lacks it, so a class that the port keeps only on another element is lost too, like the timing of a panel
 * whose chevron has the same timing. A state of Base UI is translated when its counterpart is in any string of the
 * port, like the enter and exit animations of the navigation menu of Reka UI, which are two strings.
 */
function compare(source: string, target: string, known: Known = {}) {
  const strings = classStrings(read(source));
  const ported = classStrings(read(target));
  const before = new Set(strings.flatMap((string) => [...string]));
  const after = new Set(ported.flatMap((string) => [...string]));
  const lost = new Set<string>();
  for (const string of strings) {
    const classes = [...string].filter((token) => !known[token]);
    const missing = ported
      .map((other) =>
        classes.filter(
          (token) => !other.has(token) && !isTranslated(token, other) && !isAnimated(token, other),
        ),
      )
      .reduce((fewest, left) => (left.length < fewest.length ? left : fewest), classes);
    for (const token of missing) if (!isTranslated(token, after)) lost.add(token);
  }
  return {
    before,
    after,
    lost: [...lost].sort(),
    added: [...after].filter((token) => !before.has(token)).sort(),
  };
}

/** Stands for the name of a primitive of Reka UI in a variable, like `popover` in `--reka-popover-trigger-width`. */
const PRIMITIVE = "\0";

/** The state selectors and variables of Base UI, and their counterparts in Reka UI, as in `packages/radix-ui` of Fumadocs. */
const REKA: [RegExp, string][] = [
  [/data-\[?(?:open|popup-open|panel-open)\]?(?=[:/])/g, "data-[state=open]"],
  [/data-\[?closed\]?(?=[:/])/g, "data-[state=closed]"],
  [/data-\[?(active|inactive|checked|unchecked)\]?(?=[:/])/g, "data-[state=$1]"],
  [/data-starting-style:/g, "starting:"],
  [/--anchor-width\b/g, `--reka-${PRIMITIVE}-trigger-width`],
  [/--available-(height|width)\b/g, `--reka-${PRIMITIVE}-content-available-$1`],
  [/--transform-origin\b/g, `--reka-${PRIMITIVE}-content-transform-origin`],
];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether the port has the counterpart of a class it lost. Base UI transitions a popup from `data-starting-style` to
 * `data-ending-style`, while Reka UI waits for a CSS animation of the closed state before it unmounts the popup. So a
 * class of the starting style is translated by an animation of the open state, and one of the ending style by an
 * animation of the closed state. The navigation menu of Reka UI tells them by `data-motion`.
 */
function isTranslated(token: string, port: Set<string>): boolean {
  const has = (pattern: RegExp) => [...port].some((other) => pattern.test(other));
  if (
    token.includes("data-starting-style:") &&
    has(/^data-\[(state=open|motion=from-[a-z]+)\]:animate-/)
  )
    return true;
  if (
    token.includes("data-ending-style:") &&
    has(/^data-\[(state=closed|motion=to-[a-z]+)\]:animate-/)
  )
    return true;
  let counterpart = token;
  for (const [pattern, replacement] of REKA)
    counterpart = counterpart.replace(pattern, replacement);
  if (counterpart === token) return false;
  return has(new RegExp(`^${escapeRegExp(counterpart).replaceAll(PRIMITIVE, "[a-z-]+")}$`));
}

/**
 * Whether a string of the port carries a class of a transition of Base UI over to the animation that replaces the
 * transition in Reka UI: a timing, like `duration-300` as the `300ms` of `animate-[fd-collapsible-down_300ms]`, or
 * turning it off, like `motion-reduce:transition-none` as `motion-reduce:animate-none`.
 */
function isAnimated(token: string, string: Set<string>): boolean {
  const timing =
    /^duration-(\d+)$/.exec(token)?.[1]?.concat("ms") ?? /^ease-\[(.+)\]$/.exec(token)?.[1];
  if (timing)
    return [...string].some((other) => other.includes("animate-[") && other.includes(`_${timing}`));
  return (
    /(^|:)transition-none$/.test(token) &&
    string.has(token.replace(/transition-none$/, "animate-none"))
  );
}

/** The panel of an accordion, which Base UI transitions and Reka UI animates. */
const ACCORDION_PANEL: Known = {
  "h-(--accordion-panel-height)":
    "`animate-fd-accordion-*` reads the height from `--reka-accordion-content-height`, as in the Radix UI version",
  "ease-out":
    "in `animate-fd-accordion-*`: Reka UI waits for an animation, not a transition, as Radix UI does",
  "transition-[height]": "`animate-fd-accordion-*`, as in the Radix UI version",
};

/** The panel of a collapsible, which Base UI transitions and Reka UI animates. */
const COLLAPSIBLE_PANEL: Known = {
  "h-(--collapsible-panel-height)":
    "`animate-fd-collapsible-*` reads the height from `--reka-collapsible-content-height`, as in the Radix UI version",
  "transition-[height,opacity]": "`animate-fd-collapsible-*`, as in the Radix UI version",
};

const CODE_THEME =
  "a code theme, which `getHighlighter()` of `vuesho/client` gives from the site's code themes";

const CODE_ATTRIBUTE =
  "an attribute of the code block, which the source passes in an object of props and the template writes as an attribute";

/**
 * Tokens of the source that the strings of a ported module lack on purpose, each with its reason, by the UI folder of a
 * package (from `packages/`) and the module. A change of the source that the port hasn't followed never goes here.
 */
const KNOWN: Record<string, Record<string, Known>> = {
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

/**
 * A part is copied when importing it costs more than its classes (measured on `examples/basic`). `files` are ported
 * files of the package, and `sources` are files of the source root for a module that the port leaves out, like
 * `mdx.tsx`, whose Markdown elements the theme writes. `omits` lists the classes a copy leaves out on purpose.
 */
const COPIES: Copy[] = [
  { copy: "src/markdown/elements", sources: ["mdx.tsx"] },
  {
    copy: "src/theme/layouts/Home.vue",
    files: [
      "src/ui/layouts/docs/page/DocsTitle.vue",
      "src/ui/layouts/docs/page/DocsDescription.vue",
      "src/ui/layouts/docs/page/DocsBody.vue",
    ],
    // The gap of the flex column spaces the description, as `mb-0` does in the docs layouts.
    omits: ["mb-8"],
  },
];

/** The TypeScript files of the source, as paths from its root. */
const sourceFiles = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));

const args = process.argv.slice(2);
if (args[0] === "--all" && args[1] && args[2]) {
  const [, sourceRoot, uiRoot] = args;
  const known =
    KNOWN[path.relative(path.join(import.meta.dirname, "../.."), path.resolve(uiRoot))] ?? {};
  let failed = 0;
  for (const source of sourceFiles(sourceRoot).sort()) {
    const module = path.relative(sourceRoot, source).replace(/\.tsx?$/, "");
    // The port of a module is a folder with an `index.ts` or a script, and the one of the root's `index` is the UI
    // root.
    const at = path.join(uiRoot, module.replace(/(^|\/)index$/, ""));
    const target = existsSync(path.join(at, "index.ts")) ? at : `${at}.ts`;
    if (!existsSync(target)) continue;
    const { lost } = compare(source, target, known[module]);
    if (lost.length > 0) failed++;
    console.log(
      `${lost.length === 0 ? "ok  " : "LOST"} ${module}${lost.length > 0 ? `: ${lost.join(" ")}` : ""}`,
    );
  }
  const pkg = path.join(import.meta.dirname, "..");
  const copies = path.resolve(uiRoot) === path.join(pkg, "src/ui") ? COPIES : [];
  for (const { copy, files = [], sources = [], omits = [] } of copies) {
    const copied = classesOf(read(path.join(pkg, copy)));
    const lost = [
      ...files.map((file) => path.join(pkg, file)),
      ...sources.map((file) => path.join(sourceRoot, file)),
    ]
      .flatMap((file) => [...classesOf(read(file))])
      .filter(
        (token) => !copied.has(token) && !isTranslated(token, copied) && !omits.includes(token),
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
