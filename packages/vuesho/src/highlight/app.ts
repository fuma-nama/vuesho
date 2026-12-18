// An ambient declaration can't be imported.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../vite/virtual.d.ts" />
import type { Highlighter } from "./highlighter";

let instance: Promise<Highlighter> | undefined;

/**
 * The highlighter of code that the app highlights as it renders, like that of `DynamicCodeBlock`: the built-in one,
 * with the themes and languages of `markdown.highlight` of the config. It is loaded when it is first needed, and
 * created once, so a page that highlights nothing loads none of it.
 */
export function getHighlighter(): Promise<Highlighter> {
  if (instance) return instance;

  const created = Promise.all([
    import("./highlighter"),
    import("virtual:vuesho/highlight-options"),
  ]).then(([highlighter, options]) => highlighter.createHighlights(options.default));

  created.catch(() => {
    if (instance === created) instance = undefined;
  });

  instance = created;
  return created;
}
