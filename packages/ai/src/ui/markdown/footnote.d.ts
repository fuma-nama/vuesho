// `markdown-it-footnote` has no types of its own, and those of `@types/markdown-it-footnote` are written for the types
// of markdown-it 14.
declare module "markdown-it-footnote" {
  import type { MarkdownIt } from "markdown-it";

  const footnote: (md: MarkdownIt) => void;
  export default footnote;
}
