import { createHash } from "node:crypto";
import { rendererRich, type TwoslashRenderer } from "@shikijs/twoslash/core";
import type { ShikiTransformerContext, ShikiTransformerContextCommon } from "@shikijs/types";
import type { Element, ElementContent, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import markdownIt from "markdown-it";

/**
 * The renderer is `rendererRich` of `@shikijs/twoslash` with the options `fumadocs-twoslash` used before it moved to
 * TypeScript 7 (`packages/twoslash/src/index.ts` of Fumadocs at `a404267a6~1`), so a code block has the elements and
 * the classes of Fumadocs. A popup is data of its code block: its trigger is a button in the HTML of the code, and the
 * component `TwoslashPopups`, which the plugin gives the pages, opens it. The docs of a popup are Markdown, which markdown-it,
 * the parser of pages, renders.
 */

/** Writes hast nodes as HTML as the highlighter of Vuesho writes code, with `raw` nodes as they are. */
const hastToHtml = (nodes: ElementContent[]) =>
  toHtml(nodes, { allowDangerousHtml: true, characterReferences: { useNamedReferences: true } });

export interface RendererOptions {
  /** Renders JSDoc comments in hover popups. @defaultValue true */
  jsdoc?: boolean;
  /** Icons for completion items by kind, instead of the defaults. `false` renders none. */
  completionIcons?: Partial<Record<string, ElementContent>> | false;
  /** Icons for custom tag lines by tag name, instead of the defaults. `false` renders none. */
  customTagIcons?: Partial<Record<string, ElementContent>> | false;
  /** Formats the type info text, which might not be valid TypeScript. @defaultValue defaultHoverInfoProcessor */
  processHoverInfo?: (info: string) => string;
  /** Formats the docs text, which is Markdown. */
  processHoverDocs?: (docs: string) => string;
}

/** The types of JavaScript and Vue code are TypeScript. */
export function toTypesLang(lang: string): string {
  if (lang === "jsx") return "tsx";
  if (lang === "js" || lang === "javascript" || lang === "vue") return "ts";
  return lang;
}

interface Popups {
  /** The trigger of the popup `i` has the id `${id}-${i}`. */
  id: string;
  html: string[];
}

const popupsOf = new WeakMap<object, Popups>();

/**
 * Gives the element that holds the popups of a code block, for its `<pre>`: the component `TwoslashPopups`, with the id
 * of the popups and the HTML of each.
 */
export function createPopupsElement(context: ShikiTransformerContextCommon): Element | undefined {
  const popups = popupsOf.get(context.meta);
  if (!popups) return;

  return {
    type: "element",
    tagName: "TwoslashPopups",
    properties: { id: popups.id, popups: popups.html },
    children: [],
  };
}

export function createRenderer(options: RendererOptions = {}): TwoslashRenderer {
  // The docs of a popup, the Markdown of JSDoc, render with markdown-it. Their code blocks are highlighted like the code
  // block of the popup, and HTML in the docs is text.
  let context: ShikiTransformerContextCommon | undefined;
  const md = markdownIt({
    highlight(code, lang) {
      // A code block without a language is left to markdown-it.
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

  /** Renders with the code block of `of`, whose options its code blocks are highlighted with, as a raw node. */
  function render(of: ShikiTransformerContextCommon, fn: () => string): ElementContent[] {
    context = of;
    try {
      return [{ type: "raw", value: fn() }];
    } finally {
      context = undefined;
    }
  }

  const renderer = rendererRich({
    ...options,
    classExtra: "nd-copy-ignore",
    queryRendering: "line",
    renderMarkdown(this: ShikiTransformerContextCommon, value: string): ElementContent[] {
      return render(this, () => md.render(stripLinks(value)));
    },
    renderMarkdownInline(
      this: ShikiTransformerContextCommon,
      value: string,
      context?: string,
    ): ElementContent[] {
      // The name of a parameter is code.
      const text = context === "tag:param" ? value.replace(/^([\w$-]+)/, "`$1` ") : value;
      const source = stripLinks(text);

      return render(this, () => {
        // A single paragraph renders as inline content.
        const tokens = md.parse(source, {});
        if (
          tokens.length === 3 &&
          tokens[0]!.type === "paragraph_open" &&
          tokens[2]!.type === "paragraph_close"
        ) {
          return md.renderer.renderInline(tokens[1]!.children ?? [], md.options, {});
        }

        return md.renderer.render(tokens, md.options, {});
      });
    },
    hast: {
      popupTypes: {
        tagName: "div",
        class: "twoslash shiki fd-codeblock prose-no-margin",
        // A type of several lines is a code block, and a type of one line is inline code.
        children: (nodes) =>
          nodes.length === 1 && nodes[0]!.type === "element" && nodes[0]!.tagName === "pre"
            ? nodes
            : [
                {
                  type: "element",
                  tagName: "code",
                  properties: { class: "twoslash-popup-code" },
                  children: nodes,
                },
              ],
      },
      popupDocs: { class: "prose prose-sm twoslash-popup-docs" },
      popupDocsTags: { class: "prose prose-sm twoslash-popup-docs twoslash-popup-docs-tags" },
      nodesHighlight: { class: "highlighted-word twoslash-highlighted" },
    },
  });

  // `rendererRich` reads the language of the code block, but the types of a Vue component are TypeScript.
  for (const [key, hook] of Object.entries(renderer) as [
    string,
    (...args: unknown[]) => unknown,
  ][]) {
    (renderer as unknown as Record<string, unknown>)[key] = function (
      this: ShikiTransformerContext,
      ...args: unknown[]
    ) {
      if (this.options.lang !== "vue") return hook.apply(this, args);

      const options = { ...this.options, lang: toTypesLang(this.options.lang) };
      return hook.apply(Object.create(this, { options: { value: options } }), args);
    };
  }

  // The trigger of a popup is a closed button in the HTML of the code, as Reka's trigger renders it, and the popup is
  // data of the block.
  const staticInfo = renderer.nodeStaticInfo!;
  renderer.nodeStaticInfo = function (info, node) {
    const hover = staticInfo.call(this, info, node);
    if (hover === node || hover.type !== "element") return hover;

    const popup = (hover as Element).children[0] as Element;
    let popups = popupsOf.get(this.meta);
    if (!popups) {
      const hash = createHash("sha256").update(`${this.options.lang}\0${this.source}`);
      // The position of the code block in the page tells apart the blocks with the same code.
      const position = this.options.meta?._position;
      const suffix = typeof position === "number" ? `-${position}` : "";
      popups = { id: `twoslash-${hash.digest("hex").slice(0, 8)}${suffix}`, html: [] };
      popupsOf.set(this.meta, popups);
    }

    const id = `${popups.id}-${popups.html.length}`;
    popups.html.push(hastToHtml(popup.children));

    return {
      type: "element",
      tagName: "button",
      properties: {
        id,
        class: "twoslash-hover",
        type: "button",
        "aria-haspopup": "dialog",
        "aria-expanded": "false",
        "data-state": "closed",
      },
      children: [node],
    };
  };

  // The offset of a query is an element, so the flex layout of its line keeps it, as in Fumadocs.
  const lineQuery = renderer.lineQuery!;
  renderer.lineQuery = function (query, node) {
    const lines = lineQuery.call(this, query, node);
    for (const line of lines) {
      const offset = line.type === "element" ? line.children[0] : undefined;
      if (offset?.type === "text" && line.type === "element") {
        line.children[0] = { type: "element", tagName: "span", properties: {}, children: [offset] };
      }
    }

    return lines;
  };

  return renderer;
}

/**
 * Writes a JSDoc link as its text. TypeScript gives the parts of a link on lines of their own, which the twoslasher
 * joins with line breaks, so those breaks go with the link.
 */
const RE_JSDOC_LINK = /(\n?)\{@link\s+([^}]*?)\s*\}(\n?)/g;
const stripLinks = (value: string) =>
  value.replace(RE_JSDOC_LINK, (_, before: string, link: string, after: string) =>
    before && after ? link : `${before}${link}${after}`,
  );
