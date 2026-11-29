import { escapeAttribute } from "entities/escape";
import { tableRowToStructuredData } from "fumadocs-core/search";
import { Comment, Fragment, Text, Teleport, type Component, type VNode } from "vue";
import { MdComponent, getRecord, type Recorded } from "../app/outputs";
import type { Context, Runtime } from "../site/context";
import { getErrorMessage, VueshoError } from "../site/error";
import type { Awaitable, RouteParams, StructuredData, TOCEntry, TOCTitleNode } from "../site/types";
import { camelize } from "../vue-template";
import { md, prefixLines } from "./md-tag";
import { computeHeadingIds, type Slug } from "./heading-ids";
import type { TokenRecord } from "./env";

// The outputs of a page from its render: the server renders the page's outputs component, whose recorders keep the
// vnodes it rendered (`app/outputs.ts`), and a walk of them gives the table of contents, the ids of the headings whose
// ids depend on the render, the search data and the Markdown, as `renderToMarkdown()` of Fumadocs walks the elements of a
// React tree (`packages/core/src/server.ts`). Every value is the one the page renders, since Vue evaluated it.

type MarkdownTarget = "markdown" | "search";

/** What the `markdown` option of a component receives. */
export interface MarkdownContext<Props = Record<string, unknown>> {
  /** The props of the component, as the page renders them. */
  props: Props;
  /**
   * The Markdown of each slot the tag fills. Without props, a slot gives what the component rendered in it, or its
   * content without props when the component didn't render it. With props, it gives its content for them.
   */
  slots: Record<string, ((props?: Record<string, unknown>) => Promise<string>) | undefined>;
  /** What the output is for: the page's Markdown, or a search record's text. */
  target: MarkdownTarget;
  /**
   * The page being written. `data` is a content page's file data, and `request` is the request of a custom page
   * rendered on request.
   */
  page: { url: string; params: RouteParams; data?: object; request?: Request };
  /** The running site's context. */
  context: Context;
  /** The value of the data route at `path`, as `useDataRoute()` reads it, or `undefined` when none answers. */
  dataRoute<T = unknown>(path: string): Promise<T | undefined>;
  /** Writes another component with props and slots, through its Markdown form or else as its tag. */
  component(
    type: Component,
    props?: Record<string, unknown>,
    slots?: Record<string, () => Awaitable<string>>,
  ): Promise<string>;
}

declare module "vue" {
  interface ComponentCustomOptions {
    /**
     * The Markdown form of the component, for the Markdown of a page and the text of search. In a `.vue` file, the
     * browser build leaves `defineOptions({ markdown })` out.
     */
    markdown?(context: MarkdownContext<any>): Awaitable<string>;
  }
}

type Form = (context: MarkdownContext) => Awaitable<string>;
type Slot = (props?: Record<string, unknown>) => Awaitable<string>;

export interface OutputScope {
  page?: MarkdownContext["page"];
  runtime: Pick<Runtime, "ctx" | "components">;
  readData(path: string): Promise<unknown>;
}

export interface PageModule {
  default: unknown;
  outputs?: Component;
  /** The table of contents, when the compile knows it: no heading of the page depends on the render. */
  toc?: TOCEntry[];
  slug?: Slug;
  tocComponents?: Readonly<Record<string, unknown>>;
  pageData?: Record<string, unknown>;
  links?: string[];
}

/** A component without a form, as its tag with its props, as Fumadocs writes it: a value too long or not data goes. */
function writeTag(name: string, props: [string, unknown][], inner?: string): string {
  let open = `<${name}`;

  for (const [key, item] of props) {
    // An attribute without a value, which Vue gives as an empty text, is written as it is.
    if (item === true || item === "") {
      open += ` ${key}`;
      continue;
    }

    if (typeof item === "string") {
      if (item.length <= 1024) open += ` ${key}="${escapeAttribute(item)}"`;
      continue;
    }

    if (typeof item === "number" || typeof item === "bigint") {
      open += ` :${key}="${item}"`;
      continue;
    }

    if (item === false || item == null || typeof item === "function" || typeof item === "symbol") {
      continue;
    }

    try {
      const json = JSON.stringify(item);
      if (json !== undefined && json.length <= 1024) {
        open += ` :${key}='${json.replaceAll("'", "&#39;")}'`;
      }
    } catch {
      // A value that can't be written is left out.
    }
  }

  return inner === undefined ? `${open} />` : `${open}>${inner}</${name}>`;
}

/** Presentational and runtime props are neither props of a form nor written, as Fumadocs leaves out `className`. */
const isPresentational = (name: string) => /^(?:class|style|key|ref|on[A-Z].*)$/.test(name);

/**
 * The props of a component as the page gives them, camel-cased, without the presentational ones and the wrapper's, each
 * with the value the component receives, like `true` for a bare attribute of a `Boolean` prop.
 */
function readComponentProps(vnode: VNode): Record<string, unknown> {
  const resolved = vnode.props?._r ? getRecord(vnode.props._r)?.props : undefined;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(vnode.props ?? {})) {
    if (key.startsWith("_") || isPresentational(key)) continue;
    const name = camelize(key);
    out[name] = resolved && name in resolved ? resolved[name] : value;
  }

  return out;
}

/** The name by which a module exports a value. */
function findExportName(module: Readonly<Record<string, unknown>>, value: unknown) {
  for (const [name, each] of Object.entries(module)) if (each === value) return name;
}

function createFormContext(
  scope: OutputScope,
  target: MarkdownTarget,
  props: Record<string, unknown>,
  slots: Record<string, Slot>,
): MarkdownContext {
  const trimmed: MarkdownContext["slots"] = {};
  for (const [name, slot] of Object.entries(slots)) {
    trimmed[name] = async (own) => String((await slot(own)) ?? "").trim();
  }

  return {
    props,
    slots: trimmed,
    target,
    page: scope.page ?? { url: "", params: {} },
    context: scope.runtime.ctx,
    dataRoute: async (path) => (await scope.readData(path)) as never,
    async component(type, own = {}, slots = {}) {
      const form = (type as { markdown?: Form }).markdown;
      if (typeof form === "function") {
        const written = await form(createFormContext(scope, target, own, slots));
        return String(written ?? "").trim();
      }

      // A component's name among the components of the pages comes first, since that is the name a page writes it by.
      const module = await scope.runtime.components();
      const name = findExportName(module, type) ?? (type as { name?: string }).name ?? "Component";

      const inner = (await slots.default?.())?.trim();
      return writeTag(name, Object.entries(own), inner ? `\n${inner}\n` : undefined);
    },
  };
}

export const renderPageForm = async (
  form: Form,
  props: Record<string, unknown>,
  scope: OutputScope,
) => String((await form(createFormContext(scope, "markdown", props, {}))) ?? "");

type Child = VNode | string | number | boolean | null | undefined;

// Only an object of children holds slots: the text of a text vnode would be read a character at a time.
const readSlots = (vnode: VNode) =>
  typeof vnode.children === "object" && vnode.children !== null && !Array.isArray(vnode.children)
    ? Object.entries(vnode.children as Record<string, unknown>).filter(
        (entry): entry is [string, (props?: unknown) => VNode[]] => typeof entry[1] === "function",
      )
    : [];

function listChildren(vnode: VNode): Child[] {
  const { children } = vnode;
  if (typeof children === "string") return [children];
  return Array.isArray(children) ? (children as Child[]) : [];
}

type ComponentVNode = VNode & { props: Record<string, any> };

const isComponent = (node: Child): node is ComponentVNode =>
  typeof node === "object" && node !== null && node.type === MdComponent;

interface Parts {
  record?: Recorded;
  unrendered: Map<string, VNode[]>;
}

// The vnodes of a slot a component didn't render, made once, so each walk of the render reads the same.
const unrenderedOf = new WeakMap<VNode, Map<string, VNode[]>>();

function getParts(vnode: ComponentVNode): Parts {
  const record = vnode.props._r ? getRecord(vnode.props._r) : undefined;
  let unrendered = unrenderedOf.get(vnode);
  if (!unrendered) {
    unrendered = new Map();

    for (const [name, slot] of readSlots(vnode)) {
      const rendered = record?.calls.some((call) => call.name === name);
      if (!rendered && !record?.content) unrendered.set(name, slot());
    }

    unrenderedOf.set(vnode, unrendered);
  }

  return { record, unrendered };
}

function collectInner({ record, unrendered }: Parts): Child[] {
  const out: Child[] = [...(record?.content ?? [])];

  for (const call of record?.calls ?? []) out.push(...call.vnodes);
  for (const vnodes of unrendered.values()) out.push(...vnodes);

  return out;
}

function collectSlotContent({ record, unrendered }: Parts, name: string): Child[] {
  const out: Child[] = [...(unrendered.get(name) ?? [])];
  for (const call of record?.calls ?? []) if (call.name === name) out.push(...call.vnodes);

  return out;
}

interface RenderedHeading {
  vnode: VNode;
  depth: number;
  id?: string;
  key?: string;
  toc: boolean | "only";
  numbers: Record<string, string>;
}

const HEADING = /^h([1-6])$/;

function collectHeadings(nodes: readonly Child[], out: RenderedHeading[] = []) {
  for (const node of nodes) {
    if (typeof node !== "object" || node === null) continue;

    if (isComponent(node)) {
      const { record } = getParts(node);
      if (record?.content) collectHeadings(record.content, out);
      for (const call of record?.calls ?? []) collectHeadings(call.vnodes, out);
      continue;
    }

    const depth = typeof node.type === "string" ? HEADING.exec(node.type)?.[1] : undefined;
    const props = (node.props ?? {}) as Record<string, any>;

    if (depth && ("data-id" in props || "data-key" in props)) {
      let toc: RenderedHeading["toc"] = true;
      if (props["data-toc"] === "false") toc = false;
      else if (props["data-toc"] === "only") toc = "only";

      out.push({
        vnode: node,
        depth: Number(depth),
        id: props["data-id"],
        key: props["data-key"],
        toc,
        numbers: props["data-numbers"] ?? {},
      });
      continue;
    }

    collectHeadings(listChildren(node), out);
  }
  return out;
}

const FORMATTING: Record<string, "em" | "strong" | "del" | "code"> = {
  em: "em",
  i: "em",
  strong: "strong",
  b: "strong",
  del: "del",
  s: "del",
  code: "code",
};

/** The title of a heading in the table of contents, with its formatting and components, as `rehype-toc` keeps JSX. */
function toTitleNodes(nodes: readonly Child[]): TOCTitleNode[] {
  const out: TOCTitleNode[] = [];
  const push = (node: TOCTitleNode) => {
    if (typeof node === "string" && typeof out.at(-1) === "string") out[out.length - 1] += node;
    else if (node !== "") out.push(node);
  };

  for (const node of nodes) {
    if (typeof node !== "object" || node === null) {
      if (node != null && typeof node !== "boolean") push(String(node));
    } else if (isComponent(node)) {
      const props: Record<string, string> = {};

      for (const [key, value] of Object.entries(readComponentProps(node)))
        if (typeof value === "string") props[key] = value;

      const name = node.props._name ?? "Component";
      push({
        type: "component",
        name,
        props,
        children: toTitleNodes(collectInner(getParts(node))),
      });
    } else if (node.type !== Comment && node.type !== "vuesho-slug") {
      const type = typeof node.type === "string" ? FORMATTING[node.type] : undefined;
      if (type) push({ type, children: toTitleNodes(listChildren(node)) });
      // A link gives its text, since a link inside the link of an entry would be two links, and an image gives none.
      else if (node.type !== "img")
        for (const child of toTitleNodes(listChildren(node))) push(child);
    }
  }

  return out;
}

export interface Rendered {
  content: VNode[];
  toc: TOCEntry[];
  headingIds: Record<string, string[]>;
  ids: Map<VNode, string>;
}

export function readRender(content: VNode[], slug?: Slug): Rendered {
  const headings = collectHeadings(content);
  // As `createHeadingIds()` of Fumadocs: one slugger over the headings that render, in document order, a heading with
  // an id of its own counted too.
  const texts = headings.map(({ id, vnode }) => {
    if (id !== undefined) return { id };

    // The text a heading with a key is slugged from, which the compile writes in it, with the values Vue rendered: a
    // list when the text has values, which the slugger trims.
    const own = listChildren(vnode).find(
      (child) => typeof child === "object" && child !== null && child.type === "vuesho-slug",
    ) as VNode | undefined;

    let out = "";

    for (const child of own ? listChildren(own) : [])
      out +=
        typeof child === "object" && child !== null
          ? String(child.children ?? "")
          : String(child ?? "");

    return own?.props && "data-trim" in own.props ? [out] : out;
  });

  const slugged = computeHeadingIds(texts, slug);

  const ids = new Map<VNode, string>();
  const byKey: Record<string, string[]> = {};
  const toc: TOCEntry[] = [];
  const counts = new Map<string, number>();

  for (const [i, heading] of headings.entries()) {
    const id = slugged[i]!;
    ids.set(heading.vnode, id);

    if (heading.key !== undefined) {
      byKey[heading.key] ??= [];
      byKey[heading.key]!.push(id);
    }

    const numbers: Record<string, number> = {};
    for (const [field, list] of Object.entries(heading.numbers)) {
      const at = JSON.stringify([field, list]);
      numbers[field] = (counts.get(at) ?? 0) + 1;
      counts.set(at, numbers[field]);
    }
    if (heading.toc === false) continue;
    const title = toTitleNodes(listChildren(heading.vnode));
    // The spaces at the ends of a title are the template's, like before a value that renders nothing.
    if (typeof title[0] === "string") title[0] = title[0].trimStart();

    if (typeof title.at(-1) === "string")
      title[title.length - 1] = (title.at(-1) as string).trimEnd();

    toc.push({
      title: title.every((part) => typeof part === "string") ? title.join("") : title,
      url: `#${id}`,
      depth: heading.depth,
      ...numbers,
    });
  }

  return { content, toc, headingIds: byKey, ids };
}

interface State {
  target: MarkdownTarget;
  pre: boolean;
  inline: boolean;
  heading: boolean;
  list?: { ordered: boolean; index: number };
}

const INLINE_TAGS = new Set(
  "a abbr b cite code del em i input kbd label mark q s small span strong sub sup time u".split(
    " ",
  ),
);

// With the text a heading's id is slugged from, which is no content.
const DROP_TAGS = new Set(
  "head link meta noscript script style svg template title vuesho-slug".split(" "),
);

/** The components that search keeps as HTML tags, the default `filterElement` of Fumadocs' `remark-structure`. */
const KEPT = /^(File|TypeTable|Callout|Card)$/;

const ROW = "\u001e";
const CELL = "\u001f";

/** Markdown with the spaces at the ends of its lines, which are the template's, gone, and one blank line at most. */
function collapse(text: string): string {
  let out = "";
  let blank = 0;

  for (const line of text.split("\n")) {
    const own = line.trimEnd();
    blank = own ? 0 : blank + 1;
    if (blank < 2) out += `${out ? "\n" : ""}${own}`;
  }

  return out;
}

function wrapInMarkers(text: string, marker: string): string {
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return core ? `${lead}${marker}${core}${marker}${trail}` : text;
}

function readBuiltInContent(vnode: VNode): Child[] {
  if (Array.isArray(vnode.children)) return listChildren(vnode);
  return readSlots(vnode).find(([name]) => name === "default")?.[1]() ?? [];
}

/**
 * The forms of the components of a render, which can wait, run first (`prepare()`), so the walk itself is synchronous.
 */
class Writer {
  private readonly forms = new Map<VNode, string>();
  private module: Readonly<Record<string, unknown>> = {};

  constructor(
    private readonly rendered: Rendered,
    private readonly scope: OutputScope,
    private readonly target: MarkdownTarget,
  ) {}

  async prepare(nodes: readonly Child[]): Promise<void> {
    const found: ComponentVNode[] = [];
    const visit = (each: readonly Child[]) => {
      for (const node of each) {
        if (typeof node !== "object" || node === null) continue;

        if (!isComponent(node)) {
          visit(typeof node.type === "string" ? listChildren(node) : readBuiltInContent(node));
          continue;
        }
        if (typeof node.props._markdown === "string") continue;

        if (typeof (node.props._md as { markdown?: Form }).markdown === "function")
          found.push(node);
        else visit(collectInner(getParts(node)));
      }
    };

    visit(nodes);

    if (found.some((node) => node.props._name === "component"))
      this.module = await this.scope.runtime.components();

    await Promise.all(
      found.map(async (vnode) => {
        const { _md: type, _name: name = "Component" } = vnode.props;
        const parts = getParts(vnode);
        const block: State = { target: this.target, pre: false, inline: false, heading: false };
        const own: Record<string, Slot> = {};

        for (const [slotName, slot] of readSlots(vnode))
          own[slotName] = async (props) => {
            const vnodes = props === undefined ? collectSlotContent(parts, slotName) : slot(props);
            await this.prepare(vnodes);

            return this.writeNodes(vnodes, block);
          };

        try {
          const context = createFormContext(
            this.scope,
            this.target,
            readComponentProps(vnode),
            own,
          );
          const form = (type as { markdown: Form }).markdown;
          this.forms.set(vnode, String((await form(context)) ?? "").trim());
        } catch (error) {
          throw new VueshoError(
            `The Markdown form of <${name}> fails for "${this.scope.page?.url ?? ""}": ${getErrorMessage(error)}`,
            { cause: error },
          );
        }
      }),
    );
  }

  writeNodes(nodes: readonly Child[], state: State): string {
    let out = "";
    for (const node of nodes) out += this.writeNode(node, state);

    return out;
  }

  private writeNode(node: Child, state: State): string {
    if (typeof node !== "object" || node === null)
      return node == null || typeof node === "boolean" ? "" : this.writeText(String(node), state);
    if (node.type === Comment) return "";

    if (node.type === Text) {
      const text = String(node.children ?? "");
      if (state.inline || state.pre) return this.writeText(text, state);
      // Between blocks, whitespace, which Vue condenses to a space, ends a line, and the indent of a line is the
      // template's.
      return /^\s*$/.test(text) ? "\n" : this.writeText(text.replace(/\n[ \t]+/g, "\n"), state);
    }
    if (node.type === Fragment || node.type === Teleport)
      return this.writeNodes(listChildren(node), state);
    if (isComponent(node)) return this.writeComponent(node, state);
    if (typeof node.type === "string") return this.writeElement(node, state);
    return this.writeNodes(readBuiltInContent(node), state);
  }

  private writeText(text: string, state: State): string {
    if (state.pre || !/[\\`*_[<#>+\-\d]/.test(text)) return text;
    // Brackets are escaped where they would make a link.
    const link = /\[[^\]]*\][([:]/.test(text);

    return text
      .replace(link ? /[\\`*[\]]/g : /[\\`*]/g, "\\$&")
      .replace(/<(?=[A-Za-z/!?])/g, "\\<")
      .replace(/(?<!\w)_|_(?!\w)/g, "\\_")
      .replace(/(^|\n)([ \t]*)(#{1,6}|[>+-])(?= )/g, "$1$2\\$3")
      .replace(/(^|\n)([ \t]*)(\d+)([.)])(?= )/g, "$1$2$3\\$4");
  }

  writeComponent(vnode: ComponentVNode, state: State): string {
    const { _md: type, _name: name = "Component", _markdown, _rule } = vnode.props;
    if (typeof _markdown === "string")
      return state.inline ? _markdown : `\n${_markdown.trim()}\n\n`;

    const parts = getParts(vnode);
    // An include is its content.
    if (parts.record?.content) return this.writeNodes(parts.record.content, state);
    const written = this.forms.get(vnode);
    if (written !== undefined)
      return state.inline || state.target === "search" ? written : `\n${written}\n\n`;

    let inner = "";

    for (const [slotName] of readSlots(vnode)) {
      const content = this.writeNodes(collectSlotContent(parts, slotName), state);
      inner +=
        slotName === "default" || _rule
          ? content
          : `\n<template #${slotName}>\n${content.trim()}\n</template>\n`;
    }
    if (_rule || (state.target === "search" && !KEPT.test(name))) return inner;
    const props = Object.entries(readComponentProps(vnode));

    if (name === "component") {
      const own = typeof type === "string" ? type : findExportName(this.module, type);
      if (own) props.unshift(["is", own]);
    }

    return this.wrapInTag(name, props, inner, state);
  }

  private wrapInTag(name: string, props: [string, unknown][], inner: string, state: State) {
    const body = collapse(inner).trim();

    // In search, an HTML tag, like `toHtmlTag()` of Fumadocs. An attribute without a value, which Vue gives as an empty
    // text, is written as it is, as in the Markdown.
    if (state.target === "search") {
      let open = `<${name}`;

      for (const [key, value] of props) {
        if (value === true || value === "") {
          open += ` ${key}`;
          continue;
        }
        if (typeof value !== "string" && typeof value !== "number") continue;
        let text = String(value).replace(/\s+/g, " ");
        if (text.length > 100) text = `${text.slice(0, 100)}…`;
        open += ` ${key}="${escapeAttribute(text)}"`;
      }

      const children = body.replace(/\s+/g, " ");
      return children ? `${open}>${children}</${name}>` : `${open} />`;
    }

    if (state.inline) return writeTag(name, props, body ? inner : undefined);
    // Inline content stays on the line of its tags, as the page writes it, and blocks go on lines of their own.
    if (!inner.includes("\n")) return `\n${writeTag(name, props, body || undefined)}\n\n`;
    return `\n${writeTag(name, props, `\n${body}\n`)}\n\n`;
  }

  writeElement(vnode: VNode, state: State): string {
    const tag = vnode.type as string;
    const props = (vnode.props ?? {}) as Record<string, any>;
    if (DROP_TAGS.has(tag)) return "";
    if (state.target === "search" && (tag === "img" || tag === "pre")) return "";
    const writeChildren = (override: Partial<State>) =>
      this.writeNodes(listChildren(vnode), { ...state, ...override });
    if (state.pre) return tag === "br" ? "\n" : writeChildren({});

    // An element the page writes as a tag stays one, as Fumadocs keeps the JSX of processed Markdown, and search has
    // its content.
    if ("data-md-tag" in props) {
      const inline = state.inline || INLINE_TAGS.has(tag);
      if (state.target === "search") return writeChildren({ inline });
      const own = Object.entries(props).filter(
        ([key]) => key !== "data-md-tag" && !isPresentational(key),
      );

      return this.wrapInTag(tag, own, writeChildren({ inline }), { ...state, inline });
    }
    if (tag === "vuesho-markdown") return String(props["data-markdown"] ?? "");

    if (tag === "vuesho-footnote") {
      const body = collapse(writeChildren({ inline: false })).trim();
      return `\n[^${props["data-label"]}]: ${prefixLines(body, "    ").trimStart()}\n\n`;
    }

    const heading = HEADING.exec(tag);
    if (heading) {
      const id = this.rendered.ids.get(vnode);
      const text = writeChildren({ inline: true, heading: true })
        .trim()
        .replace(/\s*\n\s*/g, " ");

      const own = id === undefined || state.target === "search" ? "" : ` [#${id}]`;
      return `\n${"#".repeat(Number(heading[1]))} ${text}${own}\n\n`;
    }

    switch (tag) {
      case "p": {
        const text = writeChildren({ inline: true }).trim();
        return state.inline ? `${text} ` : `\n${text}\n\n`;
      }
      case "a": {
        const href = typeof props.href === "string" ? props.href : undefined;
        const text = writeChildren({ inline: true });
        if (!href || state.target === "search" || (state.heading && href.startsWith("#")))
          return text;

        return text.trim() ? `[${text.trim()}](${href})` : `<${href}>`;
      }
      case "strong":
      case "b":
        return wrapInMarkers(writeChildren({ inline: true }), "**");
      case "em":
      case "i":
        return wrapInMarkers(writeChildren({ inline: true }), "*");
      case "del":
      case "s":
        return wrapInMarkers(writeChildren({ inline: true }), "~~");
      case "code":
      case "kbd":
        return md.code(writeChildren({ inline: true, pre: true }));
      case "pre": {
        const info = typeof props["data-info"] === "string" ? props["data-info"] : "";
        return md.fence(writeChildren({ pre: true }), info);
      }
      case "blockquote":
        return `\n${prefixLines(collapse(writeChildren({ inline: false })).trim(), "> ")}\n\n`;
      case "ul":
      case "ol": {
        const ordered = tag === "ol";
        let index = props.start === undefined ? 1 : Number(props.start);
        const items: string[] = [];
        let loose = false;

        for (const child of listChildren(vnode)) {
          // The whitespace of the template between the items isn't an item.
          if (typeof child !== "object" || child === null || child.type === Text) continue;
          loose ||= listChildren(child).some(
            (each) => typeof each === "object" && each?.type === "p",
          );

          const list = { ordered, index: index++ };
          items.push(this.writeNode(child, { ...state, inline: false, list }));
        }

        return `\n${items.join(loose ? "\n" : "")}\n`;
      }
      case "li": {
        const marker = state.list?.ordered ? `${state.list.index}. ` : "- ";
        // Nested lists stay tight.
        const body = writeChildren({ inline: false, list: undefined })
          .trim()
          .replace(/\n{2,}(?=(?:[-*+] |\d+\. ))/g, "\n");

        return `${marker}${prefixLines(body, " ".repeat(marker.length)).slice(marker.length)}\n`;
      }
      case "input":
        if (props.type !== "checkbox" || state.target === "search") return "";
        return "checked" in props && props.checked !== false ? "[x]" : "[ ]";
      case "img": {
        if (typeof props.src !== "string") return "";
        const alt = typeof props.alt === "string" ? props.alt : "";

        return state.inline ? `![${alt}](${props.src})` : `\n![${alt}](${props.src})\n\n`;
      }
      case "hr":
        return "\n---\n\n";
      case "br":
        return state.inline ? "\\\n" : "\n";
      case "table": {
        const rows: string[][] = [];

        for (const row of writeChildren({ inline: false }).split(ROW).slice(1))
          rows.push(row.split(CELL).slice(1));

        return rows.length === 0 ? "" : md.table(rows);
      }
      case "tr":
        return `${ROW}${writeChildren({ inline: false })}`;
      case "th":
      case "td":
        return `${CELL}${writeChildren({ inline: true })}`;
    }
    if (INLINE_TAGS.has(tag) || state.inline) return writeChildren({ inline: true });
    const text = writeChildren({ inline: false }).trim();

    return text ? `\n${text}\n\n` : "";
  }

  /**
   * The search data of vnodes, after `remark-structure` of Fumadocs: each heading, and under the heading before it, the
   * text of each paragraph, quote, row of a table and component with a form or kept as a tag, or the records a rule
   * gives an element.
   */
  collectRecords(
    nodes: readonly Child[],
    out: StructuredData,
    under: { heading?: string; tables: number },
  ) {
    const push = (content: string, table?: string) => {
      // The spaces of the template between inline nodes are one.
      const text = table
        ? content.trim()
        : content
            .replace(/[ \t]+/g, " ")
            .replace(/ ?\n ?/g, "\n")
            .trim();
      if (!text) return;

      out.contents.push({
        ...(under.heading !== undefined && { heading: under.heading }),
        content: text,
        ...(table && { table }),
      });
    };

    const state: State = { target: "search", pre: false, inline: true, heading: false };

    let loose = "";
    const flush = () => {
      push(loose);
      loose = "";
    };

    for (const node of nodes) {
      if (typeof node !== "object" || node === null || node.type === Text) {
        loose += this.writeNode(node, state);
        continue;
      }

      if (node.type === Comment) continue;

      if (node.type === Fragment || node.type === Teleport) {
        flush();
        this.collectRecords(listChildren(node), out, under);
        continue;
      }

      if (isComponent(node)) {
        flush();

        const { _md: type, _name: name = "", _markdown, _rule, _records } = node.props;
        if (Array.isArray(_records)) this.addGivenRecords(_records as TokenRecord[], out, under);
        // An element a rule writes as Markdown leaves its content out of search.
        else if (typeof _markdown !== "string") {
          const inner = collectInner(getParts(node));
          // As `remark-structure` reads a JSX element: a component with a form or without blocks inside is a record,
          // kept as a tag or as its text, and the blocks of another are their own records.
          if (typeof (type as { markdown?: Form }).markdown === "function")
            push(this.writeComponent(node, state));
          else if (
            inner.some(
              (each) =>
                typeof each === "object" &&
                each !== null &&
                (isComponent(each) ||
                  (typeof each.type === "string" &&
                    !INLINE_TAGS.has(each.type) &&
                    each.type !== "br")),
            )
          )
            this.collectRecords(inner, out, under);
          else if (KEPT.test(name) && !_rule) push(this.writeComponent(node, state));
          else push(this.writeNodes(inner, state));
        }

        continue;
      }

      if (typeof node.type !== "string") {
        flush();
        this.collectRecords(readBuiltInContent(node), out, under);
        continue;
      }

      const tag = node.type;
      if (INLINE_TAGS.has(tag)) {
        loose += this.writeElement(node, state);
        continue;
      }

      flush();

      // The records a rule gives a block replace those of the block.
      if (tag === "vuesho-records") {
        this.addGivenRecords(
          (node.props as Record<string, unknown>)["data-records"] as TokenRecord[],
          out,
          under,
        );
        continue;
      }

      const heading = HEADING.exec(tag);
      const id = heading ? this.rendered.ids.get(node) : undefined;
      const props = (node.props ?? {}) as Record<string, unknown>;
      // A heading only in the table of contents renders nothing, so search leaves it out.
      if (props["data-toc"] === "only") continue;

      if (heading && id !== undefined) {
        under.heading = id;
        const content = this.writeNodes(listChildren(node), state)
          .replace(/\s*\n\s*/g, " ")
          .trim();

        if (content) out.headings.push({ id, content });
      } else if (heading || tag === "p") push(this.writeNodes(listChildren(node), state));
      else if (tag === "blockquote") push(this.writeElement(node, { ...state, inline: false }));
      else if (tag === "table") {
        // Each row of the table, with its header, as Fumadocs writes it.
        const name = `table-${under.tables++}`;
        const rows: string[][] = [];
        const visit = (parent: VNode) => {
          for (const child of listChildren(parent)) {
            if (typeof child !== "object" || child === null) continue;
            if (child.type === "tr") rows.push([]);

            if (child.type === "td" || child.type === "th")
              rows.at(-1)?.push(this.writeNodes(listChildren(child), state).trim());
            else visit(child);
          }
        };

        visit(node);

        const [header, ...body] = rows;
        for (const row of body)
          push(tableRowToStructuredData({ table: "", row, header }).content, name);
      } else if (tag !== "pre" && !DROP_TAGS.has(tag))
        this.collectRecords(listChildren(node), out, under);
    }

    flush();
  }

  private addGivenRecords(
    records: readonly TokenRecord[],
    out: StructuredData,
    under: { heading?: string },
  ) {
    for (const { heading, content, table } of records) {
      const own = heading ?? under.heading;
      out.contents.push({
        ...(own !== undefined && { heading: own }),
        content,
        ...(table && { table }),
      });
    }
  }
}

export async function renderMarkdown(rendered: Rendered, scope: OutputScope): Promise<string> {
  const writer = new Writer(rendered, scope, "markdown");
  await writer.prepare(rendered.content);

  const state: State = { target: "markdown", pre: false, inline: false, heading: false };
  const out = collapse(writer.writeNodes(rendered.content, state)).trim();

  return out ? `${out}\n` : "";
}

export async function renderStructuredData(
  rendered: Rendered,
  scope: OutputScope,
): Promise<StructuredData> {
  const writer = new Writer(rendered, scope, "search");
  await writer.prepare(rendered.content);

  const out: StructuredData = { headings: [], contents: [] };
  writer.collectRecords(rendered.content, out, { tables: 0 });

  return out;
}
