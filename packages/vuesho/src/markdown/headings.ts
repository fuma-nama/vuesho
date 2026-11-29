import type { MarkdownIt, Token } from "markdown-it";
import type { TOCEntry, TOCTitleNode } from "../site/types";
import { BUILT_IN, isComponent, isDynamic } from "../vue-template";
import { computeHeadingIds, type HeadingEntry, type Slug } from "./heading-ids";
import { buildTree, type Node } from "./token-tree";
import { readIncludeSite, readTagAttributes, readTag } from "./vue-elements";

export type Part = string | { expression: string };

type TitlePart =
  | Part
  | { type: "code" | "em" | "strong" | "del"; children: TitlePart[] }
  | { type: "component"; name: string; props: Record<string, string>; children: TitlePart[] };

export interface Heading {
  written: { custom: string } | { parts: Part[] };
  id: string;
  toc: boolean | "only";
  title: TitlePart[];
  depth: number;
  numbers: Record<string, string>;
}

type HeadingMeta = Partial<Heading>;

const CUSTOM_ID = /\s*\[#([^]+?)]\s*$/;
const ensureMeta = (open: Token) => {
  open.meta ??= {};
  return open.meta as HeadingMeta;
};

export function readHeading(open: Token): Heading | undefined {
  const meta = open.meta as HeadingMeta | null;
  if (meta?.title) return { numbers: {}, ...meta } as Heading;
}

/**
 * Numbers the entry of a heading in the table of contents: it gets `field`, the position of the heading among the
 * headings of `list` that the page renders. A heading left out of the table of contents still counts.
 */
export function numberInToc(open: Token, field: string, list: string | number): void {
  const meta = ensureMeta(open);
  meta.numbers ??= {};
  meta.numbers[field] = String(list);
}

/**
 * The text of an inline token: text, code, a `{{ }}`, and the `content` of a token of a plugin without children, like
 * inline math, as `flattenNode` of Fumadocs reads the `value` of a node without children, so a page moved from Fumadocs
 * keeps its anchors.
 */
function toPart(child: Token): Part | undefined {
  if (child.type === "vue_interpolation") return { expression: child.content };
  if (/^(text|text_special|code_inline)$/.test(child.type)) return child.content || undefined;
  if (
    child.nesting !== 0 ||
    child.children?.length ||
    child.type.startsWith("html_") ||
    readTag(child)
  )
    return;

  return child.content || undefined;
}

/**
 * The text of tokens as `flattenNode` of Fumadocs reads it from the mdast of the same Markdown: remark keeps a soft
 * line break and the code of a code block, and has no text for a hard break or the alt of an image.
 */
export function toTextParts(tokens: readonly Token[], out: Part[] = []): Part[] {
  for (const token of tokens) {
    if (token.type === "inline") {
      toTextParts(token.children ?? [], out);
    } else if (token.type === "softbreak") {
      out.push("\n");
    } else if (token.type === "fence" || token.type === "code_block") {
      out.push(token.content.replace(/\n$/, ""));
    } else {
      const part = toPart(token);
      if (part !== undefined) out.push(part);
    }
  }

  return out;
}

const FORMATTING: Record<string, "em" | "strong" | "del"> = {
  em: "em",
  strong: "strong",
  s: "del",
};

export function collectTitleComponents(
  parts: readonly TitlePart[],
  out = new Set<string>(),
): Set<string> {
  for (const part of parts) {
    if (typeof part !== "object" || !("type" in part)) continue;
    if (part.type === "component") out.add(part.name);
    collectTitleComponents(part.children, out);
  }
  return out;
}

export const toText = (parts: readonly Part[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.expression)).join("");

export function getDepth(open: Token): number {
  if (open.markup.startsWith("#")) return open.markup.length;
  return open.markup.startsWith("=") ? 1 : 2;
}

/**
 * An include finds a section of a file by the ids of the file's headings, as `remark-include` of Fumadocs slugs them.
 */
export function collectHeadingIds(tokens: Token[], slug: Slug | undefined) {
  const headings: { index: number; written: Heading["written"]; id: string }[] = [];
  const entries: HeadingEntry[] = [];

  for (const [index, token] of tokens.entries()) {
    if (token.type !== "heading_open") continue;
    // A heading of an earlier parse, like that of a note an embed puts in the page, keeps what that parse read.
    let written = (token.meta as HeadingMeta | null)?.written;
    if (!written) {
      const children = tokens[index + 1]!.children ?? [];
      const last = children.at(-1);
      const custom = last?.type === "text" ? CUSTOM_ID.exec(last.content)?.[1] : undefined;
      written = custom ? { custom } : { parts: toTextParts(children) };
    }

    headings.push({ index, written, id: "" });

    if ("custom" in written) {
      entries.push({ id: written.custom });
    } else {
      // The text of a heading with values is trimmed (a list), as `createHeadingIds()` of Fumadocs trims it.
      const text = toText(written.parts);
      entries.push(written.parts.some((part) => typeof part !== "string") ? [text] : text);
    }
  }

  const ids = computeHeadingIds(entries, slug);
  for (const [i, heading] of headings.entries()) heading.id = ids[i]!;

  return headings;
}

function strip(children: Token[], pattern: RegExp): boolean {
  const last = children.at(-1);
  const match = last?.type === "text" ? pattern.exec(last.content) : null;
  if (match) last!.content = last!.content.slice(0, match.index);
  return !!match;
}

/**
 * Ids and `[#id]` right after `inline`, before the rules of plugins after them, as `remarkHeading` of Fumadocs runs
 * before the plugins after it, so a tag that such a rule removes stays in the id. A compile that adds the include after
 * this plugin computes the ids over the page with its included files. Then, in a later rule, `[!toc]` and `[toc]`,
 * which Fumadocs reads after it slugs the id, so their text is in it, and the title, without what the rules between
 * removed.
 */
export function headings(md: MarkdownIt, slug?: Slug): void {
  md.core.ruler.after("inline", "vue_heading_ids", ({ tokens }) => {
    for (const { index, written, id } of collectHeadingIds(tokens, slug)) {
      const open = tokens[index]!;

      if ("custom" in written) strip(tokens[index + 1]!.children ?? [], CUSTOM_ID);
      open.attrSet("id", id);
      Object.assign(ensureMeta(open), { written, id });
    }
  });
  md.core.ruler.push("vue_headings", ({ tokens }) => {
    for (const [index, open] of tokens.entries()) {
      // A heading that a rule wrote after the ids has none, as after `remarkHeading` of Fumadocs, and one of an earlier
      // parse has its title.
      const meta = open.meta as HeadingMeta | null;
      if (open.type !== "heading_open" || !meta?.written || meta.title) continue;
      const inline = tokens[index + 1]!;
      const children = inline.children ?? [];
      let toc: Heading["toc"] = true;

      if (strip(children, /\s*\[!toc]\s*$/)) toc = false;
      else if (strip(children, /\s*\[toc]\s*$/)) toc = "only";

      // The title keeps code, emphasis, strikethrough and components, with their static props, as `rehype-toc` keeps
      // JSX. A link gives its text, since a link inside the link of an entry would be two links, and an image gives none.
      const title: TitlePart[] = [];
      const stack = [title];

      for (const child of children) {
        const tag = readTag(child);
        const type = FORMATTING[child.type.replace(/_(open|close)$/, "")];

        if (tag && tag.kind !== "comment" && isComponent(tag.name)) {
          if (tag.kind === "close") {
            if (stack.length > 1) stack.pop();
            continue;
          }

          const props: Record<string, string> = {};

          for (const { name, value } of readTagAttributes(child) ?? []) {
            if (!/^[:@#]|^v-/.test(name)) props[name] = value ?? "";
          }

          const node: TitlePart = { type: "component", name: tag.name, props, children: [] };

          stack.at(-1)!.push(node);
          if (tag.kind === "open") stack.push(node.children);
        } else if (type && child.nesting === 1) {
          const node: TitlePart = { type, children: [] };
          stack.at(-1)!.push(node);
          stack.push(node.children);
        } else if (type && child.nesting === -1) {
          if (stack.length > 1) stack.pop();
        } else if (child.type === "code_inline") {
          stack.at(-1)!.push({ type: "code", children: [child.content] });
        } else {
          const part = toPart(child);
          if (part !== undefined) stack.at(-1)!.push(part);
        }
      }

      Object.assign(ensureMeta(open), { toc, title, depth: getDepth(open) });
      if (toc !== "only") continue;
      // The page renders nothing of a heading only in the table of contents, whose outputs render its title.
      for (const token of tokens.slice(index, index + 3)) token.hidden = true;
      inline.meta = { ...inline.meta, title: children };
      inline.children = [];
    }
  });
}

/**
 * The table of contents of a page whose headings all have their ids from the compile, and of Markdown that a package
 * renders with its own markdown-it, from the headings that `pageMarkdownSyntax` gives ids, as `remark-heading` of
 * Fumadocs gives `file.data.toc`.
 */
export function buildToc(tokens: readonly Token[]): TOCEntry[] {
  const toTitleNode = (part: TitlePart): TOCTitleNode => {
    if (typeof part === "string") return part;
    if ("expression" in part) return part.expression;
    return { ...part, children: part.children.map(toTitleNode) };
  };

  const toc: TOCEntry[] = [];
  const counts = new Map<string, number>();

  for (const token of tokens) {
    const heading = token.type === "heading_open" ? readHeading(token) : undefined;
    if (!heading) continue;

    // A heading left out of the table of contents still counts for the numbers of plugins.
    const numbers: Record<string, number> = {};

    for (const [field, list] of Object.entries(heading.numbers)) {
      const at = JSON.stringify([field, list]);
      numbers[field] = (counts.get(at) ?? 0) + 1;
      counts.set(at, numbers[field]);
    }

    if (heading.toc === false) continue;

    // The texts beside each other are one, as the table of contents of a render has them.
    const title: TOCTitleNode[] = [];

    for (const each of heading.title) {
      const part = toTitleNode(each);
      if (typeof part === "string" && typeof title.at(-1) === "string") {
        title[title.length - 1] += part;
      } else {
        title.push(part);
      }
    }

    toc.push({
      title: title.every((part) => typeof part === "string") ? title.join("") : title,
      url: `#${heading.id}`,
      depth: heading.depth,
      ...numbers,
    });
  }

  return toc;
}

// The outputs of a page come from its render (`outputs-server.ts`), so the compile only tells where the render decides
// its headings. A heading inside `v-for` or a slot can render many times, one with a value renders its text, and one in
// a branch may not render, which the ids of the headings after it count, so the server gives the ids of such a page once
// it renders: each heading has a key, the same in the page and in its outputs, from its place, the keys of the loops
// around it and the slot calls around it (`computeHeadingKey()` of `app/outputs.ts`). A page whose headings all render once,
// with their text as written, has its ids and its table of contents from the compile.

export interface KeyPlace {
  site: number;
  loops: string[];
}

export interface HeadingKeys {
  keyed: Map<Token, KeyPlace>;
  loops: Map<Token, string>;
  components: Map<Token, boolean>;
  dynamic: boolean;
}

/**
 * The alias of the key of a `v-for` loop, and the loop that gives it: its second alias, or else one that the loop then
 * gives, named after `depth`, the number of loops around it, so that it shadows none of theirs.
 */
function readLoopKey(loop: string, depth: number): { alias: string; value: string } | undefined {
  const match = /^\s*([\s\S]*?)\s+(in|of)\s+(\S[\s\S]*)$/.exec(loop);
  if (!match) return;

  const [, written, keyword, list] = match as unknown as [string, string, string, string];
  let aliases = written.trim();
  if (aliases.startsWith("(") && aliases.endsWith(")")) aliases = aliases.slice(1, -1);

  // The aliases are split at their commas outside brackets, since the first one can destructure.
  const parts: string[] = [];
  let brackets = 0;
  let start = 0;

  for (let i = 0; i < aliases.length; i++) {
    const char = aliases[i]!;
    if ("([{".includes(char)) brackets++;
    else if (")]}".includes(char)) brackets--;
    else if (char === "," && brackets === 0) {
      parts.push(aliases.slice(start, i));
      start = i + 1;
    }
  }

  parts.push(aliases.slice(start));

  const second = parts[1]?.trim();
  if (second) return { alias: second, value: loop };

  const added = `_md_k${depth}`;
  const item = parts[0]?.trim() || "_md_item";
  return { alias: added, value: `(${item}, ${added}) ${keyword} ${list}` };
}

interface Context {
  loops: { token: Token; alias: string; value: string }[];
  slots: Node[];
  repeated: boolean;
  branch: boolean;
}

export function assignHeadingKeys(tokens: readonly Token[]): HeadingKeys {
  const layout: HeadingKeys = {
    keyed: new Map(),
    loops: new Map(),
    components: new Map(),
    dynamic: false,
  };

  let sites = 0;
  const giveKey = (token: Token, context: Context) => {
    layout.keyed.set(token, { site: sites++, loops: context.loops.map(({ alias }) => alias) });
    for (const loop of context.loops) layout.loops.set(loop.token, loop.value);

    for (const slot of context.slots) {
      layout.components.set(slot.token, true);
      if (slot.close) layout.components.set(slot.close, true);
    }
  };

  const visit = (nodes: readonly Node[], context: Context): boolean => {
    let keyed = false;

    for (const node of nodes) {
      const { token } = node;
      if (token.type === "heading_open") {
        const written = readHeading(token)?.written;
        const valued =
          written !== undefined &&
          "parts" in written &&
          written.parts.some((part) => typeof part !== "string");

        if (context.repeated || context.branch || valued) layout.dynamic = true;

        if (written && !("custom" in written) && (context.repeated || valued)) {
          giveKey(token, context);
          keyed = true;
        }

        // The title of a heading can have components, which the outputs record.
        visit(node.children, context);
        continue;
      }

      if (readIncludeSite(token) && token.type === "vue_open") {
        // An include renders as a component of its own, whose loops and slots start again.
        const inner: Context = { ...context, loops: [], slots: [] };
        if (visit(node.children, inner) && context.repeated) {
          giveKey(token, context);
          keyed = true;
        }

        continue;
      }

      const tag = readTag(token);
      let own = context;

      if (tag && (tag.kind === "open" || tag.kind === "self")) {
        const attributes = readTagAttributes(token) ?? [];
        const loop = attributes.find(({ name }) => name === "v-for")?.value;
        const key = loop ? readLoopKey(loop, context.loops.length) : undefined;

        if (key) own = { ...own, loops: [...own.loops, { token, ...key }], repeated: true };

        if (attributes.some(({ name }) => /^v-(?:if|else-if|else)$/.test(name)))
          own = { ...own, branch: true };

        if ((isComponent(tag.name) && !BUILT_IN.has(tag.name)) || isDynamic(tag.name)) {
          layout.components.set(token, false);
          if (node.close) layout.components.set(node.close, false);

          // An element a rule adds, like a step, renders its content once, as Markdown renders it.
          if (!(token.meta as { generated?: boolean } | null)?.generated)
            own = { ...own, slots: [...own.slots, node], repeated: true };
        }
      }

      if (visit(node.children, own)) keyed = true;
    }

    return keyed;
  };

  visit(buildTree(tokens), { loops: [], slots: [], repeated: false, branch: false });

  // Ids count among the headings that render, so on a page whose headings depend on the render, every heading takes
  // its id from the render, but one with an id of its own.
  if (layout.dynamic)
    for (const token of tokens) {
      const written = token.type === "heading_open" ? readHeading(token)?.written : undefined;
      if (written && !("custom" in written) && !layout.keyed.has(token))
        layout.keyed.set(token, { site: sites++, loops: [] });
    }

  return layout;
}
