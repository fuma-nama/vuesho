import {
  buildMarksTree,
  isPortableTextBlock,
  isPortableTextToolkitList,
  isPortableTextToolkitSpan,
  isPortableTextToolkitTextNode,
  nestLists,
  spanToPlainText,
  toPlainText,
  type ToolkitNestedPortableTextSpan,
  type ToolkitPortableTextList,
  type ToolkitTextNode,
} from "@portabletext/toolkit";
import type { ArbitraryTypedObject, PortableTextBlock } from "@portabletext/types";
import { md } from "vuesho/client";
import type { StructuredData, TOCEntry, TOCTitleNode } from "vuesho/config";

export type PortableTextNode = PortableTextBlock | ArbitraryTypedObject;

const HEADING_STYLE = /^h([1-6])$/;

function getHeadingDepth(node: PortableTextNode): number | undefined {
  if (!isPortableTextBlock(node) || node.listItem) return;

  const match = HEADING_STYLE.exec(node.style ?? "");
  return match ? Number(match[1]) : undefined;
}

export function walkNodes(value: unknown, visit: (node: PortableTextNode) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walkNodes(item, visit);
    return;
  }
  if (!value || typeof value !== "object") return;

  const node = value as Record<string, unknown>;
  if (typeof node._type === "string") visit(node as PortableTextNode);
  // The spans of a block are its text, and a reference holds no content, so neither is walked.
  if (isPortableTextBlock(node as PortableTextNode)) return;

  for (const key in node) {
    if (!key.startsWith("_")) walkNodes(node[key], visit);
  }
}

const TITLE_MARKS: Partial<Record<string, "code" | "em" | "strong" | "del">> = {
  code: "code",
  em: "em",
  strong: "strong",
  "strike-through": "del",
};

function toTitleNodes(nodes: readonly unknown[]): TOCTitleNode[] {
  const out: TOCTitleNode[] = [];
  for (const node of nodes) {
    if (isPortableTextToolkitTextNode(node as ToolkitTextNode)) {
      appendTitlePart(out, (node as ToolkitTextNode).text);
      continue;
    }
    if (!isPortableTextToolkitSpan(node as ToolkitNestedPortableTextSpan)) continue;

    const span = node as ToolkitNestedPortableTextSpan;
    const children = toTitleNodes(span.children);
    const type = TITLE_MARKS[span.markType];
    if (type) {
      appendTitlePart(out, { type, children });
    } else {
      for (const child of children) appendTitlePart(out, child);
    }
  }

  return out;
}

function appendTitlePart(title: TOCTitleNode[], part: TOCTitleNode) {
  const last = title.at(-1);
  if (typeof part === "string" && typeof last === "string") title[title.length - 1] = last + part;
  else title.push(part);
}

export function toTableOfContents(body: PortableTextNode[]): TOCEntry[] {
  const out: TOCEntry[] = [];
  for (const node of body) {
    const depth = getHeadingDepth(node);
    if (depth === undefined || !node._key) continue;
    if (!toPlainText(node as PortableTextBlock).trim()) continue;

    const parts = toTitleNodes(buildMarksTree(node as PortableTextBlock));
    const title = parts.every((part) => typeof part === "string") ? parts.join("").trim() : parts;
    out.push({ title, url: `#${node._key}`, depth });
  }

  return out;
}

export function toStructuredData(body: PortableTextNode[]): StructuredData {
  const out: StructuredData = { headings: [], contents: [] };
  let heading: string | undefined;

  for (const node of body) {
    const key = getHeadingDepth(node) === undefined ? undefined : node._key;
    const content = key ? toPlainText(node as PortableTextBlock).trim() : "";
    if (key && content) {
      heading = key;
      out.headings.push({ id: key, content });
      continue;
    }

    walkNodes(node, (child) => {
      if (!isPortableTextBlock(child)) {
        if (child._type === "code" && typeof child.code === "string" && child.code.trim()) {
          out.contents.push({ heading, content: child.code.trim() });
        }
        return;
      }

      const text = toPlainText(child).trim();
      if (text) out.contents.push({ heading, content: text });
    });
  }

  return out;
}

interface ResolvedUrls {
  images: SanityImages;
  links: Record<string, string>;
  withBase: (path: string) => string;
}

function spanToMarkdown(node: unknown, resolved: ResolvedUrls): string {
  if (isPortableTextToolkitTextNode(node as ToolkitTextNode)) {
    const { text } = node as ToolkitTextNode;
    return text === "\n" ? "  \n" : md.escape(text);
  }
  if (!isPortableTextToolkitSpan(node as ToolkitNestedPortableTextSpan)) return "";

  const span = node as ToolkitNestedPortableTextSpan;
  const inner = span.children.map((child) => spanToMarkdown(child, resolved)).join("");
  const def = span.markDef as { _key?: string; href?: unknown } | undefined;
  const href = (def?._key !== undefined ? resolved.links[def._key] : undefined) ?? def?.href;

  switch (span.markType) {
    case "strong":
      return `**${inner}**`;
    case "em":
      return `_${inner}_`;
    case "code":
      return md.code(spanToPlainText(span));
    case "strike-through":
      return `~~${inner}~~`;
    default:
      return typeof href === "string" ? `[${inner}](${resolved.withBase(href)})` : inner;
  }
}

function blockToMarkdown(block: PortableTextBlock, resolved: ResolvedUrls): string {
  const spans = buildMarksTree(block).map((node) => spanToMarkdown(node, resolved));
  return spans.join("");
}

const indent = (text: string, first: string, prefix = " ".repeat(first.length)) => {
  const [head, ...rest] = text.split("\n");
  const lines = [first + head, ...rest.map((line) => (line ? prefix : prefix.trimEnd()) + line)];
  return lines.join("\n");
};

function listToMarkdown(list: ToolkitPortableTextList, resolved: ResolvedUrls): string {
  const items = list.children.map((item, i) => {
    const marker = list.listItem === "number" ? `${i + 1}. ` : "- ";

    const nested: ToolkitPortableTextList[] = [];
    const inline: unknown[] = [];

    for (const child of item.children as unknown[]) {
      if (isPortableTextToolkitList(child as ToolkitPortableTextList)) {
        nested.push(child as ToolkitPortableTextList);
      } else {
        inline.push(child);
      }
    }

    const own = { ...item, children: inline };
    const text = [
      blockToMarkdown(own as PortableTextBlock, resolved),
      ...nested.map((child) => listToMarkdown(child, resolved)),
    ].join("\n");

    return indent(text, marker);
  });

  return items.join("\n");
}

export type SanityImages = Record<string, { src: string; width?: number; height?: number }>;

function nodeToMarkdown(node: unknown, resolved: ResolvedUrls): string {
  if (isPortableTextToolkitList(node as ToolkitPortableTextList)) {
    return listToMarkdown(node as ToolkitPortableTextList, resolved);
  }

  const value = node as Record<string, any>;
  if (isPortableTextBlock(value as PortableTextNode)) {
    const block = value as PortableTextBlock;
    const text = blockToMarkdown(block, resolved);
    const depth = getHeadingDepth(block);
    if (depth !== undefined) return `${"#".repeat(depth)} ${text}`;
    if (block.style === "blockquote") return indent(text, "> ", "> ");

    return text;
  }

  const fieldToMarkdown = (field: unknown) =>
    Array.isArray(field) ? portableTextToMarkdown(field as PortableTextNode[], resolved) : "";
  const joinParagraphs = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

  switch (value._type) {
    case "code":
      return md.fence(typeof value.code === "string" ? value.code : "", value.language).trim();
    case "image": {
      const image = value._key ? resolved.images[value._key] : undefined;
      return image ? `![${md.escape(String(value.alt ?? ""))}](${image.src})` : "";
    }
    case "callout":
      return indent(
        joinParagraphs(fieldToMarkdown(value.title), fieldToMarkdown(value.body)),
        "> ",
        "> ",
      );
    case "card": {
      const title = fieldToMarkdown(value.title);
      const heading = value.url
        ? `[${title || value.url}](${resolved.withBase(value.url)})`
        : title;
      return joinParagraphs(heading, fieldToMarkdown(value.body));
    }
    case "cards":
    case "accordions":
    case "steps":
    case "tabs":
      return joinParagraphs(
        ...(value.items ?? []).map((item: unknown) => nodeToMarkdown(item, resolved)),
      );
    case "tab":
      return joinParagraphs(
        value.title ? `**${md.escape(value.title)}**` : "",
        fieldToMarkdown(value.body),
      );
    case "accordion": {
      const title = fieldToMarkdown(value.title);
      return joinParagraphs(title ? `**${title}**` : "", fieldToMarkdown(value.body));
    }
    case "step":
      return fieldToMarkdown(value.body);
    case "files":
    case "folder":
    case "file": {
      const renderFileTree = (item: Record<string, any>, depth: number): string => {
        const name = `${md.escape(String(item.name ?? ""))}${item._type === "folder" ? "/" : ""}`;
        const children = (item.items ?? []).map((child: Record<string, any>) =>
          renderFileTree(child, depth + 1),
        );
        return [`${"  ".repeat(depth)}- ${name}`, ...children].join("\n");
      };
      if (value._type !== "files") return renderFileTree(value, 0);

      const items = (value.items ?? []).map((item: Record<string, any>) => renderFileTree(item, 0));
      return items.join("\n");
    }
    default:
      return "";
  }
}

export function portableTextToMarkdown(body: PortableTextNode[], resolved: ResolvedUrls): string {
  const nodes = nestLists(body as PortableTextBlock[], "direct");
  const parts = nodes.map((node) => nodeToMarkdown(node, resolved));
  return parts.filter(Boolean).join("\n\n");
}

export function resolveImage(
  ref: string,
  { projectId, dataset }: { projectId?: string; dataset?: string },
): SanityImages[string] | undefined {
  const match = /^image-([\w-]+?)-(\d+)x(\d+)-(\w+)$/.exec(ref);
  if (!match || !projectId || !dataset) return;

  const [, id, width, height, format] = match;
  return {
    src: `https://cdn.sanity.io/images/${projectId}/${dataset}/${id}-${width}x${height}.${format}`,
    width: Number(width),
    height: Number(height),
  };
}
