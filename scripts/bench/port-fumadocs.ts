// Ports the English pages of the Fumadocs docs, written in MDX, to a site of Vuesho and a site of VitePress 2, each in
// the Markdown of its tool. See README.md for how to run it.
//
//   node scripts/bench/port-fumadocs.ts --fumadocs <checkout> --vitepress <node_modules> --out <sites>
//
// It writes `<sites>/fumadocs-vuesho` and `<sites>/fumadocs-vitepress`. The pages of `(framework)/[framework]` are
// written once per framework, as the Fumadocs site renders them, at `(framework)/<framework>/…`: the `<show when>`
// elements and the expressions of `props.framework` are evaluated for the framework, and a link to a page of
// `[framework]` opens the same framework, as `remark-framework-links` of the site does. The conversion works on the MDX
// syntax tree of each page and keeps the source between its nodes, so the text stays as written.
//
// Both sites leave out the icons of pages and the Twoslash of code blocks, which need a plugin in either tool. For
// VitePress, a Callout is a container, code blocks with a `tab` and `npm` blocks are code groups, a run of `[step]`
// headings is `<Steps>`, and a link to the page of an `index` file ends with a slash.
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import {
  mdxFromMarkdown,
  type MdxJsxAttribute,
  type MdxJsxAttributeValueExpression,
  type MdxJsxExpressionAttribute,
  type MdxJsxFlowElement,
  type MdxJsxTextElement,
} from "mdast-util-mdx";
import { gfm } from "micromark-extension-gfm";
import { mdxjs } from "micromark-extension-mdxjs";
import convertNpm from "npm-to-yarn";
import YAML from "yaml";
import {
  attribute,
  copy,
  filesOf,
  splitFrontmatter,
  write,
  writeVitepressSite,
  writeVueshoSite,
} from "./lib.ts";

const { values: args } = parseArgs({
  options: {
    fumadocs: { type: "string" },
    vitepress: { type: "string" },
    out: { type: "string" },
  },
});
if (!args.fumadocs || !args.vitepress || !args.out) {
  throw new Error(
    "Usage: node scripts/bench/port-fumadocs.ts --fumadocs <checkout> --vitepress <node_modules> --out <sites>",
  );
}
const REPO = path.resolve(args.fumadocs);
const APP = path.join(REPO, "apps/docs");
const SRC = path.join(APP, "content/docs");
const SITES = path.resolve(args.out);
const VITEPRESS_MODULES = path.resolve(args.vitepress);
if (!existsSync(path.join(VITEPRESS_MODULES, "vitepress/package.json"))) {
  throw new Error(`${VITEPRESS_MODULES} has no \`vitepress\`.`);
}

/**
 * Parses MDX into an mdast tree with positions, with the parser of MDX 3: JSX elements, expressions and ESM are nodes
 * of the tree. The caller splits off the frontmatter first, so the offsets are those of the body.
 */
const parseMdx = (source: string) =>
  fromMarkdown(source, {
    extensions: [mdxjs(), gfm()],
    mdastExtensions: [mdxFromMarkdown(), gfmFromMarkdown()],
  });

type Root = ReturnType<typeof parseMdx>;
/** A node of the tree of a page: the root, or any node in it. */
type Node = Root | Root["children"][number];
type JsxElement = MdxJsxFlowElement | MdxJsxTextElement;
type Heading = Extract<Node, { type: "heading" }>;

/** The children of a node, for a node that has children. */
const childrenOf = (node: Node): Node[] | undefined =>
  "children" in node ? node.children : undefined;

/** The offsets of a node in the source it was parsed from, which the parser gives every node. */
const startOf = (node: Node) => node.position!.start.offset!;
const endOf = (node: Node) => node.position!.end.offset!;

/** The first attribute of an element with the name, leaving out spread attributes. */
const attributeOf = (node: JsxElement, name: string) =>
  node.attributes.find(
    (item): item is MdxJsxAttribute => item.type === "mdxJsxAttribute" && item.name === name,
  );

/**
 * A component of a site that renders its own data, like a generated type table, a story or a Mermaid diagram: it
 * renders its name, its props as text and its content. Both tools get the same stub.
 */
const stub = (name: string) => `<script setup>
import { useAttrs } from "vue";

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const show = (value) => (typeof value === "string" ? value : JSON.stringify(value));
</script>

<template>
  <span class="stub" data-stub="${name}">
    <span class="stub-name">${name}</span>
    <span v-for="(value, key) in attrs" :key="key" class="stub-prop"> {{ key }}: {{ show(value) }}</span>
    <slot />
  </span>
</template>
`;

/** Writes a stub for each name into `dir`. */
function writeStubs(dir: string, names: string[]): void {
  for (const name of names) write(path.join(dir, `${name}.vue`), stub(name));
}

/**
 * Small ports of the components of Fumadocs UI that Vuesho has built in, for VitePress, whose default theme has none of
 * them. A Callout is a container of VitePress instead.
 */
const vitepressPorts: Record<string, string> = {
  Cards: `<template>
  <div class="fd-cards"><slot /></div>
</template>

<style>
.fd-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; margin: 16px 0; }
</style>
`,
  Card: `<script setup>
defineProps({ title: String, description: String, href: String, external: Boolean });
</script>

<template>
  <component :is="href ? 'a' : 'div'" :href="href" class="fd-card">
    <p class="fd-card-title">{{ title }}</p>
    <p v-if="description" class="fd-card-description">{{ description }}</p>
    <div class="fd-card-body"><slot /></div>
  </component>
</template>

<style>
.fd-card { display: block; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 12px 16px; text-decoration: none !important; color: inherit !important; }
.fd-card:hover { background: var(--vp-c-bg-soft); }
.fd-card-title { font-weight: 600; margin: 0 !important; }
.fd-card-description, .fd-card-body { font-size: 14px; color: var(--vp-c-text-2); margin: 4px 0 0 !important; }
</style>
`,
  Tabs: `<script setup>
import { provide, ref } from "vue";

const props = defineProps({ items: Array, defaultIndex: { type: Number, default: 0 }, defaultValue: String, groupId: String, persist: Boolean, label: String });
const active = ref(props.defaultValue ?? props.items?.[props.defaultIndex]);
let count = 0;
provide("fd-tabs", { active, next: () => props.items?.[count++] });
</script>

<template>
  <div class="fd-tabs">
    <div class="fd-tabs-list" role="tablist">
      <button v-for="item in items" :key="item" type="button" role="tab" :aria-selected="active === item" @click="active = item">{{ item }}</button>
    </div>
    <slot />
  </div>
</template>

<style>
.fd-tabs { border: 1px solid var(--vp-c-divider); border-radius: 8px; margin: 16px 0; }
.fd-tabs-list { display: flex; gap: 4px; border-bottom: 1px solid var(--vp-c-divider); padding: 0 8px; overflow-x: auto; }
.fd-tabs-list button { padding: 8px; font-size: 14px; color: var(--vp-c-text-2); border-bottom: 2px solid transparent; }
.fd-tabs-list button[aria-selected=true] { color: var(--vp-c-brand-1); border-color: var(--vp-c-brand-1); }
.fd-tab { padding: 0 16px; }
</style>
`,
  Tab: `<script setup>
import { inject } from "vue";

const props = defineProps({ value: String });
const tabs = inject("fd-tabs");
const value = props.value ?? tabs.next();
</script>

<template>
  <div v-show="tabs.active.value === value" class="fd-tab" role="tabpanel"><slot /></div>
</template>
`,
  Steps: `<template>
  <div class="fd-steps"><slot /></div>
</template>

<style>
.fd-steps { counter-reset: step; border-left: 1px solid var(--vp-c-divider); margin-left: 16px; padding-left: 24px; }
</style>
`,
  Step: `<template>
  <div class="fd-step"><slot /></div>
</template>

<style>
.fd-step { counter-increment: step; position: relative; }
.fd-step::before { content: counter(step); position: absolute; left: -38px; top: 24px; width: 28px; height: 28px; border-radius: 50%; background: var(--vp-c-bg-soft); text-align: center; line-height: 28px; font-size: 14px; }
</style>
`,
  Files: `<template>
  <div class="fd-files"><slot /></div>
</template>

<style>
.fd-files { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 8px; margin: 16px 0; font-size: 14px; }
</style>
`,
  Folder: `<script setup>
defineProps({ name: String, defaultOpen: Boolean, disabled: Boolean });
</script>

<template>
  <details class="fd-folder" :open="defaultOpen">
    <summary>📁 {{ name }}</summary>
    <div class="fd-folder-items"><slot /></div>
  </details>
</template>

<style>
.fd-folder-items { padding-left: 16px; }
</style>
`,
  File: `<script setup>
defineProps({ name: String });
</script>

<template>
  <div class="fd-file">📄 {{ name }}</div>
</template>
`,
  Accordions: `<template>
  <div class="fd-accordions"><slot /></div>
</template>
`,
  Accordion: `<script setup>
defineProps({ title: String, id: String });
</script>

<template>
  <details :id="id" class="fd-accordion">
    <summary>{{ title }}</summary>
    <div><slot /></div>
  </details>
</template>

<style>
.fd-accordion { border-bottom: 1px solid var(--vp-c-divider); padding: 8px 0; }
</style>
`,
  ImageZoom: `<template>
  <img class="fd-image-zoom" />
</template>
`,
  // The parts of tabs that a page composes itself.
  TabsList: stub("TabsList"),
  TabsTrigger: stub("TabsTrigger"),
  TabsContent: stub("TabsContent"),
};

/** The values of the `[framework]` param, from the `frameworks` of the site. */
const FRAMEWORKS = [
  ...readFileSync(path.join(APP, "lib/framework.ts"), "utf8").matchAll(
    /\{\s*value:\s*'([^']+)',\s*name:\s*'([^']+)'\s*\}/g,
  ),
].map(([, value, name]) => ({ value: value!, name: name! }));
const frameworkName = (value: string) => FRAMEWORKS.find((item) => item.value === value)?.name;
const FRAMEWORK_DIR = "(framework)/[framework]";
const DEFAULT_FRAMEWORK = FRAMEWORKS[0]!.value;

/** The languages of the translations, from the meta files of the root, like `meta.ja.json`: their pages are left out. */
const LOCALES = [...filesOf(SRC, () => true)]
  .map((file) => /^meta\.([\w-]+)\.(json|ts)$/.exec(file)?.[1])
  .filter((locale) => locale !== undefined);
const isTranslation = (file: string) =>
  LOCALES.some((locale) => path.posix.basename(file).includes(`.${locale}.`));
const isPage = (file: string) =>
  file.endsWith(".mdx") && !isTranslation(file) && !path.basename(file).startsWith(".");
const SOURCE_FILES = [...filesOf(SRC)];
const SOURCE_PAGES = SOURCE_FILES.filter(isPage);
const SOURCE_PAGE_SET = new Set(SOURCE_PAGES);

/** The components that both tools have: Vuesho's own, and their ports above for VitePress. */
const BUILT_IN = new Set(["Callout", ...Object.keys(vitepressPorts), "TypeTable"]);
const RENAMED: Record<string, string> = { "auto-type-table": "AutoTypeTable", feature: "Feature" };

/** The output path of a page or a file of the source for a framework, from the folder of the docs. */
function frameworkPath(file: string, framework: string | undefined): string {
  if (!framework || !(file === FRAMEWORK_DIR || file.startsWith(`${FRAMEWORK_DIR}/`))) return file;
  return `(framework)/${framework}${file.slice(FRAMEWORK_DIR.length)}`;
}

/** The URL of a file of the docs, as Fumadocs gives it: without the `(group)` folders and the `index` page. */
function urlOfFile(file: string, framework?: string): string {
  const url = frameworkPath(file, framework)
    .replace(/\.mdx?$/, "")
    .replace(/(^|\/)\([^/)]+\)(?=\/|$)/g, "")
    .replace(/^\//, "")
    .replace(/(^|\/)index$/, "");
  return `/docs/${url}`.replace(/\/$/, "");
}

/** The URLs of the pages of the port, and those of the pages of an `index` file. */
const URLS = new Set(["/docs"]);
const INDEX_URLS = new Set(["/docs"]);
for (const file of SOURCE_PAGES) {
  const frameworks = file.startsWith(`${FRAMEWORK_DIR}/`)
    ? FRAMEWORKS.map((item) => item.value)
    : [undefined];
  for (const framework of frameworks) {
    URLS.add(urlOfFile(file, framework));
    if (/(^|\/)index\.mdx$/.test(file)) INDEX_URLS.add(urlOfFile(file, framework));
  }
}
/** The top-level pages and folders of `[framework]`, which a link names without the framework. */
const FRAMEWORK_PAGES = new Set(
  SOURCE_FILES.filter((file) => file.startsWith(`${FRAMEWORK_DIR}/`))
    .map((file) =>
      file
        .slice(FRAMEWORK_DIR.length + 1)
        .split("/")[0]!
        .replace(/\.mdx$/, ""),
    )
    .filter((name) => !name.includes(".") && name !== "index"),
);

/**
 * A link of a page in a framework. A page of the Fumadocs site outside its docs, like the blog, and a page that the
 * port doesn't have, like a generated page of the API examples, is a link to the site.
 */
function frameworkLink(url: string, framework: string): string {
  if (/^\/(?!docs(\/|$|#)|$|#)/.test(url) && !url.startsWith("//")) {
    return `https://fumadocs.dev${url}`;
  }
  const name = /^\/docs\/([^/#?]+)/.exec(url)?.[1];
  if (name && FRAMEWORK_PAGES.has(name)) url = `/docs/${framework}${url.slice(5)}`;
  const page = url.replace(/[#?].*$/, "").replace(/\/$/, "");
  if (page.startsWith("/docs") && !URLS.has(page)) return `https://fumadocs.dev${url}`;
  return url;
}

/**
 * A link of a file of the docs. A relative link to an MDX file leads to its page, as `createRelativeLink()` of the
 * Fumadocs site resolves it, and one to a file that doesn't exist leads to the site.
 */
function linkOf(url: string, file: string, framework: string): string {
  const match = /^([^#?]+\.mdx?)([#?].*)?$/.exec(url);
  if (!match || /^([a-z]+:|\/)/i.test(url)) return frameworkLink(url, framework);
  const target = path.posix.join(path.posix.dirname(file), match[1]!);
  const page = SOURCE_PAGE_SET.has(target) ? urlOfFile(target, framework) : undefined;
  return `${page ?? `https://fumadocs.dev${urlOfFile(target)}`}${match[2] ?? ""}`;
}

/** An expression of a page, evaluated with the props of a page of the framework. */
function evaluate(
  expression: string,
  framework: string,
): { ok: true; value: unknown } | { ok: false } {
  try {
    const value: unknown = new Function(
      "props",
      "frameworkName",
      "frameworks",
      `return (${expression});`,
    )({ framework }, frameworkName, FRAMEWORKS);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

/**
 * Evaluates the code of a meta file or of the frontmatter a page exports, with its imports left out: the names it
 * imports, like an icon of `lucide-static`, are their names as strings.
 */
function evaluateModule(code: string, framework: string): unknown {
  const body = stripTypeScriptTypes(code)
    .replace(/^import [^;]*;?$/gm, "")
    .replace(/^export const /gm, "const ")
    .replace(/^export default /m, "return ");
  const globals: (string | symbol)[] = [
    "frameworks",
    "frameworkName",
    "Object",
    "JSON",
    "undefined",
  ];
  const names = new Proxy(
    {},
    {
      has: (_, key) => !globals.includes(key),
      get: (_, key) => (key === Symbol.unscopables ? undefined : String(key)),
    },
  );
  let value: unknown = new Function(
    "names",
    "frameworks",
    "frameworkName",
    `with (names) { ${body} }`,
  )(names, FRAMEWORKS, frameworkName);
  if (typeof value === "function") value = value({ framework });
  return value;
}

/** A meta file of a folder, as the port reads it. */
interface Meta {
  title?: string;
  root?: boolean;
  defaultOpen?: boolean;
  pages?: string[];
  icon?: unknown;
  $schema?: unknown;
}

/** The meta of each folder of the output, by its path from the folder of the docs, like `(framework)/next`. */
const META: Record<string, Meta> = {};
for (const file of SOURCE_FILES) {
  if (!/(^|\/)meta\.(json|ts)$/.test(file)) continue;
  const folder = path.posix.dirname(file) === "." ? "" : path.posix.dirname(file);
  const frameworks = folder.startsWith(FRAMEWORK_DIR)
    ? FRAMEWORKS.map((item) => item.value)
    : [DEFAULT_FRAMEWORK];
  for (const framework of frameworks) {
    const source = readFileSync(path.join(SRC, file), "utf8");
    const meta = (
      file.endsWith(".json")
        ? JSON.parse(source)
        : { ...(evaluateModule(source, framework) as Meta) }
    ) as Meta;
    // The tools render no icons without a plugin, so neither gets them.
    delete meta.icon;
    delete meta.$schema;
    META[frameworkPath(folder, framework)] = meta;
  }
}

const CALLOUT_CONTAINERS: Record<string, string> = {
  info: "info",
  warn: "warning",
  warning: "warning",
  error: "danger",
  success: "tip",
  idea: "tip",
};

/** What a port did, printed when it ends. */
interface Report {
  target: "vuesho" | "vitepress";
  sourcePages: number;
  pages: number;
  includes: number;
  includesInlined: number;
  droppedIcons: number;
  droppedTwoslash: number;
  /** The names of the components that pages use, and how many times. */
  components: Record<string, number>;
  unevaluated: string[];
  notes: string[];
}

/** A run of `[step]` headings and their content, converted to `<Steps>` in place of the nodes from `start` to `end`. */
interface StepsText {
  text: string;
  start: number;
  end: number;
}

/** The port of the docs to the Markdown of `target`, `vuesho` or `vitepress`, written to the folder `docsOut`. */
function port(target: "vuesho" | "vitepress", docsOut: string): Report {
  const vitepress = target === "vitepress";
  // An HTML block of VitePress ends at a blank line, so a value keeps its line breaks as character references.
  const attr = (value: unknown) =>
    vitepress ? attribute(value).replace(/\n/g, "&#10;") : attribute(value);
  const report: Report = {
    target,
    sourcePages: 0,
    pages: 0,
    includes: 0,
    includesInlined: 0,
    droppedIcons: 0,
    droppedTwoslash: 0,
    components: {},
    unevaluated: [],
    notes: [],
  };
  /** The files that pages include as they are, from the docs. */
  const included = new Set<string>();
  /** The files outside the docs that pages include, by their path in `_external/`. */
  const externals = new Map<string, string>();

  /**
   * The link of a page for the target. VitePress reads a link without a trailing slash as a file, like `guide.md`, so a
   * link to the page of an `index` file ends with a slash.
   */
  const link = (url: string, file: string, framework: string) => {
    const out = linkOf(url, file, framework);
    if (!vitepress) return out;
    const [, page = "", rest = ""] = /^([^#?]*)(.*)$/.exec(out)!;
    return INDEX_URLS.has(page) ? `${page}/${rest}` : out;
  };
  /** VitePress has no folders that stay out of the URL, so the files of a `(group)` folder are in its parent. */
  const ungroup = (file: string) =>
    vitepress && !file.startsWith("_external/")
      ? file.replace(/(^|\/)\([^/)]+\)(?=\/)/g, "").replace(/^\//, "")
      : file;
  const outPath = (file: string, framework: string | undefined) =>
    ungroup(frameworkPath(file, framework).replace(/\.mdx$/, ".md"));
  /** A Markdown file that pages include is a partial, which neither tool lists as a page. */
  const partialPath = (file: string) =>
    ungroup(
      path.posix
        .join(path.posix.dirname(file), `_${path.posix.basename(file).replace(/^\./, "")}`)
        .replace(/\.mdx$/, ".md"),
    );

  /** Converts the body of a file, without its frontmatter. `file` is its path from the docs. */
  function convert(source: string, file: string, framework: string): string {
    const tree = parseMdx(source);
    const slice = (node: Node) => source.slice(startOf(node), endOf(node));

    /** The source of a node, with its changed descendants spliced in. */
    function splice(node: Node): string {
      const children = childrenOf(node);
      if (!children?.length) return slice(node);
      let out = "";
      let at = startOf(node);
      for (const child of children) {
        out += source.slice(at, startOf(child)) + emit(child, node);
        at = endOf(child);
      }
      return out + source.slice(at, endOf(node));
    }

    /** The source of a node, each line after the first dedented to its column. */
    function dedent(text: string, node: Node): string {
      const column = node.position!.start.column - 1;
      if (!column) return text;

      const indent = new RegExp(`^ {0,${column}}`);
      return text
        .split("\n")
        .map((line, i) => (i === 0 ? line : line.replace(indent, "")))
        .join("\n");
    }

    /** The children of a flow element, each on its own, with blank lines between them. */
    function flowChildren(node: Node): string {
      return steps(childrenOf(node) ?? [], node)
        .map((part) => ("text" in part ? part.text : dedent(emit(part, node), part)))
        .join("\n\n");
    }

    /**
     * Vuesho reads `[step]` headings. For VitePress, a run of them is `<Steps>`, with a `<Step>` of each heading and
     * the content up to the next heading as deep or deeper.
     */
    function steps(children: Node[], parent: Node): (Node | StepsText)[] {
      if (!vitepress) return children;
      const isStep = (node: Node | undefined): node is Heading =>
        node?.type === "heading" && / \[step\]\s*$/.test(slice(node));
      const out: (Node | StepsText)[] = [];
      for (let i = 0; i < children.length; i++) {
        const first = children[i]!;
        if (!isStep(first)) {
          out.push(first);
          continue;
        }
        const { depth } = first;
        // A run goes on while a step heading of its depth follows, and a step ends at a heading as deep or deeper.
        const continues = (node: Node | undefined) => isStep(node) && node.depth === depth;
        const ends = (node: Node) => node.type === "heading" && node.depth <= depth;
        const list: Node[][] = [];
        while (continues(children[i])) {
          const body = [children[i++]!];
          while (i < children.length && !ends(children[i]!)) {
            body.push(children[i++]!);
          }
          list.push(body);
        }
        i--;
        const text = [
          "<Steps>",
          ...list.map((body) =>
            [
              "<Step>",
              body
                .map((node) => dedent(emit(node, parent), node).replace(/ \[step\]\s*$/, ""))
                .join("\n\n"),
              "</Step>",
            ].join("\n\n"),
          ),
          "</Steps>",
        ].join("\n\n");
        out.push({
          text,
          start: startOf(list[0]![0]!),
          end: endOf(list.at(-1)!.at(-1)!),
        });
      }
      return out;
    }

    /** The tag of a component, with its attributes and the slots of its attributes that hold elements. */
    function tagOf(node: JsxElement): {
      name: string;
      attributes: string;
      slots: { name: string; content: string }[];
    } {
      let name = RENAMED[node.name!] ?? node.name!;
      const list: (MdxJsxAttribute | MdxJsxExpressionAttribute)[] = [...node.attributes];
      // A story of the site, like `<Story.WithControl />`
      if (name.includes(".")) {
        list.unshift({ type: "mdxJsxAttribute", name: "story", value: name.split(".")[0]! });
        name = "StoryWithControl";
      }
      let attributes = "";
      const slots: { name: string; content: string }[] = [];
      for (const item of list) {
        if (item.type === "mdxJsxExpressionAttribute") {
          report.notes.push(`${file}: a spread attribute is left out`);
          continue;
        }
        const key = item.name === "className" ? "class" : item.name;
        if (item.value === null || item.value === undefined) {
          attributes += ` ${key}`;
          continue;
        }
        if (typeof item.value === "string") {
          const value = key === "href" ? link(item.value, file, framework) : item.value;
          attributes += ` ${key}=${attr(value)}`;
          continue;
        }
        const expression = item.value.value.trim();
        if (/^<>[\s\S]*<\/>$/.test(expression) && key !== "icon") {
          slots.push({ name: key, content: expression.slice(2, -3) });
          continue;
        }
        // An element as a value, like the icon of a card, has no form in either tool.
        if (expression.startsWith("<")) {
          report.droppedIcons++;
          continue;
        }
        const result = evaluate(expression, framework);
        if (result.ok && typeof result.value === "string") {
          attributes += ` ${key}=${attr(result.value)}`;
        } else if (result.ok) {
          attributes += ` :${key}=${attr(expression.replace(/\s*\n\s*/g, " "))}`;
        } else {
          // An expression of names that the page imports: its source, as a stub shows it.
          attributes += ` ${key}=${attr(expression)}`;
          report.unevaluated.push(`${file}: ${key}={${expression.slice(0, 40)}}`);
        }
      }
      if (/^[A-Z]/.test(name)) report.components[name] = (report.components[name] ?? 0) + 1;
      return { name, attributes, slots };
    }

    function element(node: JsxElement, parent: Node): string {
      const flow = node.type === "mdxJsxFlowElement";
      const children: Node[] = node.children;
      const inline = () => children.map((child) => emit(child, node)).join("");
      if (node.name === "show") {
        const when = attributeOf(node, "when")!;
        const expression = (when.value as MdxJsxAttributeValueExpression).value;
        const result = evaluate(expression, framework);
        if (!result.ok) report.unevaluated.push(`${file}: show ${expression}`);
        if (!result.ok || !result.value) return "";
        return flow ? flowChildren(node) : inline();
      }
      if (node.name === "include") return include(node, parent);
      if (node.name === null) return flow ? flowChildren(node) : inline();
      const { name, attributes, slots } = tagOf(node);
      if (vitepress && name === "Callout") return callout(node);
      const slotText = slots
        .map((slot) => `<template #${slot.name}>${slot.content}</template>`)
        .join("");
      if (!node.children.length && !slotText) return `<${name}${attributes} />`;
      if (!flow) return `<${name}${attributes}>${slotText}${inline()}</${name}>`;
      return `<${name}${attributes}>${slotText ? `\n${slotText}` : ""}\n\n${flowChildren(node)}\n\n</${name}>`;
    }

    /** A Callout of VitePress is a container. */
    function callout(node: JsxElement): string {
      const type = attributeOf(node, "type")?.value ?? "info";
      const title = attributeOf(node, "title");
      const text =
        typeof title?.value === "string"
          ? title.value
          : (title?.value?.value
              ?.trim()
              .replace(/^<>|<\/>$/g, "")
              .replace(/<code>(.*?)<\/code>/g, "`$1`") ?? "");
      const children: Node[] = node.children;
      const body =
        node.type === "mdxJsxFlowElement"
          ? flowChildren(node)
          : children.map((child) => emit(child, node)).join("");
      const container = typeof type === "string" ? CALLOUT_CONTAINERS[type] : undefined;
      return `::: ${container ?? "info"}${text ? ` ${text}` : ""}\n${body}\n:::`;
    }

    function include(node: JsxElement, parent: Node): string {
      const children: Node[] = node.children;
      const text = children
        .flatMap((child): Node[] => (child.type === "paragraph" ? child.children : [child]))
        .map((child) => ("value" in child ? child.value : ""))
        .join("")
        .trim();
      const get = (name: string) => {
        const item = attributeOf(node, name);
        if (!item) return undefined;
        return typeof item.value === "string" ? item.value : (item.value?.value ?? true);
      };
      const cwd = get("cwd") !== undefined;
      const [specifier = "", section] = text.split("#");
      // With `cwd`, the path is from the app of the docs, and a file outside the docs is copied to `_external/`.
      const absolute = cwd
        ? path.join(APP, specifier)
        : path.resolve(SRC, path.dirname(file), specifier);
      const external = !absolute.startsWith(SRC + path.sep);
      const from = external
        ? `_external/${path.relative(REPO, absolute)}`
        : path.relative(SRC, absolute);
      if (external) externals.set(from, absolute);
      const extension = path.extname(specifier);
      const markdown = extension === ".md" || extension === ".mdx";
      const meta = get("meta");
      const lang = get("lang");
      const content = readFileSync(absolute, "utf8");
      // A file that reads the framework of the page is written in place, for the framework.
      const readsProps = markdown && /props\.|<show\b/.test(content);
      const sectionByElement =
        markdown && section && new RegExp(`id=["']${section}["']`).test(content);
      // VitePress reads the path of a snippet up to a space or `[`, and a section only under a heading.
      const vitepressCant =
        vitepress &&
        (sectionByElement || (!markdown && /[[\]\s{}]/.test(path.relative(SRC, absolute))));
      if (readsProps || vitepressCant) {
        report.includesInlined++;
        // In place of the element: the lines after the first at its column, as in a list item.
        const pad = " ".repeat(node.position!.start.column - 1);
        const indent = (value: string) =>
          value
            .replace(/\n$/, "")
            .split("\n")
            .map((line, i) => (i && line ? pad + line : line))
            .join("\n");
        if (!markdown) {
          return indent(
            `\`\`\`${lang ?? extension.slice(1)}${meta ? ` ${meta}` : ""}\n${content.replace(/\n$/, "")}\n\`\`\``,
          );
        }
        const body = splitFrontmatter(content).body;
        return indent(section ? sectionOf(body, from, section) : convert(body, from, framework));
      }
      report.includes++;
      const outFile = markdown ? partialPath(from) : ungroup(frameworkPath(from, framework));
      const fromPage = outPath(file, framework);
      let relative = path.posix.relative(path.posix.dirname(fromPage), outFile);
      if (!relative.startsWith(".")) relative = `./${relative}`;
      included.add(from);
      if (vitepress) {
        if (markdown) return `<!--@include: ${relative}${section ? `#${section}` : ""}-->`;
        // A `meta` without a value is `true`, which names neither a title nor a tab.
        const label = typeof meta === "string" && /(?:title|tab)="([^"]*)"/.exec(meta)?.[1];
        let out = `<<< ${relative}${lang ? `{${lang}}` : ""}${label ? ` [${label}]` : ""}`;
        if (typeof meta === "string" && /tab="/.test(meta)) {
          const siblings = childrenOf(parent)!;
          const i = siblings.indexOf(node);
          const isTab = (sibling: Node | undefined) =>
            sibling?.type === "mdxJsxFlowElement" &&
            sibling.name === "include" &&
            sibling.attributes.some(
              (item) =>
                item.type === "mdxJsxAttribute" &&
                item.name === "meta" &&
                typeof item.value === "string" &&
                /tab=/.test(item.value),
            );
          if (!isTab(siblings[i - 1])) out = `::: code-group\n${out}`;
          if (!isTab(siblings[i + 1])) out = `${out}\n:::`;
        }
        return out;
      }
      const inDocs = cwd && !external;
      const attributes = `${inDocs ? " cwd" : ""}${lang ? ` lang=${attr(lang)}` : ""}${meta ? ` meta=${attr(meta)}` : ""}`;
      return `<include${attributes}>${inDocs ? `content/docs/${outFile}` : relative}${section ? `#${section}` : ""}</include>`;
    }

    /** The section of a file in the element with the id, converted. */
    function sectionOf(body: string, from: string, id: string): string {
      const find = (node: Node): MdxJsxFlowElement | undefined => {
        if (
          node.type === "mdxJsxFlowElement" &&
          node.attributes.some(
            (item) => item.type === "mdxJsxAttribute" && item.name === "id" && item.value === id,
          )
        ) {
          return node;
        }
        for (const child of childrenOf(node) ?? []) {
          const found = find(child);
          if (found) return found;
        }
      };
      const found = find(parseMdx(body));
      if (!found) {
        report.notes.push(`${file}: no section ${id}`);
        return "";
      }
      const inner = body.slice(startOf(found.children[0]!), endOf(found.children.at(-1)!));
      return convert(inner, from, framework);
    }

    function code(node: Extract<Node, { type: "code" }>, parent: Node): string {
      const text = slice(node);
      const newline = text.indexOf("\n");
      const first = newline === -1 ? text : text.slice(0, newline);
      const fence = /^(\s*)(`{3,}|~{3,})/.exec(first)!;
      let meta = (node.meta ?? "")
        .replace(/\s*\btwoslash\b/, () => (report.droppedTwoslash++, ""))
        .trim();
      const lang = node.lang ?? "";
      const rest = newline === -1 ? "" : text.slice(newline);
      if (!vitepress) return `${fence[0]}${lang}${meta ? ` ${meta}` : ""}${rest}`;
      // VitePress: `title="x"` is `[x]`, a block with a `tab` is a block of a code group, and an `npm` block is a code
      // group of the package managers.
      const title = /title=["']([^"']*)["']/.exec(meta)?.[1];
      const tab = /\btab=["']([^"']*)["']/.exec(meta)?.[1];
      meta = meta
        .replace(/[\w-]+=("[^"]*"|'[^']*'|\S+)/g, "")
        .replace(/\bnoCopy\b|\blineNumbers\b/g, "")
        .trim();
      if (lang === "npm" || lang === "package-install") {
        let command = node.value;
        if (lang === "package-install" && !/^np[mx]/.test(command)) {
          command = `npm install ${command}`;
        }
        const blocks = (["npm", "pnpm", "yarn", "bun"] as const).map(
          (manager) =>
            `${fence[2]}bash [${manager}]\n${manager === "npm" ? command : convertNpm(command, manager)}\n${fence[2]}`,
        );
        return `::: code-group\n${blocks.join("\n")}\n:::`;
      }
      const label = tab ?? title;
      let out = `${fence[2]}${lang}${meta ? ` ${meta}` : ""}${label ? ` [${label}]` : ""}${rest}`;
      if (tab !== undefined) {
        const siblings = childrenOf(parent)!;
        const i = siblings.indexOf(node);
        const isTab = (sibling: Node | undefined) =>
          sibling?.type === "code" && /\btab=["']/.test(sibling.meta ?? "");
        if (!isTab(siblings[i - 1])) out = `::: code-group\n${out}`;
        if (!isTab(siblings[i + 1])) out = `${out}\n:::`;
      }
      return out;
    }

    function emit(node: Node, parent: Node): string {
      switch (node.type) {
        case "mdxjsEsm":
          return "";
        case "mdxFlowExpression":
        case "mdxTextExpression": {
          const value = node.value.trim();
          if (/^\/\*[\s\S]*\*\/$/.test(value) || !value) return "";
          const conditional = /^([^&]+?)&&\s*<>([\s\S]*)<\/>$/.exec(value);
          if (conditional) {
            const result = evaluate(conditional[1]!, framework);
            return result.ok && result.value ? conditional[2]! : "";
          }
          const result = evaluate(value, framework);
          if (result.ok && typeof result.value === "string") return result.value;
          // Both tools read braces outside `{{ }}` as text.
          report.unevaluated.push(`${file}: {${value.slice(0, 40)}}`);
          return `{${value}}`;
        }
        case "mdxJsxFlowElement":
        case "mdxJsxTextElement":
          return element(node, parent);
        case "code":
          return code(node, parent);
        case "heading": {
          const text = splice(node);
          if (!vitepress) return text;
          return text.replace(/\s*\[#([\w-]+)\]/, " {#$1}").replace(/\s*\[!?toc\]/g, "");
        }
        case "link": {
          const text = splice(node);
          const url = link(node.url, file, framework);
          if (url === node.url) return text;
          return text.replace(`(<${node.url}>`, `(${url}`).replace(`(${node.url}`, `(${url}`);
        }
        default:
          return childrenOf(node)?.length ? splice(node) : slice(node);
      }
    }

    // The root: its children as written, with the steps grouped and blank lines between what changed.
    let body = "";
    let at = 0;
    for (const part of steps(tree.children, tree)) {
      const start = "text" in part ? part.start : startOf(part);
      body += (at ? source.slice(at, start) : "") + ("text" in part ? part.text : emit(part, tree));
      at = "text" in part ? part.end : endOf(part);
    }
    body = body.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "");
    return body.endsWith("\n") ? body : `${body}\n`;
  }

  /** A page for a framework: its frontmatter, with the description it exports, and its body. */
  function convertPage(file: string, framework: string): string {
    const { yaml, body } = splitFrontmatter(readFileSync(path.join(SRC, file), "utf8"));
    const frontmatter = (YAML.parse(yaml) ?? {}) as Record<string, unknown>;
    delete frontmatter.icon;
    for (const node of parseMdx(body).children) {
      const match =
        node.type === "mdxjsEsm" &&
        /export const frontmatter = (\{[\s\S]*\});?\s*$/.exec(node.value);
      if (!match) continue;
      try {
        const exported = evaluateModule(`export default ${match[1]}`, framework) as {
          description?: unknown;
        };
        if (typeof exported.description === "string" && !frontmatter.description) {
          frontmatter.description = exported.description;
        }
      } catch (error) {
        report.notes.push(
          `${file}: the exported frontmatter is left out (${(error as Error).message})`,
        );
      }
    }
    let content = convert(body, file, framework);
    // VitePress's default theme renders neither the title nor the description of the frontmatter, which Vuesho's
    // layout renders, so they are the first lines of the page.
    if (vitepress) {
      content = `# ${frontmatter.title}\n\n${frontmatter.description ? `${frontmatter.description}\n\n` : ""}${content}`;
    }
    return `---\n${YAML.stringify(frontmatter).trim()}\n---\n\n${content}`;
  }

  for (const file of SOURCE_PAGES) {
    report.sourcePages++;
    const frameworks = file.startsWith(`${FRAMEWORK_DIR}/`)
      ? FRAMEWORKS.map((item) => item.value)
      : [undefined];
    for (const framework of frameworks) {
      write(
        path.join(docsOut, outPath(file, framework)),
        convertPage(file, framework ?? DEFAULT_FRAMEWORK),
      );
      report.pages++;
    }
  }
  // The Markdown files that pages include, as partials. They read no props, or they would be written in place.
  for (const file of included) {
    if (!/\.mdx?$/.test(file)) continue;
    const absolute = externals.get(file) ?? path.join(SRC, file);
    const { body } = splitFrontmatter(readFileSync(absolute, "utf8"));
    write(path.join(docsOut, partialPath(file)), convert(body, file, DEFAULT_FRAMEWORK));
  }
  // The other files of the docs, like images and the code that pages include, in each folder of a framework too.
  for (const file of SOURCE_FILES) {
    if (file.endsWith(".mdx") || isTranslation(file) || /(^|\/)meta\.(json|ts)$/.test(file))
      continue;
    const targets = file.startsWith(`${FRAMEWORK_DIR}/`)
      ? FRAMEWORKS.map((item) => ungroup(frameworkPath(file, item.value)))
      : [ungroup(file)];
    for (const target of targets) copy(path.join(SRC, file), path.join(docsOut, target));
  }
  for (const [file, absolute] of externals) copy(absolute, path.join(docsOut, file));
  return report;
}

/**
 * An item of the sidebar of VitePress: a page, a group of items, or, while a folder is read, a separator or the place of
 * the rest of its pages.
 */
interface SidebarItem {
  text?: string;
  link?: string;
  collapsed?: boolean;
  items?: SidebarItem[];
  separator?: string;
  rest?: boolean;
}

/** The items of a folder in the sidebar, and the link and the title of its `index` page. */
interface FolderItems {
  items: SidebarItem[];
  index: string | undefined;
  indexTitle: string | undefined;
}

/** The sidebar of VitePress, from the meta files, as Fumadocs builds its page tree from them. */
function sidebarOf(docsDir: string): Record<string, SidebarItem[]> {
  const titleOf = (file: string) =>
    (
      YAML.parse(/^---\n([\s\S]*?)\n---/.exec(readFileSync(file, "utf8"))?.[1] ?? "") as {
        title?: string;
      } | null
    )?.title;
  const linkOf = (file: string) => {
    const url = `/docs/${file
      .replace(/\.md$/, "")
      .replace(/(^|\/)\([^/)]+\)(?=\/|$)/g, "")
      .replace(/^\//, "")
      .replace(/(^|\/)index$/, "")}`.replace(/\/$/, "");
    return /(^|\/)index\.md$/.test(file) ? `${url}/` : url;
  };
  const nameOf = (name: string) => name[0]!.toUpperCase() + name.slice(1).replace(/-/g, " ");
  const isDir = (file: string) => statSync(file, { throwIfNoEntry: false })?.isDirectory() ?? false;
  const entriesOf = (dir: string) => {
    const absolute = path.join(docsDir, dir);
    if (!isDir(absolute)) return [];
    return readdirSync(absolute)
      .filter((name) => !name.startsWith("_") && !name.startsWith("."))
      .filter((name) => name.endsWith(".md") || isDir(path.join(absolute, name)))
      .map((name) => ({ name: name.replace(/\.md$/, ""), folder: !name.endsWith(".md") }));
  };
  const sidebars: Record<string, SidebarItem[]> = {};
  function folder(dir: string): FolderItems {
    const meta = META[dir] ?? {};
    const entries = entriesOf(dir);
    const used = new Set<string>();
    const items: SidebarItem[] = [];
    const page = (file: string): SidebarItem => ({
      text: titleOf(path.join(docsDir, file)) ?? nameOf(path.basename(file, ".md")),
      link: linkOf(file),
    });
    const node = (name: string): SidebarItem | null | undefined => {
      const file = dir ? `${dir}/${name}` : name;
      if (existsSync(path.join(docsDir, `${file}.md`))) return page(`${file}.md`);
      if (isDir(path.join(docsDir, file))) return sub(file);
    };
    const sub = (file: string): SidebarItem | null => {
      const ownMeta = META[file] ?? {};
      const own = folder(file);
      if (ownMeta.root) {
        sidebars[`${linkOf(file)}/`] = own.items;
        return null;
      }
      return {
        text:
          ownMeta.title ??
          own.indexTitle ??
          nameOf(path.basename(file).replace(/^\((.*)\)$/, "$1")),
        collapsed: !ownMeta.defaultOpen,
        ...(own.index ? { link: own.index } : {}),
        items: own.items,
      };
    };
    const hasIndex = entries.some((entry) => entry.name === "index" && !entry.folder);
    const index = hasIndex ? `${dir ? `${dir}/` : ""}index.md` : undefined;
    const rest = () => {
      const left = entries
        .filter((entry) => !used.has(entry.name) && !(entry.name === "index" && !entry.folder))
        .sort((a, b) => Number(a.folder) - Number(b.folder) || a.name.localeCompare(b.name));
      const out: SidebarItem[] = [];
      for (const entry of left) {
        used.add(entry.name);
        const item = node(entry.name);
        if (item) out.push(item);
      }
      return out;
    };
    for (const item of meta.pages ?? ["..."]) {
      const separator = /^---(?:\[[^\]]*\])?(.+)---$/.exec(item);
      const link = /^(?:external:)?(?:\[[^\]]+\])?\[([^\]]+)\]\(([^)]+)\)$/.exec(item);
      if (separator) items.push({ separator: separator[1]! });
      else if (link) items.push({ text: link[1]!, link: link[2]! });
      else if (item === "..." || item === "z...a") items.push({ rest: true });
      else if (item.startsWith("!")) used.add(item.slice(1));
      else if (item.startsWith("...")) {
        const name = item.slice(3);
        used.add(name);
        const own = folder(dir ? `${dir}/${name}` : name);
        if (own.index) items.push({ text: own.indexTitle, link: own.index });
        items.push(...own.items);
      } else {
        used.add(item.split("/")[0]!);
        const found = node(item);
        if (found) items.push(found);
      }
    }
    // The rest, once the named items are known.
    const listed = items.flatMap((item) => (item.rest ? rest() : [item])).filter(Boolean);
    // A separator groups the items that follow it.
    const grouped: SidebarItem[] = [];
    let group: { text: string; items: SidebarItem[] } | null = null;
    for (const item of listed) {
      if (item.separator) {
        group = { text: item.separator, items: [] };
        grouped.push(group);
      } else if (group) group.items.push(item);
      else grouped.push(item);
    }
    const indexLink = index && !(meta.pages ?? []).includes("index") ? linkOf(index) : undefined;
    return {
      items: grouped,
      index: indexLink,
      indexTitle: index ? titleOf(path.join(docsDir, index)) : undefined,
    };
  }
  const top = folder("");
  if (top.items.length) sidebars["/docs/"] ??= top.items;
  // The root folders that no meta file lists, like the API examples.
  for (const dir of Object.keys(META)) {
    if (META[dir]!.root && isDir(path.join(docsDir, dir)) && !sidebars[`${linkOf(dir)}/`]) {
      sidebars[`${linkOf(dir)}/`] = folder(dir).items;
    }
  }
  return sidebars;
}

/** The home page, which the pages link to: the Fumadocs site has a landing page outside its docs. */
const home = (docs: string) => `---
title: Fumadocs
description: The documentation framework for React
---

Read the [documentation](${docs}).
`;

// ---- Vuesho: the pages in `content/`, the meta files as `meta.json`, and the stubs in `src/components/content/`
const vueshoSite = path.join(SITES, "fumadocs-vuesho");
rmSync(vueshoSite, { recursive: true, force: true });
const vuesho = port("vuesho", path.join(vueshoSite, "content/docs"));
for (const [dir, meta] of Object.entries(META)) {
  const folder = path.join(vueshoSite, "content/docs", dir);
  if (existsSync(folder)) write(path.join(folder, "meta.json"), JSON.stringify(meta, null, 2));
}
write(path.join(vueshoSite, "content/meta.json"), JSON.stringify({ pages: ["docs"] }, null, 2));
write(path.join(vueshoSite, "content/index.md"), home("/docs"));
copy(path.join(APP, "public"), path.join(vueshoSite, "public"));
const vueshoStubs = Object.keys(vuesho.components)
  .filter((name) => !BUILT_IN.has(name))
  .sort();
writeStubs(path.join(vueshoSite, "src/components/content"), vueshoStubs);
writeVueshoSite(vueshoSite, {
  name: "Fumadocs",
  description: "The documentation framework for React",
  deadLinks: [
    "The pages have dead links that VitePress doesn't check, like the ids of tabs, which the tabs open from the",
    "hash while the HTML has no element with them, and links to the dev server, which VitePress skips with",
    '`ignoreDeadLinks: "localhostLinks"`. The check lists them and the build goes on.',
  ],
  // The pages write steps as `[step]` headings, which the docs of Fumadocs render as steps.
  steps: true,
});
write(
  path.join(vueshoSite, "vite.config.ts"),
  `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

// A static output, as VitePress builds.
export default defineConfig({ plugins: [vuesho()], nitro: { preset: "static" } });
`,
);

// ---- VitePress: the pages in `docs/`, the sidebar of the meta files, and the components registered by the theme
const vitepressSite = path.join(SITES, "fumadocs-vitepress");
rmSync(vitepressSite, { recursive: true, force: true });
const vitepress = port("vitepress", path.join(vitepressSite, "docs/docs"));
write(path.join(vitepressSite, "docs/index.md"), home("/docs/"));
copy(path.join(APP, "public"), path.join(vitepressSite, "docs/public"));
const used = Object.keys(vitepress.components).filter((name) => name !== "Callout");
const ported = used.filter((name) => name in vitepressPorts).sort();
const stubbed = used.filter((name) => !(name in vitepressPorts)).sort();
const config = path.join(vitepressSite, "docs/.vitepress");
writeStubs(path.join(config, "components"), stubbed);
for (const name of ported)
  write(path.join(config, "components", `${name}.vue`), vitepressPorts[name]!);
const components = [...ported, ...stubbed].sort();
write(
  path.join(config, "config.mts"),
  `import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "en-US",
  title: "Fumadocs",
  description: "The documentation framework for React",
  cleanUrls: true,
  // The pages link to the dev server of their framework.
  ignoreDeadLinks: "localhostLinks",
  srcExclude: ["**/_*.md", "**/_external/**"],
  themeConfig: {
    search: { provider: "local" },
    sidebar: ${JSON.stringify(sidebarOf(path.join(vueshoSite, "content/docs")))},
  },
});
`,
);
writeVitepressSite(vitepressSite, { components, modules: VITEPRESS_MODULES });

for (const report of [vuesho, vitepress]) {
  const { components: names, unevaluated, notes, ...counts } = report;
  console.log(
    JSON.stringify({
      ...counts,
      components: Object.keys(names).length,
      unevaluated: unevaluated.length,
      notes,
    }),
  );
}
