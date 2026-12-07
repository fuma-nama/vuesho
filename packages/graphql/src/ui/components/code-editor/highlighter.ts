import { getHighlighter } from "vuesho/client";
import type { Highlighter } from "vuesho/highlight";
import type { DynamicCodeblockProps } from "vuesho/ui/components/dynamic-codeblock.core";

const languages = new WeakMap<Highlighter, Map<string, Promise<void>>>();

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
