import { readFileSync } from "node:fs";
import path from "node:path";
import { extractCodeRegion } from "fumadocs-core/mdx-plugins/remark-include";
import type { MarkdownIt, StateCore, Token } from "markdown-it";
import { collectHeadingIds } from "./headings";
import type { Slug } from "./heading-ids";
import { flattenTree, buildTree, type Node } from "./token-tree";
import { diagnoseAt, getLineStart, findOffset, type PageEnv, type Source } from "./env";
import {
  readTag,
  readTagAttributes,
  createVueElement,
  type Attribute,
  type ElementMeta,
} from "./vue-elements";
import { isFlow, readSfcBlock } from "./syntax";
import { camelize } from "../vue-template";

const OWN = ["cwd", "lang", "meta"];
const PROP = /^[A-Za-z_$][\w$-]*$/;

export interface IncludeSite {
  source: Source;
  offset: number;
  blocks: NonNullable<ReturnType<typeof readSfcBlock>>[];
}

/**
 * The first and last line, from 1, that a range takes of a selection of `count` lines, or why it doesn't fit, as
 * VitePress fails on a range out of the file.
 */
function resolveLines({ start, end }: { start: number; end: number }, count: number) {
  if (start >= 1 && start <= count && start <= end) return [start, Math.min(end, count)] as const;
  return `has the lines {${start},${end === Infinity ? "" : end}}, while it selects ${count} lines`;
}

/** The lines that tokens span, from 0, the last one excluded. */
function measureSpan(tokens: readonly Token[]): [number, number] {
  let first = Infinity;
  let last = 0;

  for (const { map } of tokens) {
    if (!map) continue;
    first = Math.min(first, map[0]);
    last = Math.max(last, map[1]);
  }

  return [first === Infinity ? 0 : first, last];
}

/**
 * `<include>` embeds a file, or a section of it, in place. An included file is parsed by the enabled core rules before
 * the include, those of markdown-it and those a plugin adds after `inline`, with `env.file` set to it. Its tokens then
 * take the place of the include's content, and the core rules after it run once over the page, so the table of
 * contents, the ids of headings, search and the Markdown read one page. The include stays as an element around them,
 * which the page renders as a component of its own (`sfc.ts`): its template is the content, its blocks the file's, and
 * its attributes its props.
 */
export function include(md: MarkdownIt, { cwd, slug }: { cwd: string; slug?: Slug }): void {
  function splice(state: StateCore, nodes: Node[], source: Source, chain: string[]): Token[] {
    const env = state.env as PageEnv;

    return flattenTree(nodes, (node) => {
      let found: { specifier: string; attributes: readonly Attribute[] } | undefined;
      const inline = node.children[0]?.token;

      if (node.token.type === "vue_open" && node.token.info === "include") {
        // The content is read as written, so `_` and `*` of a path aren't emphasis.
        let specifier = "";
        for (const item of flattenTree(node.children)) {
          if (item.type === "inline") specifier += item.content;
        }

        found = { specifier: specifier.trim(), attributes: readTagAttributes(node.token)! };
      } else if (
        node.token.type === "paragraph_open" &&
        inline?.children &&
        isFlow(inline.children)
      ) {
        // MDX reads a paragraph of only elements as the element of a tag that closes itself alone, or of a first tag and
        // a last tag that closes it, with the text between them as written.
        const tags = inline.children.filter((child) => readTag(child));
        const open = readTag(tags[0]);
        const close = readTag(tags.at(-1));
        const alone = open?.kind === "self" && tags.length === 1;
        const closed = open?.kind === "open" && close?.kind === "close" && close.name === open.name;

        if (open?.name === "include" && (alone || closed)) {
          const { content } = inline;
          found = {
            specifier: alone
              ? ""
              : content.slice(open.raw.length, content.length - close!.raw.length).trim(),
            attributes: readTagAttributes(tags[0]!)!,
          };
        }
      }

      if (!found) {
        env.sources.set(node.token, source);
        if (node.close) env.sources.set(node.close, source);
        return;
      }

      // A paragraph's closing token has no lines, and an element's has those of its closing tag.
      const lines: [number, number] = [
        node.token.map?.[0] ?? 0,
        (node.close?.map ?? node.token.map)?.[1] ?? 0,
      ];

      const { level } = node.token;
      const { attributes, specifier } = found;
      const offset = findOffset(source, node.token);
      const fail = (message: string) => diagnoseAt(env, source, "E-INCLUDE", offset, message);
      const bounds = /\{(\d*),(\d*)\}$/.exec(specifier);
      const rest = bounds ? specifier.slice(0, bounds.index) : specifier;
      const hash = rest.lastIndexOf("#");
      const parts = {
        file: hash < 0 ? rest : rest.slice(0, hash),
        section: hash < 0 ? undefined : rest.slice(hash + 1),
        lines: bounds && {
          start: bounds[1] ? Number(bounds[1]) : 1,
          end: bounds[2] ? Number(bounds[2]) : Infinity,
        },
      };
      const file = path.resolve(
        attributes.some((item) => item.name === "cwd") ? cwd : path.dirname(source.file),
        parts.file,
      );
      if (chain.includes(file)) {
        fail(
          `\`${specifier}\` includes a file that includes this one: ${[...chain, file].join(" → ")}.`,
        );
        return [];
      }

      let content: string;
      try {
        content = readFileSync(file, "utf8");
      } catch (error) {
        fail(`\`${specifier}\` can't be read: ${(error as Error).message}.`);
        return [];
      }

      env.dependencies.push(file);

      const ext = path.extname(file);
      const lang = attributes.find((item) => item.name === "lang")?.value ?? undefined;
      if (lang || ext !== ".md") {
        const variable = attributes.find((item) => !OWN.includes(item.name));
        if (variable) {
          fail(
            `\`${variable.name}\` of \`<include>\` gives a prop, which only a Markdown file takes, while \`${specifier}\` is code.`,
          );
          return [];
        }

        let value = parts.section
          ? extractCodeRegion(content, parts.section)
          : content.replace(/\r?\n$/, "");

        if (value === undefined) {
          fail(`\`${specifier}\` has no region "${parts.section}".`);
          return [];
        }

        if (parts.lines) {
          const all = value.split("\n");
          const range = resolveLines(parts.lines, all.length);
          if (typeof range === "string") {
            fail(`\`${specifier}\` ${range}.`);
            return [];
          }

          value = all.slice(range[0] - 1, range[1]).join("\n");
        }

        let fence = "```";
        while (value.includes(fence)) fence += "`";

        const info =
          `${lang ?? ext.slice(1)} ${attributes.find((item) => item.name === "meta")?.value ?? ""}`.trim();
        const markdown = `${fence}${info}\n${value}\n${fence}\n`;
        const code = Object.assign(new state.Token("fence", "code", 0), {
          info,
          content: `${value}\n`,
          markup: fence,
          map: [0, markdown.split("\n").length - 1],
          level,
        });

        env.sources.set(code, {
          file,
          text: markdown,
          starts: [],
          embed: { in: source, lines, range: [0, markdown.length] },
        });

        return [code];
      }

      // The environment of the page holds the file's `file` and source while it is parsed.
      const saved = { file: env.file, source: env.source };

      env.file = file;

      let parsed: StateCore;
      let included: Source;
      try {
        parsed = new md.core.State(content, md, env);

        for (const rule of md.core.ruler.getRules("")) {
          if (rule === spliceIncludes) break;
          rule(parsed);
        }

        included = env.source!;
      } finally {
        Object.assign(env, saved);
      }

      // The props the include gives its file, by name as Vue reads it, each as the code of its value where the include
      // is: text, a bound expression, or `true` for a name alone. A repeated name gives its last value.
      const props = new Map<string, string>();

      for (const { name, value } of attributes) {
        if (OWN.includes(name)) continue;
        const bound = /^(?::|v-bind:)(.*)$/.exec(name);
        const prop = bound ? bound[1]! : name;

        if (!PROP.test(prop) || (!bound && /^(?:v-|@|#)/.test(name))) {
          fail(
            `\`${name}\` of \`<include>\` gives no prop: an include gives its file props, like \`framework="Vue"\` or \`:framework="name"\`. For a condition or a loop, put the include in a \`<template>\` with it.`,
          );
          return [];
        }

        let code = "true";
        if (value !== null) code = bound ? `(${value})` : JSON.stringify(value);
        props.set(camelize(prop), code);
      }

      // The file's blocks are those of its component, wherever its content is selected.
      const blocks: IncludeSite["blocks"] = [];
      let tokens: Token[] = [];
      for (const token of parsed.tokens) {
        const block = readSfcBlock(token, included);
        if (block) blocks.push(block);
        else tokens.push(token);
      }

      // The lines of a range count from the first line of the selection.
      let base = 0;

      if (parts.section) {
        // The section is the first in document order of a heading with the id, with what follows it until the next
        // heading, and a `<section id>`, with its content, as `extractSection()` of Fumadocs' `remark-include` finds it.
        // The levels of its tokens start at 0, like those of a whole file.
        const id = parts.section;
        const index = collectHeadingIds(tokens, slug).find((heading) => heading.id === id)?.index;
        const heading = index === undefined ? undefined : tokens[index];
        let section: Node[] | undefined;
        let capturing = false;

        const walk = (nodes: readonly Node[]) => {
          for (const each of nodes) {
            if (section && !capturing) return;

            const { token } = each;

            if (token.type === "heading_open") {
              if (capturing) {
                capturing = false;
              } else if (token === heading) {
                section = [each];
                capturing = true;
              }
            } else if (capturing) {
              section!.push(each);
            } else if (
              token.type === "vue_open" &&
              token.info === "section" &&
              (token.meta as ElementMeta).attributes.some(
                (item) => item.name === "id" && item.value === id,
              )
            ) {
              section = [...each.children];
            } else if (token.type !== "inline") {
              walk(each.children);
            }
          }
        };

        walk(buildTree(tokens));
        if (!section) {
          fail(
            `\`${specifier}\` has no heading with the id "${id}", nor a \`<section id="${id}">\`.`,
          );
          return [];
        }

        tokens = [];

        for (const each of section) {
          for (const token of flattenTree([each])) {
            token.level -= each.token.level;
            tokens.push(token);
          }
        }

        base = measureSpan(tokens)[0];
      }

      if (parts.lines) {
        const range = resolveLines(parts.lines, measureSpan(tokens)[1] - base);
        if (typeof range === "string") {
          fail(`\`${specifier}\` ${range}.`);
          return [];
        }

        // Markdown is parsed into blocks, so a range takes those that start in it.
        const kept: Node[] = [];

        for (const node of buildTree(tokens)) {
          const first = (node.token.map?.[0] ?? base) - base + 1;
          if (first >= range[0] && first <= range[1]) kept.push(node);
        }

        tokens = flattenTree(kept);
      }

      // The Markdown of the page writes the file from its first block, after its frontmatter and the blank lines after
      // it, to its end, and a selection to its last line.
      const [first, last] = measureSpan(tokens);

      included.embed = {
        in: source,
        lines,
        range: [
          tokens.length > 0 ? getLineStart(included, first) : (included.start ?? 0),
          parts.section || parts.lines ? getLineStart(included, last) : included.text.length,
        ],
      };

      included.props = props;

      const open = createVueElement(state, "include", {}, 1, node.token);
      const close = createVueElement(state, "include", {}, -1, node.token);
      const site: IncludeSite = { source: included, offset, blocks };
      (open.meta as { include?: IncludeSite }).include = site;
      (close.meta as { include?: IncludeSite }).include = site;
      // The element has no lines of its own, so the Markdown of the page writes the included file where the include was.
      open.map = null;
      close.map = null;
      open.level = level;
      close.level = level;
      env.sources.set(open, source);
      env.sources.set(close, source);

      for (const token of tokens) token.level += level + 1;
      const inner = splice(state, buildTree(tokens), included, [...chain, file]);
      return [open, ...inner, close];
    });
  }

  function spliceIncludes(state: StateCore) {
    const env = state.env as PageEnv;
    state.tokens = splice(state, buildTree(state.tokens), env.source!, [env.file]);
  }

  // Right after `inline`, so the core rules after it read the included files once, with the page.
  md.core.ruler.after("inline", "vue_include", spliceIncludes);
}
