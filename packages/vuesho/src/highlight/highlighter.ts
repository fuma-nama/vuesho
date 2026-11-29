import type { Theme } from "@pierre/highlights";
import type { ShikiTransformer } from "@shikijs/types";
import { createHighlights as create } from "fumadocs-core/highlight/highlights";
import type { Element, ElementContent, Literal, Properties, Root } from "hast";
import { escapeAttribute } from "entities/escape";
import { html, propertyName, svg, type Schema } from "../ui/hast";
import { isVoid } from "../vue-template";

/** A syntax highlighter, like the `Highlighter` of Fumadocs. */
export interface Highlighter {
  /** Loads languages before highlighting. A language it can't load is highlighted as plain text. */
  loadLanguage?: (...langs: string[]) => Promise<void>;
  /** Highlights code into `pre > code > span.line`, with `meta` added to `<pre>`. */
  codeToHast: (code: string, options: HighlightCodeOptions) => Root;
}

export interface HighlightCodeOptions {
  lang: string;
  /** @defaultValue "classic" */
  structure?: "classic" | "inline";
  /** Attributes of `<pre>`, except the keys starting with `_`, which are data for the transformers. */
  meta?: Record<string, unknown> & { _position?: number };
}

declare module "@shikijs/types" {
  interface ShikiTransformer {
    /**
     * A protocol of Fumadocs: runs before any code block of a page is highlighted, in the order of the blocks, and
     * resolves to more languages to load, like those of Twoslash's popups.
     */
    _fd_prepare?: (code: string, options: HighlightCodeOptions) => Promise<string[] | void> | void;
  }
}

declare module "hast" {
  interface RootContentMap {
    raw: Raw;
  }
  interface ElementContentMap {
    raw: Raw;
  }
}

/** HTML written as it is, like the `raw` node of `mdast-util-to-hast`. */
interface Raw extends Literal {
  type: "raw";
}

export interface HighlightsOptions {
  /** Code themes from `@pierre/highlights/themes`. @defaultValue GitHub Light and GitHub Dark */
  themes?: Record<string, Theme>;
  /** Shiki transformers. An element one adds with a capitalized name is that component of the pages. */
  transformers?: ShikiTransformer[];
}

/** The highlighter of code blocks, `@pierre/highlights`, which works on the server and in the browser. */
export function createHighlights(options: HighlightsOptions = {}): Highlighter {
  return create({ themes: options.themes, shikiTransformers: options.transformers });
}

/** How code blocks are highlighted: the built-in highlighter, or `highlighter`, which creates another one. */
export type HighlightOptions =
  | (HighlightsOptions & { highlighter?: undefined })
  | (Omit<HighlightsOptions, "themes"> & {
      themes?: undefined;
      /** Creates the highlighter, with the notations of Fumadocs, then `transformers`, then the icons. */
      highlighter: (options: { transformers: ShikiTransformer[] }) => Highlighter;
    });

export const createHighlighter = (
  options: HighlightOptions,
  transformers: ShikiTransformer[],
): Highlighter =>
  options.highlighter?.({ transformers }) ??
  create({ themes: options.themes, shikiTransformers: transformers });

/** The attributes of properties, by name, with `true` for an attribute without a value. */
export function toAttributeEntries(properties: Properties | undefined, schema: Schema = html) {
  const out: [string, string | true][] = [];

  for (const [key, value] of Object.entries(properties ?? {})) {
    if (value === undefined || value === null || value === false) continue;

    const attribute = propertyName(schema, key);
    const separator = schema.commaSeparated.includes(attribute) ? ", " : " ";
    const text = Array.isArray(value) ? value.join(separator) : value;
    out.push([attribute, text === true ? true : String(text)]);
  }

  return out;
}

function toAttributeRecord(properties: Properties | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [name, value] of toAttributeEntries(properties))
    record[name] = value === true ? "" : value;

  return record;
}

/** The attributes as HTML, each after a space. */
export function formatAttributes(
  properties: Properties | undefined,
  schema: Schema = html,
): string {
  let out = "";
  for (const [name, value] of toAttributeEntries(properties, schema)) {
    out += value === true ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`;
  }

  return out;
}

/** The schema of an element and its content: SVG from `<svg>` on. */
export const resolveSchema = (tagName: string, parent: Schema = html) =>
  tagName === "svg" ? svg : parent;

/**
 * Writes hast as HTML. Text escapes `&` and `<`, `raw` is written as it is, and an element
 * of SVG without content keeps its end tag, since only HTML has void elements.
 */
export function toHtml(nodes: readonly ElementContent[], parent: Schema = html): string {
  let out = "";

  for (const node of nodes) {
    if (node.type === "text") out += node.value.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    else if (node.type === "raw") out += node.value;
    else if (node.type === "comment") out += `<!--${node.value}-->`;
    else if (node.type === "element") {
      const schema = resolveSchema(node.tagName, parent);
      out += `<${node.tagName}${formatAttributes(node.properties, schema)}>`;

      if (schema === svg || !isVoid(node.tagName)) {
        out += `${toHtml(node.children, schema)}</${node.tagName}>`;
      }
    }
  }

  return out;
}

/** Code highlighted on the server: the attributes of its `<pre>` and `<code>`, and the HTML of its lines. */
export interface HighlightedCode {
  pre: Record<string, string>;
  code: Record<string, string>;
  html: string;
}

let builtIn: Highlighter | undefined;

/** Highlights code for a plugin that renders code outside the Markdown of pages, like a content source. */
export async function highlightCode(
  code: string,
  {
    lang,
    highlighter,
  }: {
    lang: string;
    /** @defaultValue the site's, from `highlight` of `markdown` of the config, or the built-in one outside a site */
    highlighter?: Highlighter;
  },
): Promise<HighlightedCode> {
  // The site's highlighter, from `highlight` of `markdown` of the config, or the built-in one outside a site. Vite
  // replaces `import.meta.env.SSR`, so the browser's build leaves out the site's highlighter, which reads the server.
  if (import.meta.env.SSR && !highlighter) {
    const site = await import("../markdown/site");
    highlighter = await site.getSiteHighlighter();
  }

  if (!highlighter) {
    builtIn ??= createHighlights();
    highlighter = builtIn;
  }

  // A missing language is highlighted as plain text, so an error here, like one of a transformer, goes to the caller.
  await highlighter.loadLanguage?.(lang);

  const pre = highlighter
    .codeToHast(code, { lang, structure: "classic" })
    .children.find((child): child is Element => child.type === "element");

  const inner = pre?.children.find((child): child is Element => child.type === "element");
  return {
    pre: toAttributeRecord(pre?.properties),
    code: toAttributeRecord(inner?.properties),
    html: toHtml(inner?.children ?? []),
  };
}
