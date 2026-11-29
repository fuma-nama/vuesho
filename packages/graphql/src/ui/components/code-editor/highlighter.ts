import { getHighlighter } from "vuesho/client";
import type { Highlighter } from "vuesho/highlight";
import type { DynamicCodeblockProps } from "vuesho/ui/components/dynamic-codeblock.core";

const languages = new WeakMap<Highlighter, Map<string, Promise<void>>>();

/**
 * Loads the highlighter of a page and a language of it, once each. The source suspends the editor on the same load,
 * which keystrokes don't repeat once the language has loaded.
 */
export async function loadHighlighter(
  highlighter: DynamicCodeblockProps["highlighter"] | undefined,
  lang: string,
): Promise<Highlighter> {
  const instance = await (typeof highlighter === "function"
    ? highlighter()
    : (highlighter ?? getHighlighter()));
  if (!instance.loadLanguage) return instance;

  let loading = languages.get(instance);
  if (!loading) languages.set(instance, (loading = new Map()));
  let promise = loading.get(lang);
  if (!promise) {
    const created = instance.loadLanguage(lang);
    loading.set(lang, (promise = created));
    created.catch(() => loading.delete(lang));
  }
  await promise;
  return instance;
}
