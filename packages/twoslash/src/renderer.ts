// Ported from `packages/twoslash/src/renderer.ts` of Fumadocs. A hover is a button in the code, and its popup is data
// of the block, which `TwoslashPopups` opens. Docs are Markdown that markdown-it renders.
import { createHash } from "node:crypto";
import type { ShikiTransformerContext, ShikiTransformerContextCommon } from "@shikijs/types";
import type { Element, ElementContent, Root, Text } from "hast";
import { toHtml } from "hast-util-to-html";
import markdownIt, { type Token } from "markdown-it";
import { completionIcons, tagIcons } from "./icons";
import type { NodeCompletion, NodeError, NodeHover, NodeQuery, NodeTag } from "./notations";

export interface RendererOptions {
  /** Renders JSDoc comments in hover popups. @defaultValue true */
  jsdoc?: boolean;
  /** Icons of completion items by kind, merged with the defaults. `false` renders none. */
  completionIcons?: Partial<Record<string, ElementContent>> | false;
  /** Icons of custom tag lines by tag name, merged with the defaults. `false` renders none. */
  customTagIcons?: Partial<Record<string, ElementContent>> | false;
  /** Formats the type info text, which might not be valid TypeScript. @defaultValue defaultHoverInfoProcessor */
  processHoverInfo?: (info: string) => string;
  /** Formats the docs text, which is Markdown. */
  processHoverDocs?: (docs: string) => string;
}

/** The class of the elements that copying the code block skips. */
export const ignoreClass = "nd-copy-ignore";

const RE_LEADING_MODIFIER = /^\(([\w-]+)\)\s+/gm;
const RE_IMPORT_STATEMENT = /\nimport .*$/;
const RE_INTERFACE_NAMESPACE = /^(interface|namespace) \w+$/gm;
const RE_TYPE = /^[A-Z]\w*(?:<[^>]*>)?:/;
const RE_FUNCTION = /^\w*\(/;

/** The default formatter of the type info of a popup, which cleans up the text of TypeScript. */
export function defaultHoverInfoProcessor(type: string): string {
  const content = type
    .replace(RE_LEADING_MODIFIER, "")
    .replace(RE_IMPORT_STATEMENT, "")
    .replace(RE_INTERFACE_NAMESPACE, "")
    .trim();
  if (RE_TYPE.test(content)) return `type ${content}`;
  if (RE_FUNCTION.test(content)) return `function ${content}`;
  return content;
}

/** The language of the types of a block, which are TypeScript for JavaScript and Vue. */
export function toTypesLang(lang: string): string {
  if (lang === "jsx") return "tsx";
  if (lang === "js" || lang === "javascript" || lang === "vue") return "ts";
  return lang;
}

function element(
  tagName: string,
  properties: Element["properties"],
  children: ElementContent[],
): Element {
  return { type: "element", tagName, properties, children };
}

function text(value: string): Text {
  return { type: "text", value };
}

function errorClass(error: NodeError, base: string): string {
  return error.level === "error" ? base : `${base} twoslash-error-level-${error.level}`;
}

const hastToHtml = (nodes: ElementContent[]) =>
  toHtml(nodes, { allowDangerousHtml: true, characterReferences: { useNamedReferences: true } });

interface Popups {
  id: string;
  html: string[];
}

const popupsOf = new WeakMap<object, Popups>();

/** The element of the popups of a block, which `TwoslashPopups` renders. */
export function createPopupsElement(context: ShikiTransformerContextCommon): Element | undefined {
  const popups = popupsOf.get(context.meta);
  if (!popups) return;

  return element("TwoslashPopups", { id: popups.id, popups: popups.html }, []);
}

export function createRenderer(options: RendererOptions = {}) {
  const { jsdoc = true, processHoverInfo = defaultHoverInfoProcessor, processHoverDocs } = options;
  const completions =
    options.completionIcons === false
      ? undefined
      : { ...completionIcons, ...options.completionIcons };
  const tags =
    options.customTagIcons === false ? undefined : { ...tagIcons, ...options.customTagIcons };
  /** highlighted type info of the hovers in each code block */
  const highlighted = new WeakMap<object, Map<string, ElementContent[]>>();
  const markdown = createMarkdownRenderer();

  function popupContent(
    this: ShikiTransformerContext,
    info: NodeHover | NodeQuery,
  ): ElementContent[] {
    if (!info.text) return [];
    const content = processHoverInfo(info.text);
    if (!content || content === "any") return [];

    const multiline = content.trim().includes("\n");
    let cache = highlighted.get(this.meta);
    if (!cache) {
      cache = new Map();
      highlighted.set(this.meta, cache);
    }
    let types = cache.get(content);
    if (types) {
      types = structuredClone(types);
    } else {
      types = this.codeToHast(content, {
        ...this.options,
        meta: {},
        transformers: [],
        lang: toTypesLang(this.options.lang),
        structure: multiline ? "classic" : "inline",
      }).children as ElementContent[];
      cache.set(content, types);
    }

    const out = [
      element("div", { class: "twoslash shiki fd-codeblock prose-no-margin" }, [
        multiline ? types[0]! : element("code", { class: "twoslash-popup-code" }, types),
      ]),
    ];
    if (!jsdoc) return out;

    const docs = info.docs && (processHoverDocs?.(info.docs) ?? info.docs);
    if (docs) {
      out.push(
        element("div", { class: "prose prose-sm twoslash-popup-docs" }, [
          markdown.render(this, docs),
        ]),
      );
    }
    if (info.tags?.length) {
      const children: ElementContent[] = [];
      for (const [name, value] of info.tags) {
        const tag = [
          element("span", { class: "twoslash-popup-docs-tag-name" }, [text(`@${name}`)]),
        ];
        if (value) {
          tag.push(
            element("span", { class: "twoslash-popup-docs-tag-value" }, [
              markdown.renderInline(this, value, `tag:${name}`),
            ]),
          );
        }
        children.push(element("span", { class: "twoslash-popup-docs-tag" }, tag));
      }
      out.push(
        element(
          "div",
          { class: "prose prose-sm twoslash-popup-docs twoslash-popup-docs-tags" },
          children,
        ),
      );
    }
    return out;
  }

  return {
    /** The trigger of the popup of a hover, `undefined` when it has nothing to show. */
    hover(this: ShikiTransformerContext, info: NodeHover, token: Text): Element | undefined {
      const content = popupContent.call(this, info);
      if (content.length === 0) return;

      let popups = popupsOf.get(this.meta);
      if (!popups) {
        const hash = createHash("sha256").update(`${this.options.lang}\0${this.source}`);
        const position = this.options.meta?._position;
        const suffix = typeof position === "number" ? `-${position}` : "";
        popups = { id: `twoslash-${hash.digest("hex").slice(0, 8)}${suffix}`, html: [] };
        popupsOf.set(this.meta, popups);
      }

      const id = `${popups.id}-${popups.html.length}`;
      popups.html.push(hastToHtml(content));

      return element(
        "button",
        {
          id,
          class: "twoslash-hover",
          type: "button",
          "aria-haspopup": "dialog",
          "aria-expanded": "false",
          "data-state": "closed",
        },
        [token],
      );
    },
    queryToken(token: Text): Element {
      return element("span", { class: "twoslash-hover" }, [token]);
    },
    queryLine(this: ShikiTransformerContext, query: NodeQuery, target: string): Element {
      const offset = Math.max(0, query.character + Math.floor(target.length / 2) - 2);
      return element("div", { class: `twoslash-meta-line twoslash-query-line ${ignoreClass}` }, [
        // wrapped for the flex layout of the line
        element("span", {}, [text(" ".repeat(offset))]),
        element("span", { class: `twoslash-popup-container ${ignoreClass}` }, [
          element("div", { class: "twoslash-popup-arrow" }, []),
          ...popupContent.call(this, query),
        ]),
      ]);
    },
    errorToken(error: NodeError, tokens: ElementContent[]): Element {
      return element("span", { class: errorClass(error, "twoslash-error") }, tokens);
    },
    errorLine(error: NodeError): Element {
      const base = errorClass(error, "twoslash-meta-line twoslash-error-line");
      return element("div", { class: `${base} ${ignoreClass}` }, [text(error.text)]);
    },
    highlight(tokens: ElementContent[]): Element {
      return element("span", { class: "highlighted-word twoslash-highlighted" }, tokens);
    },
    completion(query: NodeCompletion, token: Text): Element {
      const { completionsPrefix: prefix } = query;
      const items: ElementContent[] = [];
      for (const item of query.completions) {
        const kind = item.kind ?? "default";
        const matched = item.name.startsWith(prefix);
        const children: ElementContent[] = [];
        if (completions) {
          const icon = completions[kind] ?? completions.property;
          children.push(
            element(
              "span",
              { class: `twoslash-completions-icon completions-${kind}` },
              icon ? [icon] : [],
            ),
          );
        }
        children.push(
          element("span", {}, [
            element("span", { class: "twoslash-completions-matched" }, [
              text(matched ? prefix : ""),
            ]),
            element("span", { class: "twoslash-completions-unmatched" }, [
              text(matched ? item.name.slice(prefix.length) : item.name),
            ]),
          ]),
        );
        items.push(element("li", {}, children));
      }

      const children: ElementContent[] = [];
      if (token.value) children.push(token);
      children.push(
        element("span", { class: `twoslash-completion-cursor ${ignoreClass}` }, [
          element("ul", { class: `twoslash-completion-list ${ignoreClass}` }, items),
        ]),
      );
      return element("span", {}, children);
    },
    tagLine(tag: NodeTag): Element {
      const children: ElementContent[] = [];
      if (tags) {
        const icon = tags[tag.name];
        children.push(
          element("span", { class: `twoslash-tag-icon tag-${tag.name}-icon` }, icon ? [icon] : []),
        );
      }
      children.push(text(tag.text ?? ""));
      return element(
        "div",
        { class: `twoslash-tag-line twoslash-tag-${tag.name}-line ${ignoreClass}` },
        children,
      );
    },
  };
}

export type Renderer = ReturnType<typeof createRenderer>;

/** Renders the docs of a popup, with their code blocks highlighted in the languages that the block loaded. */
function createMarkdownRenderer() {
  let context: ShikiTransformerContextCommon | undefined;
  const md = markdownIt({
    highlight(code, lang) {
      if (!lang || !context) return "";
      let root: Root;

      try {
        root = context.codeToHast(code.replace(/\n$/, ""), {
          ...context.options,
          transformers: [],
          meta: {},
          lang,
        });
      } catch (error) {
        // Shiki throws for a language it hasn't loaded, where Highlights falls back to plain text, so markdown-it
        // renders the code block.
        if (error instanceof Error && error.name === "ShikiError") return "";
        throw error;
      }

      return hastToHtml(root.children as ElementContent[]);
    },
  });

  function renderIn(block: ShikiTransformerContextCommon, render: () => string): ElementContent {
    context = block;
    try {
      return { type: "raw", value: render() };
    } finally {
      context = undefined;
    }
  }

  return {
    render: (block: ShikiTransformerContextCommon, value: string) =>
      renderIn(block, () => md.render(stripLinks(value))),
    renderInline(block: ShikiTransformerContextCommon, value: string, kind: string) {
      const source = stripLinks(
        kind === "tag:param" ? value.replace(/^([\w$-]+)/, "`$1` ") : value,
      );

      return renderIn(block, () => {
        const tokens = md.parse(source, {});
        if (isSingleParagraph(tokens)) {
          return md.renderer.renderInline(tokens[1]!.children ?? [], md.options, {});
        }

        return md.renderer.render(tokens, md.options, {});
      });
    },
  };
}

const isSingleParagraph = (tokens: Token[]) =>
  tokens.length === 3 &&
  tokens[0]!.type === "paragraph_open" &&
  tokens[2]!.type === "paragraph_close";

// TypeScript gives the parts of a JSDoc link on lines of their own, which the twoslasher joins with line breaks.
const RE_JSDOC_LINK = /(\n?)\{@link\s+([^}]*?)\s*\}(\n?)/g;
const stripLinks = (value: string) =>
  value.replace(RE_JSDOC_LINK, (_, before: string, link: string, after: string) =>
    before && after ? link : `${before}${link}${after}`,
  );
