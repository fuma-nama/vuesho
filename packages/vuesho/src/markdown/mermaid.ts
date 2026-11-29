import type { MarkdownIt } from "markdown-it";
import { createVueElement } from "./vue-elements";

export function mermaid(md: MarkdownIt): void {
  // After the include, so the code blocks of included files are charts too.
  md.core.ruler.push("mermaid", (state) => {
    state.tokens = state.tokens.flatMap((token) => {
      if (token.type !== "fence" || token.info.trim().split(/\s+/)[0] !== "mermaid") return token;

      const chart = token.content.trim();
      // An empty code block stays one, as in Fumadocs.
      if (!chart) return token;

      const markdown = `${token.markup}${token.info}\n${token.content}${token.markup}`;
      return [
        createVueElement(state, "Mermaid", { chart }, 1, token, { markdown }),
        createVueElement(state, "Mermaid", {}, -1, token),
      ];
    });
  });
}
