import Slugger from "github-slugger";
import type { Element, ElementContent, Nodes, Properties, Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import { parse, parseFragment } from "parse5";
import type { StructuredData, TOCEntry, TOCTitleNode } from "vuesho/config";

function walk(node: Nodes, visit: (node: Nodes) => "skip" | void): void {
  if (visit(node) === "skip" || !("children" in node)) return;
  for (const child of node.children) walk(child, visit);
}

export function parseHtml(value: string): Root {
  const options = { scriptingEnabled: false };
  const isDocument = /<!doctype|<html[\s>]/i.test(value.slice(0, 1024));
  return fromParse5(isDocument ? parse(value, options) : parseFragment(value, options)) as Root;
}

export function getCodeLanguage(element: Element | undefined): string | undefined {
  const classes = element?.properties.className;
  if (!Array.isArray(classes)) return;

  const found = classes.find((name) => typeof name === "string" && name.startsWith("language-"));
  return typeof found === "string" ? found.slice("language-".length) : undefined;
}

export function toText(node: Nodes): string {
  let out = "";
  walk(node, (child) => {
    if (child.type === "text") out += child.value;
  });

  return out;
}

export function readMetadata(tree: Root): { title?: string; metadata: Record<string, string> } {
  const metadata = new Map<string, string>();
  let title: string | undefined;

  walk(tree, (node) => {
    if (node.type !== "element") return;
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

/** How the content of a page is picked out of its document. */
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

export interface ProcessedHtml {
  content: ElementContent[];
  toc: TOCEntry[];
  structuredData: StructuredData;
}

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

const CHROME = ["header", "footer", "nav", "aside"];

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

const TEXT_BLOCKS = new Set(["p", "li", "td", "th", "figcaption", "blockquote", "pre", "dt", "dd"]);

const LANGUAGE_CLASS = /^language-./i;

const URL_PROPERTIES = /^(href|xlinkHref|src|srcSet|action|formAction|poster|cite|ping)$/i;
const SCRIPT_PROTOCOLS = new Set(["javascript:", "vbscript:"]);

// The URL parser drops the controls and spaces at both ends and every tab and newline, so `jav&#x09;ascript:` runs as
// `javascript:`. The source leaves these forms to React's `sanitizeURL()` (react-dom 19.3), while Vue renders an
// attribute as it is.
const isScriptUrl = (url: string) =>
  SCRIPT_PROTOCOLS.has(URL.parse(url, "https://localhost/")?.protocol ?? "");

// An SVG animation like `<set attributeName="href" to="javascript:…">` in an `<a>` sets the link to a URL that runs
// when a reader follows it (https://www.w3.org/TR/SVG11/animate.html), and neither the source nor React checks it.
const ANIMATION_VALUES = /^(to|from|by|values)$/;
const LINK_ATTRIBUTE = /^(xlink:)?href$/i;

// `property-information` camel-cases only the event handlers it knows, so any `on` property is one.
const EVENT_HANDLERS = /^on./i;

const TITLE_TAGS: Partial<Record<string, "code" | "em" | "strong" | "del">> = {
  code: "code",
  em: "em",
  i: "em",
  strong: "strong",
  b: "strong",
  del: "del",
  s: "del",
};

const collapseSpaces = (text: string) => text.replace(/\s+/g, " ");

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

export function processHtml(
  input: Root,
  { selectContent, exclude = [], adaptStyles = true }: ContentOptions = {},
): ProcessedHtml {
  const scope = selectContent?.(input) ?? findScope(input, "main") ?? findScope(input, "article");
  const container = scope ?? findScope(input, "body") ?? input;
  const droppedTags = new Set([...NON_CONTENT, ...exclude, ...(scope ? [] : CHROME)]);

  const slugger = new Slugger();
  // A generated id skips the ids of the document.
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
        let names: string[] = [];
        if (typeof value === "string") names = value.split(/\s+/);
        else if (Array.isArray(value)) names = value.map(String);

        const languages = names.filter((name) => LANGUAGE_CLASS.test(name));
        if (languages.length > 0) properties.className = languages;
        continue;
      }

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
