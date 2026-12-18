// Ported from `packages/twoslash/src/transformer.ts` of Fumadocs. The renderer's options are options of the
// transformer, a page compiled again reads the results of its blocks, and the popups of a block are an element of it.
import type { ElementContent, Text } from "hast";
import type { ShikiTransformer, ThemedToken } from "@shikijs/types";
import { removeNotations, type NodeHover, type TwoslashNode } from "./notations";
import {
  createPopupsElement,
  createRenderer,
  ignoreClass,
  toTypesLang,
  type RendererOptions,
} from "./renderer";
import {
  createTwoslasher,
  defaultCustomTags,
  type Twoslasher,
  type TwoslasherOptions,
  type TwoslashReturn,
} from "./twoslasher";

declare module "@shikijs/types" {
  interface ShikiTransformerContextMeta {
    twoslash?: TwoslashReturn;
  }
}

export interface TwoslashTypesCache {
  /** Reads the result of a code block. */
  read: (code: string, lang: string, options: TwoslasherOptions) => TwoslashReturn | undefined;
  /** Saves the result of a code block. */
  write: (code: string, lang: string, options: TwoslasherOptions, result: TwoslashReturn) => void;
}

export interface TransformerTwoslashOptions extends RendererOptions {
  /**
   * Applies Twoslash only to code blocks with `twoslash` in their meta. Without it, Twoslash applies to every
   * TypeScript, JavaScript, JSON and Vue block, except those with `no-twoslash` in their meta.
   *
   * @defaultValue true
   */
  explicitTrigger?: boolean;
  /** The twoslasher's options, like `compilerOptions`. */
  twoslashOptions?: TwoslasherOptions;
  /**
   * Fails the code block when Twoslash fails on it. Without it, the block shows its code without the notations.
   *
   * @defaultValue true
   */
  throws?: boolean;
  /** Keeps the results of code blocks, like `twoslashFileCache()`. */
  typesCache?: TwoslashTypesCache;
}

const LANGS = new Map([
  ["ts", "ts"],
  ["typescript", "ts"],
  ["tsx", "tsx"],
  ["js", "js"],
  ["javascript", "js"],
  ["jsx", "jsx"],
  ["json", "json"],
  ["vue", "vue"],
]);
const RE_TWOSLASH = /\btwoslash\b/;
const RE_NO_TWOSLASH = /\bno-twoslash\b/;
const RE_INCLUDE_MARKER = /\/\/ @include: (.*)$/gm;
const RE_INCLUDE_META = /include\s+([\w-]+)\b.*/;
const RE_CODE_FENCE = /^[ \t>]*(?:`{3,}|~{3,})[ \t]*([^\s`{]+)/gm;

/** results kept for the pages compiled again, like in `vuesho dev` */
const MAX_RECENT_RESULTS = 1000;

interface PreparedBlock {
  /** the code with includes resolved */
  code: string;
  /** read from the results of earlier compiles or the types cache */
  result?: TwoslashReturn;
  /** the analysis in a batch, see `Twoslasher.prepare` */
  analysis?: PromiseSettledResult<TwoslashReturn>;
}

/** Applies Twoslash to code blocks with `twoslash` in their meta. */
export function transformerTwoslash(options: TransformerTwoslashOptions = {}): ShikiTransformer {
  const { twoslashOptions = {}, explicitTrigger = true, throws = true, typesCache } = options;
  const renderer = createRenderer(options);
  const includes = new Map<string, string>();

  function langOf({ lang, meta }: { lang: string; meta?: { __raw?: unknown } }) {
    const raw = String(meta?.__raw ?? "");
    if (explicitTrigger ? !RE_TWOSLASH.test(raw) : RE_NO_TWOSLASH.test(raw)) return;

    return LANGS.get(lang);
  }

  function fail(error: unknown) {
    if (throws) throw error;
  }

  // created on the first block, as the twoslasher reads the working folder then
  let instance: Twoslasher | undefined;
  const getInstance = () => (instance ??= createTwoslasher(twoslashOptions));

  const recentResults = new Map<string, TwoslashReturn>();
  function remember(key: string, result: TwoslashReturn) {
    // a key set again moves to the end of the map, so the first key is the one used least recently
    recentResults.delete(key);
    recentResults.set(key, result);
    if (recentResults.size > MAX_RECENT_RESULTS) {
      recentResults.delete(recentResults.keys().next().value!);
    }
  }

  function addInclude(name: string, code: string) {
    const lines: string[] = [];
    for (const line of code.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("// - ")) {
        const key = trimmed.slice("// - ".length).split(" ")[0];
        includes.set(`${name}-${key}`, lines.join("\n"));
      } else {
        lines.push(line);
      }
    }
    includes.set(name, lines.join("\n"));
  }

  /** Resolves includes, registers the block for `@include`, and reads the earlier results. */
  function prepare(
    code: string,
    lang: string,
    meta: { __raw?: unknown } | undefined,
  ): PreparedBlock {
    code = code.replaceAll(RE_INCLUDE_MARKER, (_, key: string) => {
      const included = includes.get(key);
      if (included === undefined) {
        throw new Error(
          `Could not find an include with the key: '${key}'.\nThere is: ${Array.from(includes.keys()).join(", ")}.`,
        );
      }
      return included;
    });
    const include = RE_INCLUDE_META.exec(String(meta?.__raw ?? ""))?.[1];
    if (include) addInclude(include, code);
    const result =
      recentResults.get(`${lang}\0${code}`) ?? typesCache?.read(code, lang, twoslashOptions);
    return { code, result };
  }

  return {
    name: "vuesho:twoslash",
    // analyzes the code blocks of pages compiled together in one batch, and resolves the languages of their popups
    _fd_prepare(code, codeOptions) {
      const { meta } = codeOptions;
      const lang = langOf(codeOptions);
      if (!meta || !lang) return;

      let entry: PreparedBlock;
      try {
        entry = prepare(code, lang, meta);
      } catch {
        // reported by `preprocess`
        return;
      }
      // read by `preprocess`, keys starting with `_` aren't rendered
      meta._twoslash = entry;
      const langs = [toTypesLang(lang)];
      if (entry.result) return Promise.resolve(getPopupLanguages(entry.result, langs));

      const instance = getInstance();
      return instance.prepare(entry.code, lang).then(() => {
        try {
          const value = instance(entry.code, lang);
          entry.analysis = { status: "fulfilled", value };
          return getPopupLanguages(value, langs);
        } catch (reason) {
          entry.analysis = { status: "rejected", reason };
        }
      });
    },
    preprocess(code) {
      const lang = langOf(this.options);
      if (!lang) return;

      try {
        const entry =
          (this.options.meta?._twoslash as PreparedBlock | undefined) ??
          prepare(code, lang, this.options.meta);
        let { result } = entry;
        if (!result) {
          if (entry.analysis?.status === "rejected") throw entry.analysis.reason;
          result = entry.analysis?.value ?? getInstance()(entry.code, lang);
          typesCache?.write(entry.code, lang, twoslashOptions, result);
        }
        remember(`${lang}\0${entry.code}`, result);
        this.meta.twoslash = result;
        if (result.extension) this.options.lang = result.extension;
        return result.code;
      } catch (error) {
        fail(error);
        return removeNotations(code, twoslashOptions.customTags ?? defaultCustomTags);
      }
    },
    tokens(tokens) {
      const result = this.meta.twoslash;
      if (!result) return;
      const breakpoints = new Set<number>();
      for (const node of result.nodes) {
        if (node.type === "tag") continue;
        breakpoints.add(node.start).add(node.start + node.length);
      }
      return splitTokens(
        tokens,
        [...breakpoints].sort((a, b) => a - b),
      );
    },
    pre(pre) {
      if (!this.meta.twoslash) return;
      this.addClassToHast(pre, "twoslash lsp");

      const popups = createPopupsElement(this);
      if (popups) pre.children.unshift(popups);
    },
    code(codeEl) {
      const result = this.meta.twoslash;
      if (!result) return;
      const { lines } = this;

      function insertAfterLine(line: number, node: ElementContent) {
        let index: number;
        if (line >= lines.length) {
          index = codeEl.children.length;
        } else {
          index = codeEl.children.indexOf(lines[line]!);
          if (index === -1) {
            fail(new Error(`Cannot find line ${line} in code element`));
            return;
          }
        }
        const after = codeEl.children[index + 1];
        // the line break, moved after the inserted node
        if (after?.type === "text" && after.value === "\n") codeEl.children.splice(index + 1, 1);
        codeEl.children.splice(index + 1, 0, node);
      }

      // positions of the text tokens of each line, collected before any of them is replaced
      const textTokens: [start: number, end: number, token: Text][][] = [];
      for (const lineEl of lines) {
        const tokens: [number, number, Text][] = [];
        let index = 0;
        for (const token of lineEl.children) {
          if (token.type !== "element") continue;
          for (const child of token.children) {
            if (child.type !== "text") continue;
            tokens.push([index, index + child.value.length, child]);
            index += child.value.length;
          }
        }
        textTokens.push(tokens);
      }

      /** The text tokens in the range of the node */
      function locateTextTokens({ line, character, length }: TwoslashNode): Text[] {
        const out: Text[] = [];
        for (const [start, end, token] of textTokens[line] ?? []) {
          const inside =
            length === 0
              ? start < character && character <= end
              : character <= start && end <= character + length && start < end;
          if (inside) out.push(token);
        }
        return out;
      }

      /** Wraps the tokens in the range of the node */
      function wrapTokens(
        { line, character, length }: TwoslashNode,
        wrap: (tokens: ElementContent[]) => ElementContent,
      ) {
        const lineEl = lines[line];
        if (!lineEl) return;
        let index = 0;
        let start = lineEl.children.length;
        let end = 0;
        for (let i = 0; i < lineEl.children.length; i++) {
          if (index >= character && i < start) start = i;
          if (index <= character + length && i > end) end = i;
          index += getTokenString(lineEl.children[i]!).length;
        }
        if (index <= character + length) end = lineEl.children.length;
        const targets = lineEl.children.slice(start, end);
        lineEl.children.splice(start, targets.length, wrap(targets));
      }

      const skipHover = new Set<Text>();
      const hovers: [NodeHover, Text[]][] = [];
      const wraps: (() => void)[] = [];
      for (const node of result.nodes) {
        if (node.type === "tag") {
          insertAfterLine(node.line, renderer.tagLine(node));
          continue;
        }
        const tokens = locateTextTokens(node);
        if (tokens.length === 0 && node.type !== "error") {
          fail(new Error(`Cannot find tokens for node: ${JSON.stringify(node)}`));
          continue;
        }

        switch (node.type) {
          case "hover":
            hovers.push([node, tokens]);
            break;
          case "query": {
            const token = tokens[0]!;
            skipHover.add(token);
            const target = token.value;
            Object.assign(token, renderer.queryToken({ ...token }));
            insertAfterLine(node.line, renderer.queryLine.call(this, node, target));
            break;
          }
          case "completion":
            for (const token of tokens) {
              skipHover.add(token);
              Object.assign(token, renderer.completion(node, { ...token }));
            }
            break;
          case "error":
            for (const token of tokens) skipHover.add(token);
            wraps.push(() => wrapTokens(node, (tokens) => renderer.errorToken(node, tokens)));
            insertAfterLine(node.line, renderer.errorLine(node));
            break;
          case "highlight":
            wraps.push(() => wrapTokens(node, renderer.highlight));
            break;
        }
      }
      // hovers after the other nodes claimed their tokens, wraps after the popups are in place
      for (const [node, tokens] of hovers) {
        for (const token of tokens) {
          if (skipHover.has(token)) continue;
          skipHover.add(token);
          const popup = renderer.hover.call(this, node, { ...token });
          if (popup) Object.assign(token, popup);
        }
      }
      for (const wrap of wraps) wrap();
    },
  };
}

/** The language of the types of the block, and of the code blocks in the docs of popups. */
function getPopupLanguages(result: TwoslashReturn, langs: string[]): string[] {
  const out = new Set(langs);
  for (const node of result.nodes) {
    if (node.type !== "hover" && node.type !== "query") continue;
    let text = node.docs ?? "";
    for (const [, value] of node.tags ?? []) if (value) text += `\n${value}`;
    for (const [, lang] of text.matchAll(RE_CODE_FENCE)) out.add(lang!);
  }
  return Array.from(out);
}

/** The code text of a token, excluding the content of popups */
function getTokenString(token: ElementContent): string {
  if (token.type === "text") return token.value;
  if (token.type !== "element" || String(token.properties.class).includes(ignoreClass)) return "";
  let text = "";
  for (const child of token.children) text += getTokenString(child);
  return text;
}

/** Splits tokens at the sorted offsets, so each Twoslash node covers whole tokens. */
function splitTokens(lines: ThemedToken[][], offsets: number[]): ThemedToken[][] {
  if (offsets.length === 0) return lines;
  let next = 0;
  const out: ThemedToken[][] = [];
  for (const line of lines) {
    const split: ThemedToken[] = [];
    for (const token of line) {
      const end = token.offset + token.content.length;
      while (next < offsets.length && offsets[next]! <= token.offset) next++;
      let start = 0;
      for (; next < offsets.length && offsets[next]! < end; next++) {
        const at = offsets[next]! - token.offset;
        split.push({
          ...token,
          content: token.content.slice(start, at),
          offset: token.offset + start,
        });
        start = at;
      }
      split.push(
        start === 0
          ? token
          : { ...token, content: token.content.slice(start), offset: token.offset + start },
      );
    }
    out.push(split);
  }
  return out;
}
