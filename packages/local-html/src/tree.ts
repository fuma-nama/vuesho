import type { Element, ElementContent, Root } from "hast";
import type { Highlighter } from "vuesho/highlight";
import { getCodeLanguage, toText } from "./html";
import { resolveUrl, type UrlOptions } from "./url";

export interface TreeOptions extends UrlOptions {
  /** The highlighter of the code blocks, or `false` to keep them as they are. @defaultValue the site's */
  highlighter?: Highlighter | false;
}

/** Vue reads these props of an element itself, as its key and its template ref, so the content can't set them. */
const RESERVED_PROPS = ["key", "ref", "ref_for", "ref_key"];

/** The properties that hold one URL, beside `srcSet`, which holds a list. */
const URL_PROPERTIES = ["href", "src", "poster", "xLinkHref"];

/**
 * The tree of the body of a page from its content, which isn't changed. A relative URL of a file of the folder leads to
 * the route of the files, and the server highlights the code of a code block, in the language of the `language-*` class
 * of its `<code>` or of its `<pre>`.
 */
export async function toTree(
  content: readonly ElementContent[],
  options: TreeOptions,
): Promise<Root> {
  const { highlighter } = options;
  const pending: Promise<void>[] = [];

  function convertElement(node: Element): Element {
    const properties = { ...node.properties };
    for (const name of RESERVED_PROPS) delete properties[name];

    for (const name of URL_PROPERTIES) {
      const value = properties[name];
      if (typeof value !== "string") continue;

      // The link component of the site takes a path without the base path, which it adds.
      const withBase = name !== "href" || node.tagName !== "a";
      properties[name] = resolveUrl(value, options, withBase);
    }

    if (typeof properties.srcSet === "string") {
      properties.srcSet = properties.srcSet
        .split(/,\s+/)
        .map((candidate) => candidate.replace(/^\S+/, (url) => resolveUrl(url, options)))
        .join(", ");
    }

    // The image component of the site takes whole pixels, as `next/image` does.
    if (node.tagName === "img") {
      for (const name of ["width", "height"]) {
        if (!/^\d+$/.test(String(properties[name] ?? 0))) delete properties[name];
      }
    }

    const out: Element = { ...node, properties, children: convertChildren(node.children) };

    const [code] = node.children;
    if (
      node.tagName === "pre" &&
      code?.type === "element" &&
      code.tagName === "code" &&
      highlighter !== false
    ) {
      const lang = getCodeLanguage(code) ?? getCodeLanguage(node) ?? "text";
      pending.push(
        import("vuesho/highlight").then(async ({ highlightCode }) => {
          const highlighted = await highlightCode(toText(code), {
            lang,
            highlighter: highlighter || undefined,
          });

          // `toVNodes()` takes the attributes of HTML and `innerHTML`, as the lines are HTML.
          out.properties = highlighted.pre;
          const properties = { ...highlighted.code, innerHTML: highlighted.html };
          out.children = [{ type: "element", tagName: "code", properties, children: [] }];
        }),
      );
    }

    return out;
  }

  function convertChildren(nodes: readonly ElementContent[]): ElementContent[] {
    const out: ElementContent[] = [];
    for (const node of nodes) {
      // The texts on both sides of a removed tag are one text, as the browser parses the HTML of the server.
      const last = out.at(-1);
      if (node.type === "text" && last?.type === "text") {
        out[out.length - 1] = { type: "text", value: last.value + node.value };
      } else {
        out.push(node.type === "element" ? convertElement(node) : node);
      }
    }

    return out;
  }

  const tree: Root = { type: "root", children: convertChildren(content) };
  await Promise.all(pending);

  return tree;
}
