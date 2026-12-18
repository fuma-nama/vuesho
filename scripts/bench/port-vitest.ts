import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  isArrayLiteralExpression,
  isObjectLiteralExpression,
  isPropertyAssignment,
  type Node,
} from "typescript/ast";
import { API } from "typescript/sync";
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
  options: { vitest: { type: "string" }, out: { type: "string" } },
});
if (!args.vitest || !args.out) {
  throw new Error("Usage: node scripts/bench/port-vitest.ts --vitest <checkout> --out <sites>");
}
const REPO = path.resolve(args.vitest);
const DOCS = path.join(REPO, "docs");
const MODULES = path.join(DOCS, "node_modules");
const SITES = path.resolve(args.out);
if (!existsSync(path.join(MODULES, "vitepress/package.json"))) {
  throw new Error(`${MODULES} has no \`vitepress\`: run \`pnpm install\` in ${REPO}.`);
}
const VERSION = (
  JSON.parse(readFileSync(path.join(REPO, "package.json"), "utf8")) as { version: string }
).version;

const HTML_TAGS = new Set(
  `a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup
data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head
header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object
ol optgroup option output p param picture pre progress q rp rt ruby s samp script section select slot small source span
strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr svg
path circle rect g line polyline polygon center font`.split(/\s+/),
);

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/;

const yamlString = (value: unknown) => JSON.stringify(String(value));

type FenceLine = "open" | "body" | "close" | false;

function mapLines(
  source: string,
  onLine: (
    line: string,
    fence: FenceLine,
    index: number,
    match?: RegExpExecArray,
  ) => string | string[],
): string {
  const lines = source.split("\n");
  const out: string[] = [];
  const push = (mapped: string | string[]) => {
    if (typeof mapped === "string") out.push(mapped);
    else out.push(...mapped);
  };

  let close: RegExp | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (close) {
      if (close.test(line)) {
        close = null;
        push(onLine(line, "close", i));
      } else push(onLine(line, "body", i));
      continue;
    }
    const match = FENCE.exec(line);
    const isInlineCode = match !== null && match[2]![0] === "`" && match[3]!.includes("`");
    if (match && !isInlineCode) {
      const fence = match[2]!;
      close = new RegExp(`^\\s*${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`);
      push(onLine(line, "open", i, match));
      continue;
    }
    push(onLine(line, false, i));
  }
  return out.join("\n");
}

function outsideCode(line: string, rewrite: (text: string) => string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const tick = line.indexOf("`", i);
    if (tick === -1) {
      out += rewrite(line.slice(i));
      break;
    }
    out += rewrite(line.slice(i, tick));
    let n = 0;
    while (line[tick + n] === "`") n++;
    const run = "`".repeat(n);
    const end = line.indexOf(run, tick + n);
    const isClosed = end !== -1 && line[end + n] !== "`";
    if (!isClosed) {
      out += run;
      i = tick + n;
      continue;
    }
    out += line.slice(tick, end + n);
    i = end + n;
  }
  return out;
}

function urlOf(file: string): string {
  const url = file.replace(/\.mdx?$/, "").replace(/(^|\/)index$/, "");
  return `/${url}`.replace(/\/$/, "") || "/";
}

const VITEST_COPIED: Record<string, string> = {
  Advanced: "components",
  ArrowDown: "components",
  Box: "components",
  CRoot: "components",
  ChangelogButton: "components",
  CopyPrompt: "components",
  CourseLink: "components",
  Deprecated: "components",
  Experimental: "components",
  FeaturesList: "components",
  ListItem: "components",
  MoonPhase: "components",
  Version: "components",
  SupportedVersions: "theme",
};

const VITEST_STUBS: Record<string, string> = {
  Home: `<template>
  <div class="home-stub">
    <h1>Vitest</h1>
    <p>Next Generation testing framework</p>
    <a href="/guide/">Get started</a>
  </div>
</template>
`,
  BlogIndex: `<template>
  <div class="blog-index-stub"><p>The latest posts of the Vitest blog.</p></div>
</template>
`,
  VPTeamPage: `<template>
  <div class="team-page"><slot /></div>
</template>
`,
  VPTeamPageTitle: `<template>
  <div class="team-page-title">
    <h1><slot name="title" /></h1>
    <p><slot name="lead" /></p>
  </div>
</template>
`,
  VPTeamPageSection: `<template>
  <section class="team-page-section">
    <h2><slot name="title" /></h2>
    <p><slot name="lead" /></p>
    <slot name="members" />
  </section>
</template>
`,
  VPTeamMembers: `<script setup lang="ts">
defineProps<{ members: { name: string; title?: string }[]; size?: string }>();
</script>

<template>
  <ul class="team-members">
    <li v-for="member in members" :key="member.name">{{ member.name }}<template v-if="member.title"> ({{ member.title }})</template></li>
  </ul>
</template>
`,
};

const BADGE = `<script setup lang="ts">
withDefaults(defineProps<{ text?: string; type?: "info" | "tip" | "warning" | "danger" }>(), { type: "tip" });
</script>

<template>
  <span class="VPBadge" :class="type"><slot>{{ text }}</slot></span>
</template>

<style scoped>
.VPBadge { display: inline-block; margin-left: 2px; border: 1px solid transparent; border-radius: 12px; padding: 0 10px; line-height: 22px; font-size: 12px; font-weight: 500; transform: translateY(-2px); }
.VPBadge.info { color: #67676c; background-color: rgba(142, 150, 170, 0.14); }
.VPBadge.tip { color: #3451b2; background-color: rgba(100, 108, 255, 0.14); }
.VPBadge.warning { color: #915930; background-color: rgba(234, 179, 8, 0.14); }
.VPBadge.danger { color: #b8272c; background-color: rgba(244, 63, 94, 0.14); }
</style>
`;

type Tool = "vitepress" | "vuesho";

const PARTS_OF_COMPONENTS = new Set(["ListItem"]);

function vitestComponentNames(tool: Tool): string[] {
  return [
    ...Object.keys(VITEST_COPIED),
    ...Object.keys(VITEST_STUBS),
    ...(tool === "vuesho" ? ["Badge"] : []),
  ]
    .filter((name) => !PARTS_OF_COMPONENTS.has(name))
    .sort();
}

function vitestComponents(docs: string, dir: string, tool: Tool): string[] {
  const vuesho = tool === "vuesho";
  for (const [name, folder] of Object.entries(VITEST_COPIED)) {
    let source = readFileSync(path.join(docs, ".vitepress", folder, `${name}.vue`), "utf8");
    source = source.replace(
      /import \{ VPBadge \} from '@voidzero-dev\/vitepress-theme'/,
      vuesho
        ? "import Badge from './Badge.vue'"
        : "import { VPBadge as Badge } from 'vitepress/theme'",
    );
    source = source.replace(/<VPBadge/g, "<Badge").replace(/<\/VPBadge>/g, "</Badge>");
    if (vuesho && /<Badge/.test(source) && !/import Badge/.test(source)) {
      source = /<script setup[^>]*>/.test(source)
        ? source.replace(
            /<script setup([^>]*)>/,
            "<script setup$1>\nimport Badge from './Badge.vue'",
          )
        : `<script setup>\nimport Badge from './Badge.vue'\n</script>\n\n${source}`;
    }
    write(path.join(dir, `${name}.vue`), source);
  }
  for (const [name, source] of Object.entries(VITEST_STUBS)) {
    write(path.join(dir, `${name}.vue`), source);
  }
  if (vuesho) write(path.join(dir, "Badge.vue"), BADGE);
  return vitestComponentNames(tool);
}

const EXCLUDED = [/^guide\/examples\//, /^guide\/cli-generated\.md$/, /^AGENTS\.md$/];
const CALLOUTS: Record<string, string> = {
  tip: "info",
  info: "info",
  note: "info",
  warning: "warn",
  danger: "error",
  caution: "error",
  important: "warn",
};
const COMPONENTS = new Set([
  ...vitestComponentNames("vuesho"),
  ..."Callout Cards Card Steps Step Tabs Tab Files File Folder Accordions Accordion".split(" "),
]);

interface Report {
  pages: number;
  includes: number;
  droppedLineHighlights: number;
  droppedTwoslash: number;
  escapedTags: Record<string, number>;
  notes: string[];
}

const report: Report = {
  pages: 0,
  includes: 0,
  droppedLineHighlights: 0,
  droppedTwoslash: 0,
  escapedTags: {},
  notes: [],
};

function outPath(file: string): string {
  if (file.startsWith("guide/examples/")) {
    return file.replace(/^guide\/examples\//, "guide/_examples/");
  }
  if (file === "guide/cli-generated.md") return "guide/_cli-generated.md";
  return file;
}

function link(url: string, from: string): string {
  if (/^([a-z]+:|#|\/\/)/i.test(url)) return url;
  const [target, hash = ""] = url.split("#");
  if (!target || (target.startsWith("/") && !/(\.md|\.html|\/index)$/.test(target))) return url;
  if (
    !target.startsWith("/") &&
    !target.startsWith(".") &&
    !/\.(md|html)$/.test(target) &&
    /\./.test(path.posix.basename(target))
  ) {
    return url;
  }
  const file = target.startsWith("/")
    ? target.slice(1)
    : path.posix.join(path.posix.dirname(from), target);
  return urlOf(file.replace(/\.html$/, "")) + (hash ? `#${hash}` : "");
}

function fenceInfo(info: string, tab: string | undefined): string {
  let [lang = "", ...rest] = info.trim().split(/\s+/);
  const meta = rest.join(" ");
  const title = /\[([^\]]*)\]/.exec(info)?.[1];
  if (/\{[\d,\s-]+\}/.test(lang + meta)) report.droppedLineHighlights++;
  if (/twoslash/.test(meta)) report.droppedTwoslash++;
  const lineNumbers = /:line-numbers/.test(lang);
  lang = lang.replace(/\{.*$/, "").replace(/:.*$/, "").replace(/\[.*$/, "");
  let out = lang;
  if (tab !== undefined) out += ` tab=${attribute(title ?? tab)}`;
  else if (title) out += ` title=${attribute(title)}`;
  if (lineNumbers) out += " lineNumbers";
  return out;
}

function text(segment: string, from: string): string {
  segment = segment.replace(/\]\(([^)\s]+)\)/g, (_, url: string) => `](${link(url, from)})`);
  return segment.replace(
    /<(\/?)([A-Za-z][\w.-]*)?/g,
    (match, slash: string, name: string | undefined) => {
      if (
        !name ||
        (HTML_TAGS.has(name.toLowerCase()) && /^[a-z]/.test(name)) ||
        COMPONENTS.has(name)
      ) {
        return match;
      }
      report.escapedTags[name] = (report.escapedTags[name] ?? 0) + 1;
      return `\\<${slash}${name}`;
    },
  );
}

/**
 * Joins the text lines of a raw HTML block onto the tags around them. VitePress reads a block that starts with a tag on
 * a line of its own as raw HTML up to a blank line, as markdown-it does, so its text stays plain, while Vuesho reads
 * the content of a component as Markdown, where text on lines of its own is a paragraph: the lead of
 * `<VPTeamPageTitle>` on `/team` would be a `<p>` inside its `<p>`, which the browser's parser splits. A `<script>`,
 * `<style>` or `<pre>` block keeps its lines, as markdown-it reads it to its closing tag.
 */
function joinHtmlText(body: string): string {
  const out: string[] = [];
  let fence: string | null = null;
  let html = false;
  let raw: string | null = null;
  let lastLineEndsInText = false;
  for (const line of body.split("\n")) {
    const marker = FENCE.exec(line)?.[2];
    const isTag = /^\s*</.test(line);
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    } else if (raw) {
      if (line.includes(`</${raw}>`)) raw = null;
    } else if (!line.trim()) {
      html = lastLineEndsInText = false;
    } else if (!html && marker) {
      fence = marker;
    } else if (!html && (out.length === 0 || !out.at(-1)!.trim())) {
      raw = /^ {0,3}<(script|style|pre)\b/i.exec(line)?.[1]!.toLowerCase() ?? null;
      if (raw && line.includes(`</${raw}>`)) raw = null;
      html = !raw && /^ {0,3}<[A-Za-z]/.test(line);
    } else if (html && (lastLineEndsInText || !isTag)) {
      out[out.length - 1] += (lastLineEndsInText && !isTag ? " " : "") + line.trim();
      lastLineEndsInText = !isTag;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

type Container = { kind: "code-group" | "details" | "callout"; colons: string } | Tabs;

interface Tabs {
  kind: "tabs";
  colons: string;
  first: boolean;
  marker: string;
}

function convert(
  source: string,
  from: string,
  isPage: boolean,
): { frontmatter: Record<string, string>; title: string | undefined; body: string } {
  const { yaml, body: written } = splitFrontmatter(source);
  const body = joinHtmlText(written);
  const frontmatter: Record<string, string> = {};
  for (const line of yaml.split("\n")) {
    const match = /^(title|description|layout):\s*(.*)$/.exec(line);
    if (match) frontmatter[match[1]!] = match[2]!.replace(/^(['"])(.*)\1$/, "$2");
  }
  let title: string | undefined;
  const stack: Container[] = [];
  let script: { lines: string[]; pending?: string[] | null } | null = null;
  const lines = body.split("\n");
  const out = mapLines(body, (line, fence, i, match) => {
    if (fence === "open") {
      const group = stack.findLast((item) => item.kind === "code-group");
      return `${match![1]}${match![2]}${fenceInfo(match![3]!, group ? "" : undefined)}`;
    }
    if (fence) return line;
    if (script) {
      if (line.startsWith("</script>")) {
        const kept = script.lines.filter((item) => item.trim());
        script = null;
        return kept.length ? ["<script setup>", ...kept, "</script>"] : [];
      }
      let statement = line;
      if (/^import \{\s*$/.test(statement)) {
        script.pending = [statement];
        return [];
      }
      if (script.pending) {
        script.pending.push(statement);
        if (!/\} from /.test(statement)) return [];
        statement = script.pending.join("\n");
        script.pending = null;
      }
      if (/from ['"][./]*\.vitepress\/(components|theme)\/[\w-]+\.vue['"]/.test(statement)) {
        return [];
      }
      if (/from ['"]@voidzero-dev\/vitepress-theme['"]/.test(statement)) return [];
      statement = statement
        .replace(
          /import \{ useData \} from ['"]vitepress['"]/,
          "import { useColorMode } from 'vuesho/client'",
        )
        .replace(/useData\(\)/, "useColorMode()")
        .replace(
          /from ['"](\.\/)?(\.\.\/)*\.vitepress\/contributors['"]/,
          `from '${path.posix.relative(path.posix.dirname(`content/${from}`), "src/vitest/contributors")}'`,
        );
      script.lines.push(statement);
      return [];
    }
    if (/^<script setup>\s*$/.test(line)) {
      script = { lines: [] };
      return [];
    }
    const open = /^(\s*)(:{3,})\s*([\w-]+)(?:\s+(.*))?$/.exec(line);
    if (open) {
      const [, indent, colons = "", kind = "", rest = ""] = open;
      if (kind === "code-group") {
        stack.push({ kind, colons });
        return [];
      }
      if (kind === "tabs") {
        const labels: string[] = [];
        const marker = `${"=".repeat(colons.length - 1)} `;
        let inFence = false;
        for (let j = i + 1; j < lines.length; j++) {
          const next = lines[j]!;
          if (FENCE.test(next)) inFence = !inFence;
          if (inFence) continue;
          const close = /^\s*(:{3,})\s*$/.exec(next);
          if (close && close[1]!.length >= colons.length) break;
          if (next.startsWith(marker)) labels.push(next.slice(marker.length).trim());
        }
        stack.push({ kind, colons, first: true, marker });
        return [
          `${indent}<Tabs :items=${attribute(JSON.stringify(labels).replace(/"/g, "'"))}>`,
          "",
        ];
      }
      if (kind === "details") {
        stack.push({ kind, colons });
        return [
          `${indent}<Accordions>`,
          `${indent}<Accordion title=${attribute(rest || "Details")}>`,
          "",
        ];
      }
      if (kind in CALLOUTS) {
        stack.push({ kind: "callout", colons });
        const titled = rest ? ` title=${attribute(rest.replace(/`/g, ""))}` : "";
        return [`${indent}<Callout type="${CALLOUTS[kind]}"${titled}>`, ""];
      }
      report.notes.push(`${from}: the container \`${kind}\` has no form`);
    }
    const close = /^\s*(:{3,})\s*$/.exec(line);
    if (close && stack.length && close[1]!.length >= stack.at(-1)!.colons.length) {
      const { kind } = stack.pop()!;
      const indent = /^\s*/.exec(line)![0];
      if (kind === "code-group") return [];
      if (kind === "tabs") return ["", `${indent}</Tab>`, `${indent}</Tabs>`];
      if (kind === "details") return ["", `${indent}</Accordion>`, `${indent}</Accordions>`];
      return ["", `${indent}</Callout>`];
    }
    const tabs = stack.findLast((item): item is Tabs => item.kind === "tabs");
    if (tabs && line.startsWith(tabs.marker)) {
      const opening = `<Tab value=${attribute(line.slice(tabs.marker.length).trim())}>`;
      if (tabs.first) {
        tabs.first = false;
        return [opening, ""];
      }
      return ["", "</Tab>", opening, ""];
    }
    if (isPage && title === undefined && line.startsWith("# ")) {
      title = line
        .slice(2)
        .replace(/\{#[\w-]+\}/, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return [];
    }
    const include = /^\s*<!--\s*@include:\s*([^\s]+?)\s*-->\s*$/.exec(line);
    if (include) return includeOf(include[1]!, from, "markdown");
    const snippet = /^\s*<<<\s+(\S+?)(?:\{(\w+)\})?(?:\s+\[([^\]]*)\])?\s*$/.exec(line);
    if (snippet) return includeOf(snippet[1]!, from, "code", snippet[3], snippet[2]);
    const heading = line.replace(/^(#{1,6} .*?)\s*\{#([\w.-]+)\}\s*$/, "$1 [#$2]");
    return outsideCode(heading, (segment) => text(segment, from));
  });
  // A container without its closing line ends with the file, as markdown-it-container ends it.
  let closing = "";
  if (stack.length) {
    report.notes.push(`${from}: ${stack.length} container(s) closed at the end of the file`);
  }
  while (stack.length) {
    const { kind } = stack.pop()!;
    if (kind === "tabs") closing += "\n\n</Tab>\n</Tabs>";
    else if (kind === "details") closing += "\n\n</Accordion>\n</Accordions>";
    else if (kind === "callout") closing += "\n\n</Callout>";
  }
  return { frontmatter, title, body: `${out.replace(/\n*$/, "")}${closing}\n` };
}

function includeOf(
  specifier: string,
  from: string,
  kind: "markdown" | "code",
  title?: string,
  lang?: string,
): string[] {
  report.includes++;
  const file = specifier.startsWith("@/")
    ? specifier.slice(2)
    : path.posix.join(path.posix.dirname(from), specifier);
  const target = kind === "markdown" ? outPath(file) : file;
  const relative = path.posix.relative(path.posix.dirname(outPath(from)), target);
  const attributes = `${lang ? ` lang="${lang}"` : ""}${title ? ` meta=${attribute(`title="${title}"`)}` : ""}`;
  return [
    "",
    `<include${attributes}>${relative.startsWith(".") ? relative : `./${relative}`}</include>`,
    "",
  ];
}

const site = path.join(SITES, "vitest-vuesho");
rmSync(site, { recursive: true, force: true });
const content = path.join(site, "content");
const skip = (name: string) => name === "node_modules" || name === "public" || name.startsWith(".");
for (const file of filesOf(DOCS, skip)) {
  if (!file.endsWith(".md") || file === "AGENTS.md") continue;
  const excluded = EXCLUDED.some((pattern) => pattern.test(file));
  const { frontmatter, title, body } = convert(
    readFileSync(path.join(DOCS, file), "utf8"),
    file,
    !excluded,
  );
  const destination = path.join(content, outPath(file));
  if (excluded) {
    write(destination, body);
    continue;
  }
  report.pages++;
  const head = [`title: ${yamlString(title ?? frontmatter.title ?? path.basename(file, ".md"))}`];
  if (frontmatter.description) head.push(`description: ${yamlString(frontmatter.description)}`);
  if (frontmatter.layout === "home" || frontmatter.layout === "page") head.push("layout: home");
  write(destination, `---\n${head.join("\n")}\n---\n\n${body.replace(/^\n+/, "")}`);
}
cpSync(path.join(DOCS, "public"), path.join(site, "public"), { recursive: true });
for (const file of filesOf(DOCS, skip)) {
  const isProjectFile = !file.includes("/");
  if (!file.endsWith(".md") && !isProjectFile) {
    copy(path.join(DOCS, file), path.join(content, file));
  }
}

function literal(source: string, key: string): string | undefined {
  const api = new API();
  try {
    const { sourceFile: file } = api.createSourceFile("config.ts", source);
    const visit = (node: Node): string | undefined => {
      if (
        isPropertyAssignment(node) &&
        node.name.getText(file) === key &&
        (isObjectLiteralExpression(node.initializer) || isArrayLiteralExpression(node.initializer))
      ) {
        return node.initializer.getText(file);
      }

      return node.forEachChild(visit);
    };

    return visit(file);
  } finally {
    api.close();
  }
}
const configSource = readFileSync(path.join(DOCS, ".vitepress/config.ts"), "utf8");
interface SidebarItem {
  text: string;
  link?: string;
  items?: SidebarItem[];
}
const sidebar = new Function(`return ${literal(configSource, "sidebar")}`)() as Record<
  string,
  SidebarItem[]
>;
const roots: Record<string, string> = { "/guide": "Guide", "/api": "API", "/config": "Config" };
for (const [key, items] of Object.entries(sidebar)) {
  const dir = key.slice(1);
  const pages: string[] = [];
  const walk = (list: SidebarItem[]) => {
    for (const item of list) {
      if (item.link) {
        const url = item.link.replace(/#.*$/, "");
        if (/^https?:/.test(url) || (!url.startsWith(`/${dir}/`) && url !== `/${dir}`)) {
          pages.push(`[${item.text}](${item.link})`);
        } else {
          let name = url.slice(dir.length + 2).replace(/\/$/, "/index") || "index";
          const file = path.join(content, dir, name);
          if (!existsSync(`${file}.md`) && existsSync(file)) name += "/index";
          pages.push(name);
        }
      }
      if (item.items) {
        pages.push(`---${item.text}---`);
        walk(item.items);
      }
    }
  };
  walk(items);
  write(
    path.join(content, dir, "meta.json"),
    JSON.stringify({ title: roots[key], root: true, pages }, null, 2),
  );
}
write(
  path.join(content, "meta.json"),
  JSON.stringify({ pages: ["guide", "api", "config", "..."] }, null, 2),
);
vitestComponents(DOCS, path.join(site, "src/components/content"), "vuesho");
copy(path.join(DOCS, ".vitepress/contributors.ts"), path.join(site, "src/vitest/contributors.ts"));
write(
  path.join(site, "src/slug.ts"),
  `// The ids of headings as VitePress gives them (\`slugify()\` of \`@mdit-vue/shared\`), which the links of the pages name.
const control = /[\\u0000-\\u001f]/g;
const special = /[\\s~\`!@#$%^&*()\\-_+=[\\]{}|\\\\;:"'“”‘’<>,.?/]+/g;
const combining = /[\\u0300-\\u036F]/g;

export default (text: string) =>
  text
    .normalize("NFKD")
    .replace(combining, "")
    .replace(control, "")
    .replace(special, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\\d)/, "_$1")
    .toLowerCase();
`,
);
writeVueshoSite(site, {
  name: "Vitest",
  description: "Next generation testing framework powered by Vite",
  slug: "src/slug.ts",
  deadLinks: [
    "The pages have dead links that VitePress doesn't check, like the anchors of the headings in a closed tab, so",
    "the check lists them and the build goes on.",
  ],
  modules: Object.fromEntries(
    ["@iconify/vue", "@vueuse/core"].map((name) => [name, path.join(MODULES, name)]),
  ),
});
write(
  path.join(site, "vite.config.ts"),
  `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  // One Vue: the components of the Vitest theme import it from the install of the Vitest docs.
  resolve: { dedupe: ["vue"] },
  define: { __VITEST_VERSION__: JSON.stringify(${JSON.stringify(VERSION)}) },
  plugins: [vuesho()],
  // A static output, as VitePress builds.
  nitro: { preset: "static" },
});
`,
);

const vitepress = path.join(SITES, "vitest-vitepress");
rmSync(vitepress, { recursive: true, force: true });
const NOT_PAGES = new Set([
  ".vitepress",
  "node_modules",
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
  "pwa-assets.config.ts",
  "wrangler.jsonc",
]);
for (const name of readdirSync(DOCS)) {
  if (!NOT_PAGES.has(name)) copy(path.join(DOCS, name), path.join(vitepress, "docs", name));
}
const config = path.join(vitepress, "docs/.vitepress");
const vitepressNames = vitestComponents(DOCS, path.join(config, "components"), "vitepress");
const IMPORTED_FROM_THEME = ["Home", "SupportedVersions"];
for (const name of IMPORTED_FROM_THEME) {
  copy(path.join(config, "components", `${name}.vue`), path.join(config, "theme", `${name}.vue`));
}
copy(path.join(DOCS, ".vitepress/contributors.ts"), path.join(config, "contributors.ts"));
write(
  path.join(config, "team-stub.ts"),
  `${["VPTeamPage", "VPTeamPageTitle", "VPTeamPageSection", "VPTeamMembers"].map((name) => `export { default as ${name} } from "./components/${name}.vue";`).join("\n")}\n`,
);
const nav = [
  { text: "Guides", link: "/guide/", activeMatch: "^/guide/" },
  { text: "API", link: "/api/test", activeMatch: "^/api/" },
  { text: "Config", link: "/config/", activeMatch: "^/config/" },
  { text: "Blog", link: "/blog" },
];
write(
  path.join(config, "config.mts"),
  `import { fileURLToPath } from "node:url";
import { defineConfig } from "vitepress";
import { tabsMarkdownPlugin } from "vitepress-plugin-tabs";

export default defineConfig({
  lang: "en-US",
  title: "Vitest",
  description: "Next generation testing framework powered by Vite",
  cleanUrls: true,
  srcExclude: ["**/guide/examples/*", "**/guide/cli-generated.md", "AGENTS.md"],
  vite: {
    plugins: [
      {
        // The team page imports the components of the theme of Vite+, which are stubs here.
        name: "team-stub",
        enforce: "pre",
        resolveId(id) {
          if (id === "@voidzero-dev/vitepress-theme") {
            return fileURLToPath(new URL("./team-stub.ts", import.meta.url));
          }
        },
      },
    ],
    define: { __VITEST_VERSION__: JSON.stringify(${JSON.stringify(VERSION)}) },
  },
  markdown: {
    config(md) {
      md.use(tabsMarkdownPlugin);
    },
    languages: ["js", "jsx", "ts", "tsx"],
  },
  themeConfig: {
    logo: "/logo.svg",
    search: { provider: "local" },
    nav: ${JSON.stringify(nav)},
    sidebar: ${JSON.stringify(sidebar)},
  },
});
`,
);
writeVitepressSite(vitepress, {
  components: vitepressNames,
  modules: MODULES,
  imports: ['import { enhanceAppWithTabs } from "vitepress-plugin-tabs/client";'],
  enhance: ["enhanceAppWithTabs(app);"],
});

console.log(JSON.stringify({ ...report, notes: report.notes }));
