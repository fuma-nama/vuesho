import type { ElementContent, Properties, Root } from "hast";
import markdownIt, { type MarkdownIt } from "markdown-it";
import { gfm } from "vuesho/markdown/gfm";
import type { SortedResult } from "vuesho/search";
import type { SearchResultItem, SearchResultTable } from "./use-search";

let md: MarkdownIt | undefined;

export function parseResults(results: SortedResult[]): SearchResultItem[] {
  const items: SearchResultItem[] = [];
  const tables = new Map<string, SearchResultTable>();
  const template = document.createElement("template");
  if (!md) {
    md = markdownIt({ html: true, linkify: true }).use(gfm);
    md.validateLink = () => true;
  }

  for (const result of results) {
    if (result.type === "page") tables.clear();
    template.innerHTML = md.render(result.content);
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

// Vue runs the scripts and handlers it renders, which React never does, and a result can come from anyone's remote
// source.
const allowedElements = new Set(
  "a b blockquote br code custom del div em h1 h2 h3 h4 h5 h6 hr i kbd li mark ol p pre s span strong sub sup table tbody td tfoot th thead tr u ul".split(
    " ",
  ),
);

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
      if (name === "class") {
        properties.className = value.trim() === "" ? [] : value.trim().split(/[ \t\n\r\f]+/);
      } else if (name.startsWith("data")) {
        properties[dataProperty(name)] = value;
      } else if (node instanceof HTMLTableCellElement) {
        if (name === "align") properties.align = value;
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

function dataProperty(name: string): string {
  if (name.length <= 4 || name.charAt(4) !== "-" || !/^data[-\w.:]+$/i.test(name)) return name;
  const rest = name.slice(5).replace(/-[a-z]/g, (dash) => dash.charAt(1).toUpperCase());
  return `data${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}
