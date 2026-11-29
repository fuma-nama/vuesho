import type { MarkdownIt } from "markdown-it";

/**
 * A plugin of markdown-it for the tests that reads `$…$` as inline math, a token without children whose content is the
 * TeX, as `@mdit/plugin-katex` does. `remarkInlineMath` of `remark.ts` reads it in remark, as
 * remark-math does, so the ids of the same Markdown compare with those of Fumadocs.
 */
export function inlineMath(md: MarkdownIt): void {
  md.inline.ruler.push("math_inline", (state, silent) => {
    const match = /^\$([^$]+)\$/.exec(state.src.slice(state.pos));
    if (!match) return false;
    if (!silent) state.push("math_inline", "", 0).content = match[1]!;
    state.pos += match[0].length;
    return true;
  });
  md.renderer.rules.math_inline = (tokens, i) => md.utils.escapeHtml(tokens[i]!.content);
}
