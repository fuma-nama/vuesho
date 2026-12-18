import type { Language, Theme, ThemeFamily } from "@pierre/highlights/core";
import type { ShikiTransformer } from "@shikijs/types";
import { themes as namedThemes } from "@pierre/highlights/themes/loader";
import { createHighlights as create } from "fumadocs-core/highlight/highlights";
import type { Element, ElementContent, Literal, Properties, Root } from "hast";
import { escapeAttribute } from "entities/escape";
import { VueshoError } from "../site/error";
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
  meta?: Record<string, unknown>;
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

interface Raw extends Literal {
  type: "raw";
}

/** A theme of `@pierre/highlights/themes`, by its name like `"github-light"` or as the theme object. */
export type ThemeInput = Theme | ThemeFamily | (string & {});

export interface HighlightsOptions {
  /**
   * Code themes by key, like `{ light, dark }`, which the UI shows with CSS variables like `--shiki-light`.
   *
   * @defaultValue GitHub Light and GitHub Dark
   */
  themes?: Record<string, ThemeInput>;
  /** One theme in place of `themes`, whose colors are inline. */
  theme?: ThemeInput;
  /** Languages that Highlights doesn't have, as the `Language` objects of `@pierre/highlights`. */
  langs?: Language[];
  /** Highlights a language as another, like `{ "my-lang": "ts" }`. */
  langAlias?: Record<string, string>;
  /** Highlights the start of a longer line and leaves its rest as plain text. */
  tokenizeMaxLineLength?: number;
  /** Shiki transformers. An element one adds with a capitalized name is that component of the pages. */
  transformers?: ShikiTransformer[];
}

/**
 * The highlighter of code blocks, `@pierre/highlights`, which works on the server and in the browser. It loads the
 * languages in use, so call `loadLanguage()` before `codeToHast()`.
 */
export function createHighlights({
  langAlias,
  ...options
}: HighlightsOptions = {}): Required<Highlighter> {
  const highlighter = create(options);
  if (!langAlias) return highlighter;

  const resolve = (lang: string) => (Object.hasOwn(langAlias, lang) ? langAlias[lang]! : lang);
  return {
    loadLanguage: (...langs) => highlighter.loadLanguage(...langs.map(resolve)),
    codeToHast: (code, codeOptions) =>
      highlighter.codeToHast(code, { ...codeOptions, lang: resolve(codeOptions.lang) }),
  };
}

export function checkThemeNames({ themes, theme }: HighlightOptions) {
  const named: [string, ThemeInput][] = Object.entries(themes ?? {}).map(([key, value]) => [
    `themes.${key}`,
    value,
  ]);
  if (theme !== undefined) named.push(["theme", theme]);

  for (const [option, value] of named) {
    if (typeof value !== "string" || Object.hasOwn(namedThemes, value)) continue;
    throw new VueshoError(
      `\`markdown.highlight.${option}\` is "${value}", which isn't a theme of @pierre/highlights: use the name of one, like "github-dark", or a theme object.`,
    );
  }
}

/** The options of the built-in highlighter that the app reads too, without `transformers`, which hold functions. */
export type AppHighlightOptions = Omit<HighlightsOptions, "transformers">;

/** How code blocks are highlighted: the built-in highlighter, or `highlighter`, which creates another one. */
export type HighlightOptions =
  | (HighlightsOptions & { highlighter?: undefined })
  | ({ [K in keyof AppHighlightOptions]?: undefined } & Pick<HighlightsOptions, "transformers"> & {
        /** Creates the highlighter, with the notations of Fumadocs, then `transformers`, then the icons. */
        highlighter: (options: { transformers: ShikiTransformer[] }) => Highlighter;
      });

export const createHighlighter = (
  { highlighter, ...options }: HighlightOptions,
  transformers: ShikiTransformer[],
): Highlighter => highlighter?.({ transformers }) ?? createHighlights({ ...options, transformers });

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
  for (const [name, value] of toAttributeEntries(properties)) {
    record[name] = value === true ? "" : value;
  }

  return record;
}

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

export const resolveSchema = (tagName: string, parent: Schema = html) =>
  tagName === "svg" ? svg : parent;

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
  if (import.meta.env.SSR && !highlighter) {
    const site = await import("../markdown/site");
    highlighter = await site.getSiteHighlighter();
  }

  if (!highlighter) {
    builtIn ??= createHighlights();
    highlighter = builtIn;
  }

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
