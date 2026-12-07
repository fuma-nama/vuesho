import { createRequire } from "node:module";
import {
  createTransformerFactory,
  type TransformerTwoslashOptions as ShikiTwoslashOptions,
  type TwoslashShikiFunction,
  type TwoslashShikiReturn,
  type TwoslashTypesCache,
} from "@shikijs/twoslash/core";
import type {
  CodeToHastOptions,
  ShikiTransformer,
  ShikiTransformerContextCommon,
} from "@shikijs/types";
import type { CreateTwoslashVueOptions } from "twoslash-vue";
import { createRenderer, createPopupsElement, toTypesLang, type RendererOptions } from "./renderer";

/**
 * The transformer is `createTransformerFactory` of `@shikijs/twoslash`, as `fumadocs-twoslash` used it before it moved
 * to TypeScript 7, with the twoslasher of `twoslash-vue`. The site's TypeScript 6 resolves the types, and a Vue
 * component is one of its languages.
 */

export interface TransformerTwoslashOptions
  extends
    RendererOptions,
    Omit<ShikiTwoslashOptions, "renderer" | "twoslasher" | "twoslashOptions" | "explicitTrigger"> {
  /** The languages the transformer applies to. @defaultValue ['ts', 'tsx', 'js', 'jsx', 'json', 'vue'] */
  langs?: string[];
  /**
   * Applies the transformer only to code blocks with `twoslash` in their meta.
   *
   * @defaultValue true
   */
  explicitTrigger?: boolean | RegExp;
  /** A twoslasher instead of the one from `twoslash-vue`. */
  twoslasher?: TwoslashShikiFunction;
  /** The twoslasher's options, like `compilerOptions` and `vueCompilerOptions`. */
  twoslashOptions?: CreateTwoslashVueOptions;
}

const RE_CODE_FENCE = /^[ \t>]*(?:`{3,}|~{3,})[ \t]*([^\s`{]+)/gm;

const MAX_RECENT_RESULTS = 1000;

const defaultCompilerOptions = { moduleResolution: 100 /* "bundler" */ } as const;
const jsxCompilerOptions = { jsx: 1 /* "preserve" */, jsxImportSource: "vue" } as const;

export function transformerTwoslash(options: TransformerTwoslashOptions = {}): ShikiTransformer {
  const {
    jsdoc,
    completionIcons,
    customTagIcons,
    processHoverInfo,
    processHoverDocs,
    twoslasher: custom,
    twoslashOptions = {},
    throws = true,
    typesCache,
    ...rest
  } = options;
  const resolvedOptions: CreateTwoslashVueOptions = {
    customTags: ["annotate", "log", "warn", "error"],
    ...twoslashOptions,
    compilerOptions: { ...defaultCompilerOptions, ...twoslashOptions.compilerOptions },
  };

  const onTwoslashError =
    options.onTwoslashError ??
    ((error: unknown, code: string): string => {
      if (throws) throw error;

      const { removeTwoslashNotations } = requireTwoslash<{
        removeTwoslashNotations: (code: string, customTags?: string[]) => string;
      }>("twoslash/fallback");
      return removeTwoslashNotations(code, resolvedOptions.customTags);
    });

  // `_fd_prepare` keeps the outcome of a block on its meta, which the render receives again, so the block doesn't run
  // twice, as in `fumadocs-twoslash`. Only the render reports an error.
  let instance: TwoslashShikiFunction | undefined;
  let outcome: Outcome | undefined;
  let preparing = false;
  typesCache?.init?.();

  const recentResults = new Map<string, TwoslashShikiReturn>();
  const rememberResult = (key: string, result: TwoslashShikiReturn) => {
    // A key set again moves to the end of the map, so the first key is the one used least recently.
    recentResults.delete(key);
    recentResults.set(key, result);
    if (recentResults.size > MAX_RECENT_RESULTS) {
      recentResults.delete(recentResults.keys().next().value!);
    }
  };

  const createVueTwoslasher = (): TwoslashShikiFunction => {
    const { createTwoslasher } = requireTwoslash<typeof import("twoslash-vue")>();
    const twoslasher = createTwoslasher(resolvedOptions);
    const jsx = {
      compilerOptions: { ...jsxCompilerOptions, ...resolvedOptions.compilerOptions },
    };

    return (code, lang) => {
      const run = twoslasher(code, lang, lang === "tsx" || lang === "jsx" ? jsx : undefined);
      return { code: run.code, nodes: run.nodes, meta: { extension: run.meta.extension } };
    };
  };
  const resolveResult = (
    ...[code, lang, options, meta]: Parameters<TwoslashTypesCache["read"]>
  ) => {
    if (!outcome) {
      try {
        code = typesCache?.preprocess?.(code, lang, options, meta) ?? code;
        const key = `${lang}\0${code}`;

        let result =
          recentResults.get(key) ?? typesCache?.read(code, lang, options, meta) ?? undefined;
        if (!result) {
          instance ??= custom ?? createVueTwoslasher();
          result = instance(code, lang, options);
          typesCache?.write(code, result, lang, options, meta);
        }

        rememberResult(key, result);

        outcome = { result };
      } catch (error) {
        outcome = { error };
      }
    }

    if ("error" in outcome) throw outcome.error;
    return outcome.result;
  };

  const transformer = createTransformerFactory(resolveResult)({
    langs: ["ts", "tsx", "js", "jsx", "json", "vue"],
    langAlias: { typescript: "ts", javascript: "js", json5: "json", yml: "yaml" },
    explicitTrigger: true,
    ...rest,
    twoslashOptions: resolvedOptions,
    renderer: createRenderer({
      jsdoc,
      completionIcons,
      customTagIcons,
      processHoverInfo,
      processHoverDocs,
    }),
    throws,
    onTwoslashError: (error, code, lang, codeOptions) =>
      preparing ? undefined : onTwoslashError(error, code, lang, codeOptions),
  });

  return {
    ...transformer,
    name: "vuesho:twoslash",
    _fd_prepare(code, codeOptions) {
      // The hook receives no highlighter, so the context of Shiki's hooks has no `codeToHast` and `codeToTokens`.
      const context: Omit<ShikiTransformerContextCommon, "codeToHast" | "codeToTokens"> = {
        meta: {},
        options: { ...codeOptions } as CodeToHastOptions,
      };

      outcome = undefined;
      preparing = true;
      try {
        transformer.preprocess?.call(
          context as ShikiTransformerContextCommon,
          code,
          context.options,
        );
      } finally {
        preparing = false;
      }

      if (outcome) (codeOptions.meta as BlockMeta)._twoslash = outcome;
      outcome = undefined;

      const result = context.meta.twoslash;
      if (!result) return;

      const langs = new Set([toTypesLang(context.options.lang)]);
      for (const node of result.nodes) {
        if (node.type !== "hover" && node.type !== "query") continue;

        let text = node.docs ?? "";
        for (const [, value] of node.tags ?? []) {
          if (value) text += `\n${value}`;
        }
        for (const [, lang] of text.matchAll(RE_CODE_FENCE)) langs.add(lang!);
      }

      return Promise.resolve(Array.from(langs));
    },
    preprocess(code, codeOptions) {
      outcome = (codeOptions.meta as BlockMeta | undefined)?._twoslash;
      try {
        return transformer.preprocess?.call(this, code, codeOptions);
      } finally {
        outcome = undefined;
      }
    },
    pre(pre) {
      transformer.pre?.call(this, pre);

      const popups = createPopupsElement(this);
      if (popups) pre.children.unshift(popups);
    },
  };
}

type Outcome = { result: TwoslashShikiReturn } | { error: unknown };

type BlockMeta = { _twoslash?: Outcome };

// A module that `twoslash-vue` depends on, like `twoslash/fallback`, resolves from it.
function requireTwoslash<T>(specifier = "twoslash-vue"): T {
  const require = createRequire(import.meta.url);
  if (specifier === "twoslash-vue") return require(specifier);

  return createRequire(require.resolve("twoslash-vue"))(specifier);
}
