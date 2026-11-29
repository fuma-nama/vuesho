import type { RichTextItemResponse } from "@notionhq/client";
import { md } from "vuesho/client";
import {
  getHeading,
  getHeadingDepth,
  getNotionFileUrl,
  isAssetBlock,
  richTextToPlainText,
  toNotionId,
  type NotionBlock,
  type NotionBlockOfType,
  type NotionPageLinks,
} from "./blocks";

type NotionCodeLanguage = NotionBlockOfType<"code">["code"]["language"];

/** The names that the highlighter gives the languages of Notion that it names otherwise. */
const CODE_LANGUAGES: Partial<Record<NotionCodeLanguage, string>> = {
  "ascii art": "text",
  assembly: "asm",
  "c#": "csharp",
  "c++": "cpp",
  docker: "dockerfile",
  "f#": "fsharp",
  "java/c/c++/c#": "text",
  "llvm ir": "llvm",
  markup: "html",
  mathematica: "wolfram",
  "notion formula": "text",
  "plain text": "text",
  protobuf: "proto",
  shell: "shellscript",
  "vb.net": "vb",
  "visual basic": "vb",
  webassembly: "wasm",
};

/** The highlighter's name of a language of Notion. One the highlighter doesn't have is highlighted as text. */
export const toCodeLanguage = (language: NotionCodeLanguage): string =>
  CODE_LANGUAGES[language] ?? language;

function richTextToMarkdown(value: RichTextItemResponse[]): string {
  const runs = value.map((item) => {
    if (item.type === "equation") return `$${item.equation.expression}$`;

    // The spaces around a run stay outside its marks, since CommonMark wouldn't read the marks otherwise.
    const [, before = "", text = "", after = ""] = /^(\s*)(.*?)(\s*)$/s.exec(item.plain_text)!;
    if (!text) return item.plain_text;

    const { annotations } = item;
    let out = annotations.code ? md.code(text) : md.escape(text);
    if (annotations.bold) out = `**${out}**`;
    if (annotations.italic) out = `_${out}_`;
    if (annotations.strikethrough) out = `~~${out}~~`;
    if (item.href) out = `[${out}](${item.href})`;

    return `${before}${out}${after}`;
  });

  return runs.join("");
}

/** Puts `first` before the first line of `text`, and indents the other lines by `prefix`. */
const indent = (text: string, first: string, prefix = " ".repeat(first.length)) => {
  const [head, ...rest] = text.split("\n");
  const lines = [first + head, ...rest.map((line) => (line ? prefix : prefix.trimEnd()) + line)];
  return lines.join("\n");
};

/** Joins the parts that have text as paragraphs. */
const joinParagraphs = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

/** A link with a label, or the label alone without a URL. */
const toMarkdownLink = (label: string, url: string | undefined) =>
  url ? `[${md.escape(label || url)}](${url})` : md.escape(label);

function blockToMarkdown(item: NotionBlock, pages: NotionPageLinks, withBase: WithBase): string {
  const children = item.children ? blocksToMarkdown(item.children, pages, withBase) : "";
  const renderPageLink = (id: string) => {
    const page = pages[toNotionId(id)];
    return page && toMarkdownLink(page.title, withBase(page.url));
  };
  const url = isAssetBlock(item) ? getNotionFileUrl(item) : undefined;

  switch (item.type) {
    case "paragraph":
      return joinParagraphs(richTextToMarkdown(item.paragraph.rich_text), children);
    case "heading_1":
    case "heading_2":
    case "heading_3":
    case "heading_4":
      return joinParagraphs(
        `${"#".repeat(getHeadingDepth(item)!)} ${richTextToMarkdown(getHeading(item)!.rich_text)}`,
        children,
      );
    case "bulleted_list_item":
      return indent(
        joinParagraphs(richTextToMarkdown(item.bulleted_list_item.rich_text), children),
        "- ",
      );
    case "numbered_list_item":
      return indent(
        joinParagraphs(richTextToMarkdown(item.numbered_list_item.rich_text), children),
        "1. ",
      );
    case "to_do":
      return indent(
        joinParagraphs(
          `[${item.to_do.checked ? "x" : " "}] ${richTextToMarkdown(item.to_do.rich_text)}`,
          children,
        ),
        "- ",
      );
    case "quote":
      return indent(joinParagraphs(richTextToMarkdown(item.quote.rich_text), children), "> ", "> ");
    case "callout": {
      const icon = item.callout.icon?.type === "emoji" ? `${item.callout.icon.emoji} ` : "";
      return indent(
        joinParagraphs(icon + richTextToMarkdown(item.callout.rich_text), children),
        "> ",
        "> ",
      );
    }
    case "toggle":
      return joinParagraphs(richTextToMarkdown(item.toggle.rich_text), children);
    case "template":
      return joinParagraphs(richTextToMarkdown(item.template.rich_text), children);
    case "code":
      return md
        .fence(richTextToPlainText(item.code.rich_text), toCodeLanguage(item.code.language))
        .trim();
    case "equation":
      return `$$\n${item.equation.expression}\n$$`;
    case "divider":
      return "---";
    case "image":
      return url ? `![${md.escape(richTextToPlainText(item.image.caption))}](${url})` : "";
    case "video":
      return toMarkdownLink(richTextToPlainText(item.video.caption), url);
    case "audio":
      return toMarkdownLink(richTextToPlainText(item.audio.caption), url);
    case "pdf":
      return toMarkdownLink(richTextToPlainText(item.pdf.caption), url);
    case "file":
      return toMarkdownLink(richTextToPlainText(item.file.caption) || item.file.name, url);
    case "embed":
      return toMarkdownLink(richTextToPlainText(item.embed.caption), url);
    case "bookmark":
      return toMarkdownLink(richTextToPlainText(item.bookmark.caption), item.bookmark.url);
    case "link_preview":
      return toMarkdownLink("", item.link_preview.url);
    case "child_page":
      return joinParagraphs(renderPageLink(item.id) ?? md.escape(item.child_page.title), children);
    case "child_database":
      return joinParagraphs(md.escape(item.child_database.title), children);
    case "link_to_page":
      return (
        (item.link_to_page.type === "page_id" && renderPageLink(item.link_to_page.page_id)) || ""
      );
    case "table": {
      const rows: string[][] = [];
      for (const row of item.children ?? []) {
        if (row.type === "table_row") rows.push(row.table_row.cells.map(richTextToMarkdown));
      }
      if (rows.length === 0) return "";

      // A table of GFM needs a header row, so a table without one gets an empty header.
      return md.table(item.table.has_column_header ? rows : [[], ...rows]).trim();
    }
    case "tab": {
      // Each child paragraph is a tab: its rich text is the label, and its children are the panel.
      const tabs: string[] = [];
      for (const tab of item.children ?? []) {
        if (tab.type !== "paragraph") continue;

        const panel = tab.children ? blocksToMarkdown(tab.children, pages, withBase) : "";
        tabs.push(joinParagraphs(`**${richTextToMarkdown(tab.paragraph.rich_text)}**`, panel));
      }

      return tabs.join("\n\n");
    }
    case "meeting_notes":
      return joinParagraphs(
        item.meeting_notes.title ? richTextToMarkdown(item.meeting_notes.title) : "Meeting notes",
        children,
      );
    case "transcription":
      return joinParagraphs(
        item.transcription.title ? richTextToMarkdown(item.transcription.title) : "Meeting notes",
        children,
      );
    case "column_list":
    case "column":
    case "synced_block":
      return children;
    default:
      // A table of contents, a breadcrumb and an unsupported block have no text.
      return "";
  }
}

type WithBase = (path: string) => string;

/**
 * Writes the blocks as Markdown, for the text of a page that LLMs read. `pages` are the pages of the site by their
 * Notion ID, for the blocks that link to one, and `withBase` gives their URLs the base path, which the links of the
 * rich text and the URLs of the files have from the plugin.
 */
export function blocksToMarkdown(
  blocks: NotionBlock[],
  pages: NotionPageLinks,
  withBase: WithBase,
): string {
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const text = blockToMarkdown(blocks[i]!, pages, withBase);
    if (!text) continue;

    // The items of one list are its lines, with no blank line between them.
    const tight =
      i > 0 &&
      blocks[i - 1]!.type === blocks[i]!.type &&
      /^(bulleted_list_item|numbered_list_item|to_do)$/.test(blocks[i]!.type);
    if (tight && out.length > 0) out[out.length - 1] += `\n${text}`;
    else out.push(text);
  }

  return out.join("\n\n");
}
