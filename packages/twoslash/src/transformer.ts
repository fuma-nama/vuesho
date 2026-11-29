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

/** Modules of a code block resolve as Vite resolves them. */
const defaultCompilerOptions = { moduleResolution: 100 /* "bundler" */ } as const;
/** A block of JSX has the JSX of Vue. */
const jsxCompilerOptions = { jsx: 1 /* "preserve" */, jsxImportSource: "vue" } as const;

/**
 * The transformer that `twoslashPlugin()` gives the highlighter of every page. It shows the types of the code blocks
 * with `twoslash` in their meta.
 */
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

  // Without `throws`, a failed block shows its code with the notations removed, since the twoslasher didn't remove
  // them.
  const onTwoslashError =
    options.onTwoslashError ??
    ((error: unknown, code: string): string => {
      if (throws) throw error;

      const { removeTwoslashNotations } = requireTwoslash<{
        removeTwoslashNotations: (code: string, customTags?: string[]) => string;
      }>("twoslash/fallback");
      return removeTwoslashNotations(code, resolvedOptions.customTags);
    });

  // `_fd_prepare` runs a block before the page renders, to give the languages of its popups, and keeps the outcome of
  // its twoslasher on the meta of the block, which the render receives again, so the render takes it rather than run
  // the block twice, as `fumadocs-twoslash` does. Only the render reports an error.
  let instance: TwoslashShikiFunction | undefined;
  let outcome: Outcome | undefined;
  let preparing = false;
  typesCache?.init?.();

  // A dev server compiles a page again on each edit, so the results of the blocks are kept, the 1,000 used last, and an
  // edit runs TypeScript only for the blocks that changed.
  const results = new Map<string, TwoslashShikiReturn>();
  /** The twoslasher of the transformer: the outcome that `_fd_prepare` kept for the block, or a run of it. */
  const resolveResult = (
    ...[code, lang, options, meta]: Parameters<TwoslashTypesCache["read"]>
  ) => {
    if (!outcome) {
      try {
        // A run of the block, through the results kept and the cache of types, which the render then doesn't read
        // again.
        code = typesCache?.preprocess?.(code, lang, options, meta) ?? code;
        const key = `${lang}\0${code}`;

        let result = results.get(key) ?? typesCache?.read(code, lang, options, meta) ?? undefined;
        if (!result) {
          instance ??= custom;

          if (!instance) {
            // The twoslasher of `twoslash-vue` on the TypeScript it resolves. A block of JSX gets the compiler options
            // of the JSX of Vue, under those of the site.
            const { createTwoslasher } = requireTwoslash<typeof import("twoslash-vue")>();
            const twoslasher = createTwoslasher(resolvedOptions);
            const jsx = {
              compilerOptions: { ...jsxCompilerOptions, ...resolvedOptions.compilerOptions },
            };

            instance = (code, lang) => {
              const run = twoslasher(
                code,
                lang,
                lang === "tsx" || lang === "jsx" ? jsx : undefined,
              );
              // The details of the run that nothing reads are left out.
              return { code: run.code, nodes: run.nodes, meta: { extension: run.meta.extension } };
            };
          }

          result = instance(code, lang, options);
          typesCache?.write(code, result, lang, options, meta);
        }

        // The result kept moves to the end, and the one used least long ago goes past 1,000.
        results.delete(key);
        results.set(key, result);
        if (results.size > 1000) results.delete(results.keys().next().value!);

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
      // The context of Shiki's hooks, with what a block has before it is highlighted: its options, which the
      // highlighter gives its code themes later, and the meta its transformers share. The hook receives no
      // highlighter, so the context has no `codeToHast` and `codeToTokens`.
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

      // The popups of the block need the language of its types and those of the code blocks in their docs.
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

/** What the twoslasher of a block gave: its result or its error. */
type Outcome = { result: TwoslashShikiReturn } | { error: unknown };

/** The meta of a code block, which keeps the outcome of `_fd_prepare` for the render. */
type BlockMeta = { _twoslash?: Outcome };

/**
 * Loads `twoslash-vue`, or a module it depends on, like `twoslash/fallback`, on the first block that needs it, which
 * keeps it out of the start of a site.
 */
function requireTwoslash<T>(specifier = "twoslash-vue"): T {
  const require = createRequire(import.meta.url);
  if (specifier === "twoslash-vue") return require(specifier);

  return createRequire(require.resolve("twoslash-vue"))(specifier);
}
