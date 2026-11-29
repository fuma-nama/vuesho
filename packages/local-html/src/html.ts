import Slugger from "github-slugger";
import type { Element, ElementContent, Nodes, Properties, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import type { StructuredData, TOCEntry, TOCTitleNode } from "vuesho/config";

/** Visits a tree in document order. A visitor that returns `"skip"` skips the children of its node. */
function walk(node: Nodes, visit: (node: Nodes) => "skip" | void): void {
  if (visit(node) === "skip" || !("children" in node)) return;
  for (const child of node.children) walk(child, visit);
}

/**
 * Parses HTML as a browser does. A text without a doctype or an `<html>` in its first kilobyte is a fragment, like the
 * content of a page without its document, so the parser adds no `<html>`, `<head>` or `<body>` around it.
 */
export function parseHtml(value: string): Root {
  return fromHtml(value, { fragment: !/<!doctype|<html[\s>]/i.test(value.slice(0, 1024)) });
}

/** The language of a code block, from the `language-*` class that highlight.js and Shiki write. */
export function getCodeLanguage(element: Element | undefined): string | undefined {
  const classes = element?.properties.className;
  if (!Array.isArray(classes)) return;

  const found = classes.find((name) => typeof name === "string" && name.startsWith("language-"));
  return typeof found === "string" ? found.slice("language-".length) : undefined;
}

/** The text of a node, without its tags. */
export function toText(node: Nodes): string {
  let out = "";
  walk(node, (child) => {
    if (child.type === "text") out += child.value;
  });

  return out;
}

/** The title of a document, its first `<title>` with text, and each `<meta name>` with its `content`. */
export function readMetadata(tree: Root): { title?: string; metadata: Record<string, string> } {
  // A map, since a name like `__proto__` would change the prototype of an object it is set on.
  const metadata = new Map<string, string>();
  let title: string | undefined;

  walk(tree, (node) => {
    if (node.type !== "element") return;
    // An SVG image has a `<title>` of its own, which only labels the image.
    if (node.tagName === "svg") return "skip";

    if (node.tagName === "title") {
      title ||= toText(node).trim() || undefined;
      return "skip";
    }

    if (node.tagName === "meta") {
      const { name, content } = (node as Element).properties;
      if (typeof name === "string" && typeof content === "string") metadata.set(name, content);
    }
  });

  return { title, metadata: Object.fromEntries(metadata) };
}

/** How the content of a page is picked out of its document, as `processHtml()` of `@fumadocs/local-html` picks it. */
export interface ContentOptions {
  /**
   * Picks the element that holds a page's content, from its document tree.
   *
   * @defaultValue the only `<main>`, then the only `<article>`, then `<body>`, then the whole tree
   */
  selectContent?: (root: Root) => Element | Root | undefined;
  /** More tags to leave out of the content, besides scripts, styles and embedded documents. */
  exclude?: readonly string[];
  /**
   * Removes every element's `class` and `style`, so the content takes the docs' styles. A code block's `language-*`
   * class stays, since it names the code's language.
   *
   * @defaultValue true
   */
  adaptStyles?: boolean;
}

/** The content of a page, ready to render. */
export interface ProcessedHtml {
  /**
   * A copy of the nodes of the content, without the tags, the attributes and the positions that the processing leaves
   * out.
   */
  content: ElementContent[];
  toc: TOCEntry[];
  structuredData: StructuredData;
}

/** Tags that never hold text to read, or that embed a document or code of their own. */
const NON_CONTENT = [
  "script",
  "style",
  "template",
  "noscript",
  "link",
  "meta",
  "title",
  "base",
  "iframe",
  "object",
  "embed",
  "form",
];

/** The chrome of a page, left out only when no `<main>` or `<article>` holds the content. */
const CHROME = ["header", "footer", "nav", "aside"];

/** The tags of headings, each an entry of the table of contents. */
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** The smallest blocks of text to read, each a record of the search. */
const TEXT_BLOCKS = new Set(["p", "li", "td", "th", "figcaption", "blockquote", "pre", "dt", "dd"]);

/** The class that names the language of a code block, as highlight.js and Shiki write it. */
const LANGUAGE_CLASS = /^language-./i;

/** The properties that hold URLs, which a URL that runs code is removed from. */
const URL_PROPERTIES = /^(href|xlinkHref|src|srcSet|action|formAction|poster|cite|ping)$/i;
/** The schemes whose URL runs code, rather than leading to a document. */
const SCRIPT_PROTOCOLS = new Set(["javascript:", "vbscript:"]);

/**
 * Whether a URL runs code, by its scheme as a browser reads it: the URL parser removes the C0 controls and spaces at both
 * ends of a URL and every ASCII tab and newline in it, so `jav&#x09;ascript:` runs as `javascript:`. The source tests
 * the URL as it is written and leaves these forms to React, whose `sanitizeURL()` blocks them on every element
 * (`cjs/react-dom-server.node.production.js` of react-dom 19.3), while Vue renders an attribute as it is. A relative URL
 * gets the scheme of the base, which runs nothing.
 */
const isScriptUrl = (url: string) =>
  SCRIPT_PROTOCOLS.has(URL.parse(url, "https://localhost/")?.protocol ?? "");

/**
 * The attributes of an animation of SVG, like `<set>` or `<animate>`, that give the values it sets the attribute of
 * `attributeName` to, `values` as a list separated by `;` (https://www.w3.org/TR/SVG11/animate.html). An animation of
 * the `href` of a link, like `<set attributeName="href" to="javascript:…">` in an `<a>`, sets the link to a URL, which
 * runs when a reader follows it, while the source checks the attributes of URLs only and React none of these.
 */
const ANIMATION_VALUES = /^(to|from|by|values)$/;
/** The `attributeName` of an animation of the URL of a link. */
const LINK_ATTRIBUTE = /^(xlink:)?href$/i;

/** `property-information` camel-cases only the event handlers it knows, so any `on` property is one. */
const EVENT_HANDLERS = /^on./i;

/** The parts of a title that the table of contents keeps, by the tags of HTML that format text. */
const TITLE_TAGS: Partial<Record<string, "code" | "em" | "strong" | "del">> = {
  code: "code",
  em: "em",
  i: "em",
  strong: "strong",
  b: "strong",
  del: "del",
  s: "del",
};

/** A browser shows each run of white space in text as one space, outside of `<pre>`. */
const collapseSpaces = (text: string) => text.replace(/\s+/g, " ");

/** The parts of a title: its texts, joined where they meet, and its formatted parts. */
function toTitleNodes(nodes: readonly ElementContent[]): TOCTitleNode[] {
  const out: TOCTitleNode[] = [];
  const push = (part: TOCTitleNode) => {
    const last = out.at(-1);
    if (typeof part === "string" && typeof last === "string") out[out.length - 1] = last + part;
    else out.push(part);
  };

  for (const node of nodes) {
    if (node.type === "text") push(collapseSpaces(node.value));
    if (node.type !== "element") continue;

    const children = toTitleNodes(node.children);
    const type = TITLE_TAGS[node.tagName];
    if (type) push({ type, children });
    else children.forEach(push);
  }

  return out;
}

/** The element with a tag, when the document has exactly one and it holds content. */
function findScope(root: Root, tagName: string): Element | undefined {
  const found: Element[] = [];
  walk(root, (node) => {
    if (node.type !== "element" || node.tagName !== tagName) return;
    found.push(node);
    return "skip";
  });

  const [only] = found;
  const isContent = (child: ElementContent) =>
    child.type === "element" || (child.type === "text" && child.value.trim().length > 0);
  if (found.length === 1 && only!.children.some(isContent)) return only;
}

/**
 * Picks the content of a document and adapts it to the docs, as `processHtml()` of `@fumadocs/local-html` does: the
 * tags of scripts, styles and embedded documents are left out, and so are event handlers and the URLs that run code. A
 * heading without an id gets one from its text, which its entry in the table of contents and its search records link
 * to. The input isn't changed, since the processing copies what it keeps.
 */
export function processHtml(
  input: Root,
  { selectContent, exclude = [], adaptStyles = true }: ContentOptions = {},
): ProcessedHtml {
  const scope = selectContent?.(input) ?? findScope(input, "main") ?? findScope(input, "article");
  const container = scope ?? findScope(input, "body") ?? input;
  const droppedTags = new Set([...NON_CONTENT, ...exclude, ...(scope ? [] : CHROME)]);

  const slugger = new Slugger();
  // The ids of the document go first, so that a generated id can't be one of them.
  walk(input, (node) => {
    if (node.type === "element" && typeof node.properties.id === "string") {
      slugger.slug(node.properties.id);
    }
  });

  const toc: TOCEntry[] = [];
  const structuredData: StructuredData = { headings: [], contents: [] };
  let heading: string | undefined;

  function cleanChildren(parent: Element | Root, inBlock: boolean): ElementContent[] {
    const out: ElementContent[] = [];
    for (const node of parent.children) {
      if (node.type === "text") out.push({ type: "text", value: node.value });
      else if (node.type === "element" && !droppedTags.has(node.tagName)) {
        out.push(cleanElement(node, inBlock));
      }
    }

    return out;
  }

  function cleanElement(node: Element, inBlock: boolean): Element {
    const properties: Properties = {};
    const animatesLink = LINK_ATTRIBUTE.test(String(node.properties.attributeName ?? "").trim());
    for (const [key, value] of Object.entries(node.properties)) {
      if (EVENT_HANDLERS.test(key)) continue;
      if (adaptStyles && key === "style") continue;

      if (adaptStyles && key === "className") {
        // `className` is a list in a parsed tree, while a tree that `selectContent` builds may hold a string.
        let names: string[] = [];
        if (typeof value === "string") names = value.split(/\s+/);
        else if (Array.isArray(value)) names = value.map(String);

        const languages = names.filter((name) => LANGUAGE_CLASS.test(name));
        if (languages.length > 0) properties.className = languages;
        continue;
      }

      // `ping` holds a list of URLs.
      if (URL_PROPERTIES.test(key) && [value].flat().some((url) => isScriptUrl(String(url)))) {
        continue;
      }
      if (
        animatesLink &&
        ANIMATION_VALUES.test(key) &&
        String(value).split(";").some(isScriptUrl)
      ) {
        continue;
      }

      properties[key] = Array.isArray(value) ? [...value] : value;
    }

    const isHeading = HEADINGS.has(node.tagName);
    const isBlock = !inBlock && TEXT_BLOCKS.has(node.tagName);
    const element: Element = {
      type: "element",
      tagName: node.tagName,
      properties,
      children: cleanChildren(node, inBlock || isBlock || isHeading),
    };

    // The text comes from the copy, so a tag left out adds nothing to an id or a record.
    const text = isHeading || isBlock ? toText(element) : "";
    const content = (node.tagName === "pre" ? text : collapseSpaces(text)).trim();
    if (content.length === 0) return element;

    if (!isHeading) {
      structuredData.contents.push({ heading, content });
      return element;
    }

    const { id } = element.properties;
    if (typeof id === "string" && id.length > 0) {
      heading = id;
    } else {
      heading = slugger.slug(content);
      element.properties.id = heading;
    }

    // The title of the heading: its text, or its parts when it has inline formatting, like code. As for a heading of
    // Markdown, a link in it is text there.
    const nodes = toTitleNodes(element.children);
    let title: TOCEntry["title"];
    if (nodes.every((node) => typeof node === "string")) {
      title = nodes.join("").trim();
    } else {
      const [first] = nodes;
      if (typeof first === "string") nodes[0] = first.trimStart();
      const last = nodes.at(-1);
      if (typeof last === "string") nodes[nodes.length - 1] = last.trimEnd();
      title = nodes.filter((node) => node !== "");
    }

    structuredData.headings.push({ id: heading, content });
    toc.push({ title, url: `#${heading}`, depth: Number(node.tagName[1]) });
    return element;
  }

  return { content: cleanChildren(container, false), toc, structuredData };
}
