// The plugin ships no types of its own.
declare module "markdown-it-container" {
  import type { MarkdownIt } from "markdown-it";

  const container: (
    md: MarkdownIt,
    name: string,
    options?: { validate?: (params: string, markup: string) => boolean },
  ) => void;
  export default container;
}
