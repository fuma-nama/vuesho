import { createRequire } from "node:module";
import path from "node:path";
import { decodeHTML } from "entities/decode";
import { escapeAttribute } from "entities/escape";
import type { Env, MarkdownIt, Token } from "markdown-it";
import type { CompilerError, CompilerOptions, SFCTemplateCompileOptions } from "vue/compiler-sfc";
import type * as app from "../app/internal";
import type { UiText } from "../i18n/locale";
import { classifyUrl } from "../routes/paths";
import { BUILT_IN, isComponent, isDynamic, isElement } from "../vue-template";
import {
  readContentLine,
  diagnoseAt,
  getLineStart,
  findOffset,
  findSources,
  type Source,
  type TokenRecord,
} from "./env";
import { readHeading, type HeadingKeys, type KeyPlace } from "./headings";
import { toImageImport } from "./images";
import type { RemoteImage } from "./remote-sizes";
import type { PageComponent, PageSfc } from "./sfc";
import {
  readIncludeSite,
  readTagAttributes,
  readTag,
  type Attribute,
  type ElementOutputs,
  type Tag,
} from "./vue-elements";
import { toPosixPath } from "../site/file-path";
import type { PageLink } from "../site/types";

export function generateAppImport(names: Partial<Record<keyof typeof app, string>>): string {
  const imported = Object.entries(names).map(([name, local]) => `${name} as ${local}`);
  return `import { ${imported.join(", ")} } from "vuesho/internal";`;
}

export interface RenderEnv extends Env {
  toTag: (name: string) => string;
  fail: (line: number, code: string, message: string) => void;
  hoist: (value: string) => string;
  toLiteral: (text: string) => string;
  outputs: boolean;
  layout: HeadingKeys;
  addRuntime: (name: OutputsRuntime) => void;
  fromComponent: (url: string) => string;
  resolveSrc: (url: string, file: boolean) => string | undefined;
  toUiText: (text: UiText, values?: Readonly<Record<string, string>>) => string;
  link: (href: string, base: boolean) => string | undefined;
  toRemoteImageAttributes: (image: RemoteImage) => string;
}

type OutputsRuntime = "MdRoot" | "MdComponent" | "MdHeading" | "computeHeadingKey";

const toKeyCode = ({ site, loops }: KeyPlace) => `_md_key(${site}, [${loops.join(", ")}])`;

function toTextCode(text: string | readonly (string | { expression: string })[]): string {
  if (typeof text === "string") return toStringCode(text);
  const parts = text.map((part) =>
    typeof part === "string" ? toStringCode(part) : `(${part.expression})`,
  );

  return `[${parts.join(", ")}].join("")`;
}

/** The attributes of an image that its rule writes itself. */
const IMAGE_ATTRIBUTES = new Set(["src", "alt", "title", "width", "height", "placeholder"]);

const IS_ATTRIBUTE = /^(?::|v-bind:)?is$/;

const writeOpenTag = (name: string, attrs: readonly [string, string][]) =>
  `<${name}${attrs.map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join("")}>`;

/**
 * Whether the template writes a component inside `MdComponent`: always in the outputs, which record it, and in the page
 * when its slots hold headings whose keys read its calls.
 */
function isWrapped(token: Token, env: RenderEnv): boolean {
  if (env.outputs) return env.layout.components.has(token);
  return env.layout.components.get(token) === true;
}

function writeOpeningTag(token: Token, tag: Tag, env: RenderEnv): string {
  let attributes = readTagAttributes(token)!;
  const loop = env.layout.loops.get(token);
  if (loop) {
    attributes = attributes.map((each) =>
      each.name === "v-for" ? { name: "v-for", value: loop } : each,
    );
  }

  const dynamic = isDynamic(tag.name);
  let component = tag.name;
  let rest = attributes;

  if (dynamic) {
    const is = attributes.find(({ name }) => IS_ATTRIBUTE.test(name));
    rest = attributes.filter((each) => each !== is);
    if (!is) component = "undefined";
    else component = is.name === "is" ? toStringCode(is.value ?? "") : (is.value ?? "is");
  }

  if (!isWrapped(token, env)) {
    // The outputs write an element the page writes as a tag, as an element of Markdown as its syntax.
    const written = env.outputs && !/^(template|slot)$/.test(tag.name);
    const own = written ? " data-md-tag" : "";
    if (!dynamic || tag.kind === "self") return rewriteTag(tag, attributes, env, own);

    // Vue's server render fails on a `<component>` with content whose `is` is no component, as `renderVNode` of
    // `@vue/server-renderer` writes its slots as a comment, and `MdComponent` without a component renders nothing.
    env.addRuntime("MdComponent");
    const is = ` :is="${escapeAttribute(`(${component}) || MdComponent`)}"`;
    return rewriteTag(tag, rest, env, own + is);
  }

  env.addRuntime("MdComponent");

  let own = ` :_md="${escapeAttribute(component)}" _name="${escapeAttribute(tag.name)}"`;

  if (env.layout.components.get(token)) own += ' :_path="true"';

  if (env.outputs) {
    own += ' :_r="{}"';

    const markdown = (token.meta as { outputs?: ElementOutputs } | null)?.outputs?.markdown;
    if (markdown !== undefined) own += ` :_markdown="${escapeAttribute(toTextCode(markdown))}"`;
    if ((token.meta as { generated?: boolean } | null)?.generated) own += ' :_rule="true"';

    const records = (token.meta as { structuredData?: TokenRecord[] } | null)?.structuredData;
    if (records?.length) own += ` :_records="JSON.parse(${env.hoist(JSON.stringify(records))})"`;
  }

  return rewriteTag({ ...tag, name: "MdComponent" }, rest, env, own);
}

/** A value in a block of the component, where `</` can't end the block. */
export const toCode = (value: unknown) =>
  JSON.stringify(value)?.replace(/<\//g, "<\\/") ?? "undefined";

/** A text as a literal in an expression of the template, where `}}`, `<` and `&` would be read as syntax. */
const toStringCode = (text: string) =>
  JSON.stringify(text).replace(/[}<&]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`);

/** Text of the template. Every `{` is escaped, since two escaped braces side by side would write `{{`. */
const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\{/g, "&#123;");

export const formatIncludeQuery = ({
  page,
  index,
  outputs,
}: {
  page: string;
  index: number;
  outputs?: boolean;
}) => `vuesho-include&page=${encodeURIComponent(page)}&index=${index}${outputs ? "&outputs" : ""}`;

export const INCLUDE_QUERY_FILTER = /[?&]vuesho-include(&|$)/;

export function readIncludeQuery(query: string) {
  const params = new URLSearchParams(query);
  return {
    page: params.get("page")!,
    index: Number(params.get("index")),
    outputs: params.has("outputs"),
  };
}

export const OUTPUTS_QUERY = "vuesho-outputs";
export const OUTPUTS_QUERY_FILTER = /[?&]vuesho-outputs(&|$)/;

interface StyleQuery {
  index: number;
  page?: string;
  scoped: boolean;
  module: boolean;
  lang: string;
}

// Vite reads the language from `lang.<lang>` at the end, the form of `@vitejs/plugin-vue`.
export function formatStyleQuery({ index, page, scoped, module, lang }: StyleQuery): string {
  let query = `vuesho-style&index=${index}`;

  if (page) query += `&page=${encodeURIComponent(page)}`;
  if (scoped) query += "&scoped";
  return `${query}&lang.${module ? "module." : ""}${lang}`;
}

/**
 * Matches the query wherever it is: Vite puts `direct` before it for a stylesheet (`?direct&vuesho-style&…`), and its
 * client writes it again with `=` when a stylesheet updates (`?vuesho-style=&index=0&lang.css=&t=…`).
 */
export const STYLE_QUERY_FILTER = /[?&]vuesho-style=?(&|$)/;

export function readStyleQuery(
  query: string,
): Pick<StyleQuery, "index" | "page" | "scoped"> | undefined {
  const params = new URLSearchParams(query);
  if (!params.has("vuesho-style")) return;
  return {
    index: Number(params.get("index")),
    page: params.get("page") ?? undefined,
    scoped: params.has("scoped"),
  };
}

export type TemplateAst = NonNullable<SFCTemplateCompileOptions["ast"]>;

/**
 * Vue reads a lowercase tag that isn't an element of HTML, SVG or MathML as a component, which `isCustomElement` makes an
 * element, as tags are case-sensitive. A native tag stays out of it, since Vue compiles `v-model` on a custom element as
 * on an `<input>`.
 */
export const createPageCompilerOptions = (
  options: CompilerOptions | undefined,
  isNativeTag: (tag: string) => boolean,
): CompilerOptions => ({
  ...options,
  isCustomElement: (tag) =>
    (isElement(tag) && !isNativeTag(tag)) || options?.isCustomElement?.(tag) === true,
});

let siteCompiler:
  | {
      parse: typeof import("@vue/compiler-dom").parse;
      isNativeTag: (tag: string) => boolean;
      NodeTypes: typeof import("@vue/compiler-dom").NodeTypes;
    }
  | undefined;

export function loadTemplateCompiler() {
  if (siteCompiler) return siteCompiler;
  const vue = createRequire(import.meta.resolve("vue/package.json"));
  const dom = createRequire(vue.resolve("@vue/compiler-sfc"))(
    "@vue/compiler-dom",
  ) as typeof import("@vue/compiler-dom");

  siteCompiler = {
    parse: dom.parse,
    isNativeTag: dom.parserOptions.isNativeTag!,
    NodeTypes: dom.NodeTypes,
  };
  return siteCompiler;
}

export function createTemplateError(filename: string, error: CompilerError | string) {
  const at = typeof error === "string" ? undefined : error.loc?.start;
  const message = typeof error === "string" ? error : error.message;

  return new Error(`${filename}: ${message}${at ? ` (template ${at.line}:${at.column})` : ""}`);
}

/** The attributes whose relative URLs Vue's compiler imports (`transformAssetUrls`), with `srcset`. */
const ASSETS: Record<string, string[]> = {
  video: ["src", "poster"],
  source: ["src", "srcset"],
  img: ["src", "srcset"],
  image: ["xlink:href", "href"],
  use: ["xlink:href", "href"],
};

function rewriteTag(tag: Tag, attributes: readonly Attribute[], env: RenderEnv, own = ""): string {
  let out = `<${tag.name}${own}`;

  for (const { name, value } of attributes) {
    if (value === null) {
      out += ` ${name}`;
      continue;
    }

    let bound: string | undefined;
    if (name === "src") bound = env.resolveSrc(value, false);
    else if (name === "href" && tag.name === "a") {
      bound = env.link(value, true) ?? env.resolveSrc(value, false);
    }

    const written = ASSETS[tag.name]?.includes(name)
      ? value.replace(
          /(^|,\s*)(\.\.?\/[^\s,]+)/g,
          (_, before: string, url: string) => before + env.fromComponent(url),
        )
      : value;

    out += bound
      ? ` :${name}="${escapeAttribute(bound)}"`
      : ` ${name}="${escapeAttribute(written)}"`;
  }

  return `${out}${tag.kind === "self" ? " />" : ">"}`;
}

export function renderRules(md: MarkdownIt): void {
  const rules = md.renderer.rules;
  rules.text = (tokens, i) => escapeText(tokens[i]!.content);
  rules.text_special = rules.text;

  // The outputs keep the lines of a paragraph, since their compile keeps the whitespace of the template.
  rules.softbreak = (_, __, ___, e) => ((e as RenderEnv).outputs ? "\n" : " ");
  rules.hardbreak = (_, __, ___, e) => `<${(e as RenderEnv).toTag("br")} />`;
  rules.code_inline = (tokens, i, _, e) => {
    const name = (e as RenderEnv).toTag("code");

    return `<${name}>${escapeText(tokens[i]!.content)}</${name}>`;
  };

  rules.vue_interpolation = (tokens, i) => `{{${tokens[i]!.content}}}`;
  // A heading whose id the render gives takes it from `MdHeading`, by its key. In the outputs, a heading gives the walk
  // what the compile knows of it, and a heading only in the table of contents renders there too.
  rules.heading_open = (tokens, i, options, e, self) => {
    const open = tokens[i]!;
    const own = e as RenderEnv;
    const place = own.layout.keyed.get(open);
    const heading = readHeading(open);
    const attrs = (open.attrs ?? []).filter(([name]) => name !== "id") as [string, string][];

    if (own.outputs) {
      if (place) {
        own.addRuntime("computeHeadingKey");
        attrs.unshift([":data-key", toKeyCode(place)]);
      } else {
        attrs.unshift(["data-id", String(open.attrGet("id") ?? "")]);
      }

      if (heading?.toc === false || heading?.toc === "only") {
        attrs.push(["data-toc", String(heading.toc)]);
      }

      if (heading && Object.keys(heading.numbers).length > 0) {
        attrs.push([":data-numbers", JSON.stringify(heading.numbers)]);
      }

      // A heading with a key gives the render the text its id is slugged from, as the compile slugs one, with the values
      // Vue renders: what the page writes, before the rules after the ids remove a part of it.
      if (!place || !heading || "custom" in heading.written) return writeOpenTag(open.tag, attrs);

      const { parts } = heading.written;
      const text = parts
        .map((part) => (typeof part === "string" ? escapeText(part) : `{{${part.expression}}}`))
        .join("");

      // A text with values is trimmed, as `createHeadingIds()` of Fumadocs trims it, since a value that renders nothing
      // leaves the space around it.
      const trim = parts.some((part) => typeof part !== "string") ? " data-trim" : "";
      return `${writeOpenTag(open.tag, attrs)}<vuesho-slug${trim}>${text}</vuesho-slug>`;
    }

    if (open.hidden) return "";
    if (!place) return self.renderToken(tokens, i, options);

    own.addRuntime("MdHeading");
    own.addRuntime("computeHeadingKey");

    // The text of the heading, which a heading the server didn't render slugs its id from.
    const written = heading?.written;
    const text = written ? toTextCode("custom" in written ? written.custom : written.parts) : '""';

    attrs.push([":id", "_md_id"]);
    return `<MdHeading :_key="${escapeAttribute(toKeyCode(place))}" :text="${escapeAttribute(text)}" v-slot="{ id: _md_id }">${writeOpenTag(open.tag, attrs)}`;
  };

  rules.heading_close = (tokens, i, options, e, self) => {
    const open = tokens[i - 2]!;
    const own = e as RenderEnv;
    if (own.outputs) return `</${open.tag}>\n`;
    if (open.hidden) return "";

    const close = self.renderToken(tokens, i, options);
    return own.layout.keyed.has(open) ? `${close}</MdHeading>\n` : close;
  };

  rules.html_block = (tokens, i) => (tokens[i]!.hidden ? "" : tokens[i]!.content);
  rules.html_inline = (tokens, i, _, e) => {
    const token = tokens[i]!;
    const tag = readTag(token);
    if (!tag || tag.kind === "comment") return token.content;

    if (tag.kind !== "close") return writeOpeningTag(token, tag, e as RenderEnv);
    return `</${isWrapped(token, e as RenderEnv) ? "MdComponent" : tag.name}>`;
  };

  rules.vue_open = (tokens, i, _, e) => {
    const token = tokens[i]!;
    if (token.type === "vue_close") {
      return `</${isWrapped(token, e as RenderEnv) ? "MdComponent" : token.info}>\n`;
    }

    const tag = readTag(token)!;
    if (tag.kind === "comment") return `${tag.raw}\n`;

    return `${writeOpeningTag(token, tag, e as RenderEnv)}${tag.kind === "self" ? "\n" : ""}`;
  };
  rules.vue_tag = rules.vue_open;
  rules.vue_close = rules.vue_open;

  // The element `a` gets the base path here, and a component that replaces it adds it itself, like the built-in `a`. The
  // token keeps its attributes, since the outputs render it again.
  rules.link_open = (tokens, i, options, e, self) => {
    const token = tokens[i]!;
    const element = token.tag === "a";
    const href = String(token.attrGet("href") ?? "");
    const bound =
      (e as RenderEnv).link(href, element) ??
      (element ? (e as RenderEnv).resolveSrc(href, false) : undefined);
    if (!bound || !token.attrs) return self.renderToken(tokens, i, options);

    const attrs = token.attrs;
    token.attrs = attrs.map((attr) => (attr[0] === "href" ? [":href", bound] : attr));

    try {
      return self.renderToken(tokens, i, options);
    } finally {
      token.attrs = attrs;
    }
  };

  rules.image = (tokens, i, _, e) => {
    const token = tokens[i]!;
    const own = e as RenderEnv;
    // An image whose size can't be read, with `imageSize.onError` set to `"hide"`.
    if (token.hidden) return "";

    const url = String(token.attrGet("src") ?? "");
    const bound = own.resolveSrc(url, true);
    // The alt is the source of its text, whose character references are decoded as in the text of a page.
    const alt = `alt="${escapeAttribute(decodeHTML(token.content))}"`;
    let attrs = bound
      ? `${alt} :src="${escapeAttribute(bound)}"`
      : `src="${escapeAttribute(url)}" ${alt}`;

    const title = token.attrGet("title") as string | null;
    if (title) attrs += ` title="${escapeAttribute(title)}"`;
    // The attributes of plugins of markdown-it, like a class of markdown-it-attrs, as the image rule of markdown-it
    // renders them.
    for (const [name, value] of token.attrs ?? []) {
      if (!IMAGE_ATTRIBUTES.has(name)) attrs += ` ${name}="${escapeAttribute(String(value))}"`;
    }
    if (own.outputs) return `<img ${attrs} />`;

    const remote = token.meta?.remoteImage as RemoteImage | undefined;
    const width = token.attrGet("width");
    const height = token.attrGet("height");

    if (remote) {
      const size = escapeAttribute(own.toRemoteImageAttributes(remote));
      if (remote.onError === "hide") attrs += ` v-if="${size}"`;
      attrs += ` v-bind="${size}"`;
    } else if (width && height) {
      attrs += ` width="${escapeAttribute(String(width))}" height="${escapeAttribute(String(height))}"`;
    }

    const placeholder = token.attrGet("placeholder") as string | null;
    if (placeholder) attrs += ` placeholder="${escapeAttribute(placeholder)}"`;

    return `<${own.toTag("img")} ${attrs} />`;
  };
}

export const toIncludeTag = (index: number) => `MdInclude${index}`;

export interface Written {
  media: string[];
  /** The constants by their values, so a value the template writes many times, like an icon, is one constant. */
  constants: Map<string, string>;
  links: PageLink[];
  remoteImages: RemoteImage[];
  base: boolean;
  uiTexts: boolean;
  runtime: Set<OutputsRuntime>;
}

/**
 * The components that a token writes: its capitalized tags, and the names that `MdComponent` wraps, outside the values of
 * attributes, which can hold a `<`.
 */
function* findComponentTags(written: string) {
  // Vue's parser leaves a comment out.
  const code = written.replace(/<!--[\s\S]*?-->/g, "");
  for (const [, name] of code.matchAll(/\s_name="([^"]*)"/g)) yield name!;

  const tags = code.replace(/"[^"]*"/g, '""').matchAll(/<([A-Z][\w$.]*)/g);
  for (const [, name] of tags) if (name !== "MdComponent" && name !== "MdHeading") yield name!;
}

/**
 * A capitalized tag that the page doesn't declare, as MDX reads a tag, is one of the components of the pages, which the
 * page imports. One that they don't have fails at its place.
 */
export function takeComponent(
  { env, options, imports }: PageSfc,
  { scripts, display }: PageComponent,
  name: string,
  at: Source,
  offset: number,
) {
  if (!isComponent(name)) return;

  const root = name.split(".")[0]!;
  const { declared, failed } = scripts;
  if (imports.has(root) || declared.has(root) || BUILT_IN.has(root) || isDynamic(root)) return;

  const source = options.components.get(root);
  if (source) {
    imports.set(root, source);
    return;
  }

  // A script with a syntax error declares nothing that can be read.
  if (failed) return;

  diagnoseAt(
    env,
    at,
    "E-UNKNOWN-COMPONENT",
    offset,
    `\`<${name}>\` is not a component of the pages or an import of ${display}: check its name, add it to src/components/content/, or import it in \`<script setup>\`.`,
  );
}

/**
 * An element that Markdown writes is the component of its name of the components of the pages, or else stays the
 * element, which Vue hoists, as in MDX. The template and the scripts of a page share its scope, so the names the compiler
 * writes start with `_md` (`_mo` in the outputs), and the component of an element is `Md_<tag>`.
 */
function resolveTag({ options, imports }: PageSfc, name: string): string {
  const source = options.components.get(name);
  if (!source) return name;

  const tag = `Md_${name}`;
  imports.set(tag, source);

  return tag;
}

/**
 * Gives the tokens of Markdown the tags they render as: the components of the module, `<del>` for `~~` as Fumadocs renders
 * it, and the alignment of a cell as an attribute. A tag the page writes keeps its element.
 */
export function applyMarkdownTags(tokens: readonly Token[], sfc: PageSfc) {
  const replaced: [Token, string][] = [];
  const visit = (token: Token) => {
    if (/^(vue_|html_)/.test(token.type) || !token.tag) return;

    if (token.type === "th_open" || token.type === "td_open") {
      const align = /text-align:(\w+)/.exec(String(token.attrGet("style") ?? ""))?.[1];
      token.attrs = token.attrs?.filter(([name]) => name !== "style") ?? null;
      if (align) token.attrSet("align", align);
    }
    if (/^(fence|code_block|image)$/.test(token.type)) return;
    const element = token.tag === "s" ? "del" : token.tag;
    token.tag = resolveTag(sfc, element);
    if (token.tag !== element) replaced.push([token, element]);
  };

  for (const token of tokens) {
    if (token.type === "inline") token.children?.forEach(visit);
    else visit(token);
  }

  /** Gives the tokens their elements again, which the outputs write as they are. */
  return () => {
    for (const [token, element] of replaced) token.tag = element;
  };
}

interface Frame {
  component: PageComponent;
  template: string;
  /** The last token of `source` that has its lines, where a token without lines is. */
  placed?: { token: Token; inline?: Token };
  depth: number;
  records: number[];
  written: Written;
  source?: Source;
  env?: RenderEnv;
}

/**
 * The rules write the tokens of a source in a component with an environment of its own: the URLs of the files and links
 * of its tokens are relative to the source, and its imports to the component's file. The names of the constants and
 * files of the components count across the page.
 */
export function renderTemplates(
  md: MarkdownIt,
  tokens: Token[],
  sfc: PageSfc,
  { layout, outputs }: { layout: HeadingKeys; outputs: boolean },
) {
  const { env, options } = sfc;
  const sources = findSources(tokens, env);
  const { rules } = md.renderer;
  let constants = 0;
  let media = 0;

  const frames: Frame[] = [];
  const framesBySource = new Map<Source, Frame>();

  for (const component of [sfc.page, ...sfc.includes]) {
    const frame: Frame = {
      component,
      template: "",
      depth: 0,
      records: [],
      written: {
        media: [],
        constants: new Map(),
        links: [],
        remoteImages: [],
        base: false,
        uiTexts: false,
        runtime: new Set(),
      },
    };

    frames.push(frame);
    framesBySource.set(component.source, frame);
  }

  const stack = [frames[0]!];
  const write = (list: Token[], i: number, source: Source, inline?: Token) => {
    const frame = stack.at(-1)!;
    const token = list[i]!;
    const tag = readTag(token);

    // A rule can move a token that writes an expression of Vue into the template out of its include, like a footnote to
    // the end of the page, where the props and the scripts of the include aren't.
    if (
      !outputs &&
      (token.type === "vue_interpolation" ||
        tag?.attributes.some(({ name }) => /^(?::|@|#|v-)/.test(name))) &&
      sfc.findComponent(source) !== frame.component
    ) {
      diagnoseAt(
        env,
        source,
        "E-INCLUDE",
        findOffset(source, token, inline),
        "This expression of an included file is written outside its include, like a footnote at the end of the page, where the props and the scripts of the include aren't: write it without the expression.",
      );
    }

    if (
      !outputs &&
      (tag?.kind === "open" || tag?.kind === "self") &&
      isDynamic(tag.name) &&
      !tag.attributes.some(({ name }) => IS_ATTRIBUTE.test(name))
    ) {
      diagnoseAt(
        env,
        source,
        "E-COMPONENT-IS",
        findOffset(source, token, inline),
        `\`<${tag.name}>\` has no \`is\`: bind the component it renders, like \`<${tag.name} :is="Panel" />\`, or remove it.`,
      );
    }

    if (frame.source !== source) {
      const { component, written } = frame;

      frame.source = source;
      frame.placed = undefined;
      frame.env = {
        // The outputs write the elements of Markdown as they are, which their walk reads.
        toTag: (name) => (outputs ? name : resolveTag(sfc, name)),
        outputs,
        layout,
        addRuntime(name) {
          written.runtime.add(name);
        },
        fail: (line, code, message) =>
          diagnoseAt(env, source, code, getLineStart(source, line), message),
        hoist(value) {
          let name = written.constants.get(value);
          if (!name) {
            name = `_md_${constants++}`;
            written.constants.set(value, name);
          }

          return name;
        },
        toLiteral: toStringCode,
        resolveSrc(url, file) {
          const kind = classifyUrl(url);
          if (kind === "site") {
            written.base = true;
            return `_md_base + ${JSON.stringify(url.slice(1))}`;
          }

          // Vue's compiler imports the files of `img`, `video` and `source` itself.
          if (kind === "external" || !file) return;

          const name = `_md_file${media++}`;
          const specifier = toImageImport(component.file, source.file, url);
          written.media.push(`import ${name} from ${JSON.stringify(specifier)};`);

          return name;
        },
        fromComponent(url) {
          if (source.file === component.file) return url;

          return toImageImport(component.file, source.file, url);
        },
        toUiText({ text, notes }, values) {
          written.uiTexts = true;

          const args = [toStringCode(text), `[${notes.map(toStringCode).join(", ")}]`];

          if (values) {
            const entries = Object.entries(values).map(
              ([key, value]) => `${toStringCode(key)}: ${toStringCode(value)}`,
            );
            args.push(`{ ${entries.join(", ")} }`);
          }

          return `_md_uiTexts(${args.join(", ")})`;
        },
        link(href, withBase) {
          const match = /^(\.\.?\/[^#?]*)([?#].*)?$/.exec(href);
          if (!match) return;

          let relative: string;
          try {
            // A name with `#` or `?` is written encoded, like `./c%23.md`.
            relative = decodeURIComponent(match[1]!);
          } catch {
            return;
          }

          const target = path.resolve(path.dirname(source.file), relative);
          const link = {
            file: toPosixPath(path.relative(options.root, target)),
            suffix: match[2] ?? "",
          };
          written.links.push(link);

          return `_md_link(${JSON.stringify(link.file + link.suffix)}, ${JSON.stringify(href)}${withBase ? ", true" : ""})`;
        },
        toRemoteImageAttributes(image) {
          written.remoteImages.push(image);
          return `_md_imageSize(${JSON.stringify(image.url)})`;
        },
      };
    }

    const own = frame.env!;

    // The outputs read the search records a rule gives a block around it, and a component's on its opening tag.
    const opensComponent = token.nesting !== -1 && layout.components.has(token);
    const records =
      outputs && !inline && !opensComponent
        ? (token.meta as { structuredData?: TokenRecord[] } | null)?.structuredData
        : undefined;
    if (records?.length) {
      frame.template += `<vuesho-records :data-records="JSON.parse(${own.hoist(JSON.stringify(records))})">`;
      if (token.nesting === 1) frame.records.push(frame.depth);
    }

    const rule = rules[token.type];
    const written = rule
      ? rule(list, i, md.options, own, md.renderer)
      : md.renderer.renderToken(list, i, md.options);
    frame.template += written;

    // A token without lines, like one a core rule adds, is where the token of its file before it is.
    if (inline ? readContentLine(inline) !== undefined : token.map) {
      frame.placed = { token, inline };
    }
    const { placed = { token, inline } } = frame;

    // A `{{ }}` of the page can hold a `<`.
    if (!outputs && token.type !== "vue_interpolation") {
      let offset: number | undefined;

      for (const name of findComponentTags(written)) {
        offset ??= findOffset(source, placed.token, placed.inline);
        takeComponent(sfc, frame.component, name, source, offset);
      }
    }

    if (!inline) frame.depth += token.nesting;

    if (records?.length && token.nesting !== 1) {
      frame.template += "</vuesho-records>";
    } else if (!inline && token.nesting === -1 && frame.records.at(-1) === frame.depth) {
      frame.records.pop();
      frame.template += "</vuesho-records>";
    }
  };

  for (const [i, token] of tokens.entries()) {
    const site = readIncludeSite(token);

    if (site && token.type === "vue_close") {
      stack.pop();
      continue;
    }

    if (site) {
      const frame = stack.at(-1)!;
      const own = framesBySource.get(site.source)!;
      const name = toIncludeTag(own.component.include!);
      // The outputs record what an include renders, and a loop or a slot around it gives its headings their keys.
      const place = layout.keyed.get(token);
      let tag = `<${name}`;

      if (outputs || place) {
        frame.written.runtime.add("MdComponent");
        tag = `<MdComponent :_md="${name}" _name="include" :_include="true"`;
        if (outputs) tag += ' :_r="{}"';

        if (place) {
          frame.written.runtime.add("computeHeadingKey");
          tag += ` :_key="${escapeAttribute(toKeyCode(place))}"`;
        }
      }

      for (const [name, code] of site.source.props!) tag += ` :${name}="${escapeAttribute(code)}"`;

      frame.template += `${tag} />\n`;
      stack.push(own);
      continue;
    }

    if (token.type !== "inline") {
      write(tokens, i, sources[i]!);
      continue;
    }

    // The outputs render the title of a heading only in the table of contents, which the page leaves out.
    const title = outputs ? (token.meta as { title?: Token[] } | null)?.title : undefined;
    const children = title ?? token.children ?? [];
    for (const k of children.keys()) write(children, k, sources[i]!, token);
  }

  return frames.map(({ template, written }) => ({ template, written }));
}
