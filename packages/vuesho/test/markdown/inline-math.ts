import type { MarkdownIt } from "markdown-it";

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
