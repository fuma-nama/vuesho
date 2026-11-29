import type { ElementContent, Properties, Root } from "hast";
import markdownIt, { type MarkdownIt } from "markdown-it";
import { gfm } from "vuesho/markdown/gfm";
import type { SortedResult } from "vuesho/search";
import type { SearchResultItem, SearchResultTable } from "./use-search";

let md: MarkdownIt | undefined;

/**
 * Parses the Markdown content of the results with markdown-it, and the HTML it renders with the browser's HTML parser.
 * The rows of a table after its first row are gathered into the table, and a table is scoped to the page before it.
 */
export function parseResults(results: SortedResult[]): SearchResultItem[] {
  const items: SearchResultItem[] = [];
  const tables = new Map<string, SearchResultTable>();
  const template = document.createElement("template");
  if (!md) {
    md = markdownIt({ html: true, linkify: true }).use(gfm);
    // `sanitize()` drops the URLs of links, so a link to a URL that markdown-it refuses, like `javascript:`, shows its
    // text like any other link.
    md.validateLink = () => true;
  }

  for (const result of results) {
    if (result.type === "page") tables.clear();
    template.innerHTML = md.render(result.content);
    // markdown-it ends a block with a line break, which is white space after the last block, not text of the result.
    const last = template.content.lastChild;
    if (last instanceof Text && last.data.trim() === "") last.remove();
    const record = { ...result, hastContent: toHast(template.content) };
    const table = template.content.firstElementChild;
    if (!(table instanceof HTMLTableElement) || table.rows.length === 0) {
      items.push(record);
      continue;
    }

    let entry = result.table ? tables.get(result.table) : undefined;
    if (!entry) {
      const columns = table.rows[0]!.cells.length;
      // A row without a header is parsed as the header row.
      const body = table.tHead && table.tBodies.item(0);
      body?.remove();
      entry = {
        type: "table",
        id: result.id,
        columns,
        header: body ? toHast(template.content) : undefined,
        rows: [],
      };
      items.push(entry);
      if (result.table) tables.set(result.table, entry);
    }
    entry.rows.push(record);
  }

  return items;
}

function toHast(fragment: DocumentFragment): Root {
  return { type: "root", children: sanitize(fragment) };
}

/**
 * The elements a result renders: text formatting, tables, and the `custom` elements of records. The text of a result
 * comes from pages, which can be anyone's with a remote source. React, which Fumadocs UI is written for, never runs the
 * scripts and handlers it renders, but Vue does. So any other element is unwrapped, and only attributes that can't run
 * code are kept.
 */
const allowedElements = new Set(
  "a b blockquote br code custom del div em h1 h2 h3 h4 h5 h6 hr i kbd li mark ol p pre s span strong sub sup table tbody td tfoot th thead tr u ul".split(
    " ",
  ),
);

/** Elements removed together with their content. */
const removedElements = new Set(
  "applet audio base button embed form frame frameset head iframe img input link math meta noscript object picture script select source style svg template textarea title video".split(
    " ",
  ),
);

function sanitize(parent: ParentNode): ElementContent[] {
  const out: ElementContent[] = [];
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push({ type: "text", value: node.nodeValue ?? "" });
      continue;
    }
    if (!(node instanceof Element)) continue;
    // Elements unknown to HTML, like the JSX elements of records, become `custom` elements with a `tagName` property.
    const unknown = node instanceof HTMLUnknownElement;
    const tagName = unknown ? "custom" : node.localName;
    if (removedElements.has(tagName)) continue;

    const children = sanitize(node);
    if (!allowedElements.has(tagName)) {
      out.push(...children);
      continue;
    }
    const properties: Properties = {};
    for (const name of node.getAttributeNames()) {
      const value = node.getAttribute(name) ?? "";
      // Properties are named as `property-information` names them, with values as `hastscript` parses them.
      if (name === "class") {
        properties.className = value.trim() === "" ? [] : value.trim().split(/[ \t\n\r\f]+/);
      } else if (name.startsWith("data")) {
        properties[dataProperty(name)] = value;
      } else if (node instanceof HTMLTableCellElement) {
        if (name === "align") properties.align = value;
        // markdown-it aligns the cells of a table with `text-align` in `style`.
        else if (name === "style" && node.style.textAlign) properties.align = node.style.textAlign;
        else if (name === "colspan" || name === "rowspan") {
          const number = value && !Number.isNaN(Number(value)) ? Number(value) : value;
          properties[name === "colspan" ? "colSpan" : "rowSpan"] = number;
        }
      }
    }
    if (unknown) properties.tagName = node.localName;
    out.push({ type: "element", tagName, properties, children });
  }
  return out;
}

/**
 * Returns the hast property of a `data-*` attribute, like `find()` of `property-information`: `data-foo-bar` becomes
 * `dataFooBar`.
 */
function dataProperty(name: string): string {
  if (name.length <= 4 || name.charAt(4) !== "-" || !/^data[-\w.:]+$/i.test(name)) return name;
  const rest = name.slice(5).replace(/-[a-z]/g, (dash) => dash.charAt(1).toUpperCase());
  return `data${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}
