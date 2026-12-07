import type { Highlighter } from "vuesho/highlight";

export function createHighlighter(
  highlighter: Highlighter | (() => Highlighter | PromiseLike<Highlighter>),
): Highlighter {
  if (typeof highlighter !== "function") return highlighter;
  const factory = highlighter;
  let creating: Promise<Highlighter> | undefined;
  let resolved: Highlighter | undefined;

  return {
    async loadLanguage(...langs) {
      if (!creating) {
        const created = (creating = Promise.resolve(factory()));
        created.catch(() => {
          if (creating === created) creating = undefined;
        });
      }
      const instance = await creating;
      await instance.loadLanguage?.(...langs);
      resolved = instance;
    },
    codeToHast(code, codeOptions) {
      if (!resolved) throw new Error("[Fumadocs] load the language before highlighting");
      return resolved.codeToHast(code, codeOptions);
    },
  };
}
