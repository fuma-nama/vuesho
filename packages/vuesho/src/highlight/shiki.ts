/**
 * `shiki` is an optional peer, which only a site that imports this entry installs.
 *
 * @module
 */
import {
  createShikiFactory,
  createShikiHighlighter as create,
} from "fumadocs-core/highlight/shiki";
import type {
  BundledLanguage,
  BundledTheme,
  CodeOptionsMeta,
  CodeOptionsThemes,
  CodeToHastOptionsCommon,
  HighlighterCore,
} from "shiki";
// The type is that of the entry `vuesho/highlight`, since its module would bring the compiler into this build, which the
// declarations of a relative import follow.
import type { Highlighter } from "vuesho/highlight";

// Declared here rather than taken from Fumadocs, whose declarations bring the types of ESTree with their augmentations.
// The omit is distributive, since the code themes are a union of `theme` and `themes`.
type Options<
  T = CodeToHastOptionsCommon<BundledLanguage> &
    CodeOptionsMeta &
    CodeOptionsThemes<BundledTheme> & { fallbackLanguage?: BundledLanguage | (string & {}) },
> = T extends unknown ? Partial<Omit<T, "lang">> : never;

interface ShikiHighlighter extends Highlighter {
  loadLanguage: (...langs: string[]) => Promise<void>;
  override: (options: Options) => ShikiHighlighter;
}

/**
 * Creates a highlighter on Shiki, like `createShikiHighlighter` of Fumadocs, from a Shiki instance or a function that
 * creates one when a language is first needed. `options` are those of Shiki's `codeToHast()`.
 */
export function createShikiHighlighter(
  shiki: HighlighterCore | (() => HighlighterCore | PromiseLike<HighlighterCore>),
  options: Options = {},
): ShikiHighlighter {
  // Fumadocs calls the function for each language it loads, so the factory creates the instance once, or again after a
  // creation that failed.
  const factory =
    typeof shiki === "function" ? createShikiFactory({ init: async () => shiki() }) : undefined;

  const themes =
    "theme" in options || "themes" in options
      ? {}
      : { themes: { light: "github-light", dark: "github-dark" } };

  return create(factory ? () => factory.getOrInit() : (shiki as HighlighterCore), {
    defaultColor: false,
    ...themes,
    ...options,
  } as never);
}
