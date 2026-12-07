import type { MarkdownIt } from "markdown-it";
import { createVueElement } from "./vue-elements";

export function mermaid(md: MarkdownIt): void {
  md.core.ruler.push("mermaid", (state) => {
    state.tokens = state.tokens.flatMap((token) => {
      if (token.type !== "fence" || token.info.trim().split(/\s+/)[0] !== "mermaid") return token;

      const chart = token.content.trim();
      if (!chart) return token;

      const markdown = `${token.markup}${token.info}\n${token.content}${token.markup}`;
      return [
        createVueElement(state, "Mermaid", { chart }, 1, token, { markdown }),
        createVueElement(state, "Mermaid", {}, -1, token),
      ];
    });
  });
}
