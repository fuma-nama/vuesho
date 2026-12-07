import type { Element, ElementContent } from "hast";
import { md } from "vuesho/client";
import { getCodeLanguage, toText } from "./html";
import { resolveUrl, type UrlOptions } from "./url";

const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "details",
  "dialog",
  "dd",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "li",
  "main",
  "menu",
  "nav",
  "ol",
  "p",
  "pre",
  "search",
  "section",
  "summary",
  "table",
  "ul",
]);

const LINE_BREAK_PLACEHOLDER = "\uE000";
const LINE_BREAK_SPACED = new RegExp(` ?${LINE_BREAK_PLACEHOLDER} ?`, "g");

const toLinkDestination = (url: string) => (/[\s()]/.test(url) ? `<${url}>` : url);

export function toMarkdown(content: readonly ElementContent[], options: UrlOptions): string {
  function renderInline(nodes: readonly ElementContent[]): string {
    let out = "";
    for (const node of nodes) {
      if (node.type === "text") out += md.escape(node.value.replace(/\s+/g, " "));
      if (node.type !== "element" || isSkipped(node)) continue;

      const { properties: props } = node;
      switch (node.tagName) {
        case "strong":
        case "b": {
          const text = renderInline(node.children).trim();
          if (text) out += `**${text}**`;
          break;
        }
        case "em":
        case "i": {
          const text = renderInline(node.children).trim();
          if (text) out += `_${text}_`;
          break;
        }
        case "del":
        case "s": {
          const text = renderInline(node.children).trim();
          if (text) out += `~~${text}~~`;
          break;
        }
        case "code":
          out += md.code(toText(node));
          break;
        case "a": {
          const text = renderInline(node.children).trim();
          if (typeof props.href === "string") {
            out += `[${text}](${toLinkDestination(resolveUrl(props.href, options))})`;
          } else out += text;
          break;
        }
        case "img":
          if (typeof props.src === "string") {
            out += `![${md.escape(String(props.alt ?? ""))}](${toLinkDestination(resolveUrl(props.src, options))})`;
          }
          break;
        case "br":
          out += LINE_BREAK_PLACEHOLDER;
          break;
        case "input":
          if (props.type === "checkbox") out += props.checked ? "[x] " : "[ ] ";
          break;
        default:
          out += renderInline(node.children);
      }
    }

    return out;
  }

  function formatParagraph(text: string): string {
    return text.replace(/ {2,}/g, " ").replace(LINE_BREAK_SPACED, "  \n").trim();
  }

  function renderBlock(node: Element): string {
    const children = node.children;
    switch (node.tagName) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        return `${"#".repeat(Number(node.tagName[1]))} ${formatParagraph(renderInline(children))}`;
      case "p":
        return formatParagraph(renderInline(children));
      case "pre": {
        const [first] = children;
        const lang =
          getCodeLanguage(first?.type === "element" ? first : undefined) ?? getCodeLanguage(node);
        return md.fence(toText(node), lang).trim();
      }
      case "blockquote": {
        const lines = renderBlocks(children).join("\n\n").split("\n");
        return lines.map((line) => (line ? `> ${line}` : ">")).join("\n");
      }
      case "ul":
      case "ol": {
        const ordered = node.tagName === "ol";
        let number = Number(node.properties.start ?? 1);
        const items: string[] = [];

        for (const item of children) {
          if (item.type !== "element" || item.tagName !== "li") continue;

          const marker = ordered ? `${number++}. ` : "- ";
          const indent = " ".repeat(marker.length);
          const [first, ...rest] = renderBlocks(item.children).join("\n").split("\n");
          const lines = [marker + first, ...rest.map((line) => (line ? indent + line : line))];
          items.push(lines.join("\n"));
        }

        return items.join("\n");
      }
      case "hr":
        return "---";
      case "table": {
        const rows: string[][] = [];
        const visit = (parent: Element) => {
          for (const child of parent.children) {
            if (child.type !== "element") continue;

            if (["thead", "tbody", "tfoot"].includes(child.tagName)) {
              visit(child);
              continue;
            }
            if (child.tagName !== "tr") continue;

            const row: string[] = [];
            for (const cell of child.children) {
              if (cell.type === "element" && (cell.tagName === "th" || cell.tagName === "td")) {
                row.push(formatParagraph(renderInline(cell.children)));
              }
            }
            rows.push(row);
          }
        };
        visit(node);

        return rows.some((row) => row.length > 0) ? md.table(rows).trim() : "";
      }
      default:
        return renderBlocks(children).join("\n\n");
    }
  }

  function isSkipped(node: Element): boolean {
    return node.tagName === "svg" || node.properties.ariaHidden === "true";
  }

  function renderBlocks(nodes: readonly ElementContent[]): string[] {
    const out: string[] = [];
    let run: ElementContent[] = [];
    const flush = () => {
      const text = formatParagraph(renderInline(run));
      if (text) out.push(text);
      run = [];
    };

    for (const node of nodes) {
      if (node.type !== "element" || !BLOCK_ELEMENTS.has(node.tagName)) {
        run.push(node);
        continue;
      }

      flush();
      if (isSkipped(node)) continue;

      const text = renderBlock(node);
      if (text) out.push(text);
    }
    flush();

    return out;
  }

  return renderBlocks(content).join("\n\n");
}
