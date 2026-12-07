import type { Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import markdownIt, { type MarkdownIt, type StateCore, type Token } from "markdown-it";
import { parseFragment } from "parse5";
import type { StructuredData, TOCEntry } from "vuesho/config";
import type { Highlighter } from "vuesho/highlight";
import {
  buildToc,
  extractStructuredData,
  highlightCodeBlocks,
  pageMarkdownSyntax,
  type MarkdownOptions,
} from "vuesho/markdown";

export const uploadUrls = /https:\/\/uploads\.linear\.app\/([^\s"'<>()[\]?#]+)[^\s"'<>()[\]]*/g;
const uploadUrl = new RegExp(`^${uploadUrls.source}$`);

export interface RenderedDocument {
  tree: Root;
  toc: TOCEntry[];
  structuredData: StructuredData;
}

export interface DocumentLink {
  url: string;
  title: string;
}

export interface RenderOptions {
  documents: Map<string, DocumentLink>;
  uploads: Map<string, string>;
  addBasePath: (path: string) => string;
  highlighter: Highlighter | false | undefined;
}

function readText(inline: Token): string {
  let text = "";
  for (const child of inline.children ?? []) {
    if (child.type === "softbreak" || child.type === "hardbreak") text += "\n";
    else if (
      child.type === "text" ||
      child.type === "text_special" ||
      child.type === "code_inline"
    ) {
      text += child.content;
    }
  }

  return text;
}

function collapsibles(md: MarkdownIt): void {
  const createTag = (state: StateCore, name: string, nesting: 1 | -1) => {
    const token = new state.Token(
      `${name.replaceAll("-", "_")}_${nesting === 1 ? "open" : "close"}`,
      name,
      nesting,
    );
    token.block = true;
    return token;
  };

  md.core.ruler.after("inline", "linear_collapsibles", (state) => {
    const tokens: Token[] = [];
    const sections = [{ grouped: false }];
    const closeGroup = (section: { grouped: boolean }) => {
      if (!section.grouped) return;

      tokens.push(createTag(state, "linear-accordions", -1));
      section.grouped = false;
    };

    for (let index = 0; index < state.tokens.length; index++) {
      const token = state.tokens[index]!;
      const section = sections.at(-1)!;
      const inline =
        token.type === "paragraph_open" && token.level === 0 ? state.tokens[index + 1] : undefined;

      if (inline?.content === "+++" && sections.length > 1) {
        closeGroup(section);
        sections.pop();
        tokens.push(createTag(state, "linear-accordion", -1));
        index += 2;
        continue;
      }

      if (inline?.content.startsWith("+++ ")) {
        if (!section.grouped) {
          tokens.push(createTag(state, "linear-accordions", 1));
          section.grouped = true;
        }

        const open = createTag(state, "linear-accordion", 1);
        const title = readText(inline).slice(4);
        open.attrSet("title", title);
        inline.children![0]!.content = inline.children![0]!.content.slice(4);
        open.meta = { title: state.tokens.slice(index, index + 3) };
        tokens.push(open);
        sections.push({ grouped: false });
        index += 2;
        continue;
      }

      if (token.level === 0 && token.nesting !== -1) closeGroup(section);
      tokens.push(token);
    }

    while (sections.length > 0) {
      closeGroup(sections.pop()!);
      if (sections.length > 0) tokens.push(createTag(state, "linear-accordion", -1));
    }

    state.tokens = tokens;
  });
}

export function createMarkdown(plugins: MarkdownOptions["markdownItPlugins"] = []): MarkdownIt {
  const md = markdownIt({ linkify: true }).use(pageMarkdownSyntax).use(collapsibles);
  for (const plugin of plugins) {
    if (Array.isArray(plugin)) md.use(...plugin);
    else md.use(plugin);
  }

  return md;
}

function linkTargets(tokens: Token[], { documents, uploads, addBasePath }: RenderOptions): void {
  for (const token of tokens) {
    const children = token.children ?? [];
    for (const [index, child] of children.entries()) {
      const attr = child.type === "image" ? "src" : child.type === "link_open" ? "href" : undefined;
      const value = attr && child.attrGet(attr);
      if (!attr || typeof value !== "string") continue;

      const upload = uploadUrl.exec(value);
      const file = upload && uploads.get(upload[1]!);
      if (file) {
        // The `a` component of the site adds the base path to a link, and an image has none.
        child.attrSet(attr, attr === "src" ? addBasePath(file) : file);
        continue;
      }

      const url = attr === "href" ? URL.parse(value) : null;
      const [, , type, name] = url?.pathname.split("/") ?? [];
      const target =
        url?.hostname === "linear.app" && type === "document" && name
          ? documents.get(name.slice(name.lastIndexOf("-") + 1))
          : undefined;
      if (!target) continue;

      child.attrSet(attr, target.url + url!.hash);
      const text = children[index + 1];
      if (
        text?.type === "text" &&
        text.content === value &&
        children[index + 2]?.type === "link_close"
      ) {
        text.content = target.title;
      }
    }
  }
}

export async function renderDocument(
  md: MarkdownIt,
  content: string,
  options: RenderOptions,
): Promise<RenderedDocument> {
  const { highlighter } = options;
  const tokens = md.parse(content, {});
  linkTargets(tokens, options);

  const highlight =
    highlighter === false ? null : await highlightCodeBlocks(md, tokens, { highlighter });
  const html = md.renderer.render(tokens, { ...md.options, highlight }, {});

  const searched = tokens.flatMap((token) =>
    token.type === "linear_accordion_open" ? (token.meta as { title: Token[] }).title : [token],
  );

  return {
    tree: fromParse5(parseFragment(html)) as Root,
    toc: buildToc(tokens),
    structuredData: extractStructuredData(searched),
  };
}
