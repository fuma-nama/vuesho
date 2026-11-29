import {
  rehypeCodeDefaultOptions,
  transformerIcon,
} from "fumadocs-core/mdx-plugins/rehype-code.core";
import type { Element, ElementContent, Root } from "hast";
import type { MarkdownIt, Token } from "markdown-it";
import {
  toAttributeEntries,
  formatAttributes,
  createHighlighter,
  resolveSchema,
  toHtml,
  type HighlightCodeOptions,
  type HighlightOptions,
} from "../highlight/highlighter";
import { getErrorMessage } from "../site/error";
import type { RenderEnv } from "./render";
import { readContentLine } from "./env";
import { escapeAttribute } from "entities/escape";
import { propertyName, type Schema } from "../ui/hast";
import { isComponent, isVoid } from "../vue-template";

const hasComponent = (node: ElementContent): boolean =>
  node.type === "element" && (isComponent(node.tagName) || node.children.some(hasComponent));

/**
 * The HTML of a part without components is a constant that `v-html` sets, so whitespace and `{{` stay as they are.
 * Around an element a transformer names as a component, like a popup of a type, the code is template, and its text a
 * string that Vue renders.
 */
function toCodeTemplate(node: ElementContent, env: RenderEnv, parent?: Schema): string {
  if (node.type === "text") return `{{ ${env.toLiteral(node.value)} }}`;
  if (node.type !== "element") return "";

  const component = isComponent(node.tagName);
  const schema = resolveSchema(node.tagName, parent);

  if (!component && !node.children.some(hasComponent)) {
    const attrs = formatAttributes(node.properties, schema);
    if (isVoid(node.tagName)) return `<${node.tagName}${attrs} />`;

    if (node.children.every((child) => child.type === "text")) {
      const text = node.children.map((child) => toCodeTemplate(child, env, schema)).join("");
      return `<${node.tagName}${attrs}>${text}</${node.tagName}>`;
    }

    const html = env.hoist(toHtml(node.children, schema));
    return `<${node.tagName}${attrs} v-html="${html}"></${node.tagName}>`;
  }

  let attrs = "";

  for (const [key, value] of Object.entries(node.properties)) {
    if (component && Array.isArray(value)) {
      const items = value.map((item) => env.hoist(String(item))).join(", ");
      attrs += ` :${propertyName(schema, key)}="[${items}]"`;
    } else {
      attrs += formatAttributes({ [key]: value }, schema);
    }
  }

  const children = node.children.map((child) => toCodeTemplate(child, env, schema)).join("");
  return `<${node.tagName}${attrs}>${children}</${node.tagName}>`;
}

export const parseInfo = (info: string) => {
  const match = /^(\S*)\s*([\s\S]*)$/.exec(info.trim())!;
  return { lang: match[1] ?? "", meta: match[2] ?? "" };
};

interface Block {
  code: string;
  options: HighlightCodeOptions;
  line: number;
  error?: unknown;
}

/** `` `code{:lang}` ``, as the `tailing-curly-colon` parser of Fumadocs reads it (`rehype-code/parsers.ts`). */
const INLINE_LANG = /^(.+)\{:([\w-]+)\}$/;

export function inlineCodeLanguage(md: MarkdownIt): void {
  // It runs before the include, so it reads the inline code of each included file too.
  md.core.ruler.after("inline", "vue_inline_code", ({ tokens }) => {
    for (const token of tokens) {
      for (const child of token.children ?? []) {
        const match =
          child.type === "code_inline" && !child.info ? INLINE_LANG.exec(child.content) : null;
        if (!match) continue;
        child.content = match[1]!;
        child.info = match[2]!;
      }
    }
  });
}

/**
 * Rendering is synchronous, so `prepare` runs first: it calls the `_fd_prepare` hooks of the transformers, then loads
 * every language the page and the hooks need.
 */
export function codeBlocks(md: MarkdownIt, options: HighlightOptions = {}) {
  const { transformers: notations = [], parseMetaString } = rehypeCodeDefaultOptions();
  const transformers = [...notations, ...(options.transformers ?? []), transformerIcon()];
  const highlighter = createHighlighter(options, transformers);
  const blocks = new WeakMap<Token, Block>();
  const toBlock = (token: Token, position?: number): Block => {
    const { lang, meta } = parseInfo(token.info);

    return {
      code: token.content.replace(/\n$/, ""),
      options: {
        lang: lang || "plaintext",
        structure: "classic",
        meta: {
          __raw: meta,
          ...parseMetaString?.(meta, undefined as never, undefined as never),
          _position: position,
        },
      },
      line: token.map?.[0] ?? 0,
    };
  };

  inlineCodeLanguage(md);

  const highlight = (block: Block, env: unknown, code: string, what: string) => {
    try {
      if (block.error !== undefined) throw block.error;
      return highlighter.codeToHast(block.code, block.options) as Root;
    } catch (error) {
      (env as RenderEnv).fail(
        block.line,
        code,
        `${what} fails to highlight: ${getErrorMessage(error)}`,
      );
    }
  };

  md.renderer.rules.fence = (tokens, i, _, env) => {
    const own = env as RenderEnv;

    // The outputs read the code and the info of the block, which the Markdown writes as a fence.
    if (own.outputs) {
      const token = tokens[i]!;
      const code = own.hoist(token.content.replace(/\n$/, ""));
      // A rule that moves a part of the info to an element, like the tab of code tabs, keeps the info as written.
      const info = (token.meta as { info?: string } | null)?.info ?? token.info;

      return `<pre data-info="${escapeAttribute(info.trim())}">{{ ${code} }}</pre>\n`;
    }

    const block = blocks.get(tokens[i]!) ?? toBlock(tokens[i]!);
    const root = highlight(block, env, "E-CODE-BLOCK", "The code block");
    const pre = root?.children.find((child): child is Element => child.type === "element");
    if (!pre) return "";

    const name = own.toTag("pre");
    const inner = pre.children.map((node) => toCodeTemplate(node, own)).join("");

    // The attributes of a code block repeat on the blocks of a page, like the icon of a language, so each value is a
    // constant of the page, which it holds once: on the Vitest docs, the icons were a fifth of the code of the pages.
    let attributes = "";

    for (const [key, value] of toAttributeEntries(pre.properties)) {
      attributes += value === true ? ` ${key}` : ` :${key}="${own.hoist(value)}"`;
    }

    return `<${name}${attributes}>${inner}</${name}>\n`;
  };

  md.renderer.rules.code_block = md.renderer.rules.fence;

  const plain = md.renderer.rules.code_inline!;

  md.renderer.rules.code_inline = (tokens, i, options, env, self) => {
    const block = blocks.get(tokens[i]!);
    if (!block || (env as RenderEnv).outputs) return plain(tokens, i, options, env, self);

    const root = highlight(block, env, "E-INLINE-CODE", "The inline code");
    if (!root) return "";

    // The HTML that Fumadocs' `rehype-code` writes for inline code (`onNode` in `rehype-code.core.ts`).
    const name = (env as RenderEnv).toTag("code");
    const inner = (root.children as ElementContent[]).map((node) =>
      toCodeTemplate(node, env as RenderEnv),
    );

    return `<${name} class="shiki">${inner.join("")}</${name}>`;
  };

  return async function prepare(tokens: Token[]): Promise<void> {
    const list: Block[] = [];
    const langs = new Set<string>();
    const add = (token: Token, block: Block) => {
      blocks.set(token, block);
      list.push(block);
      langs.add(block.options.lang);
    };

    let position = 0;
    let line = 0;

    for (const token of tokens) {
      line = readContentLine(token) ?? line;

      if (token.type === "fence" || token.type === "code_block") {
        add(token, toBlock(token, position++));
      }

      for (const child of token.children ?? []) {
        if (child.type !== "code_inline" || !child.info) continue;

        add(child, {
          code: child.content,
          options: { lang: child.info, structure: "inline", meta: { __raw: "" } },
          line,
        });
      }
    }
    if (list.length === 0) return;

    // The hooks start in the order of the code blocks, as their protocol requires. A block reports the first failure of
    // its hooks when it renders.
    const tasks: Promise<void>[] = [];

    for (const block of list) {
      for (const transformer of transformers) {
        const task = (async () => {
          const more = (await transformer._fd_prepare?.(block.code, block.options)) ?? [];
          for (const lang of more) langs.add(lang);
        })().catch((error: unknown) => {
          block.error ??= error;
        });
        tasks.push(task);
      }
    }

    await Promise.all(tasks);
    await highlighter.loadLanguage?.(...langs).catch((error: unknown) => {
      list[0]!.error ??= new Error(
        `the languages of the code blocks (${[...langs].join(", ")}) fail to load: ${getErrorMessage(error)}`,
        { cause: error },
      );
    });
  };
}
