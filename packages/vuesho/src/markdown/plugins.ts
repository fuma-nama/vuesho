import type { AppShape, MarkdownExtension, Plugin } from "../site/plugin";
import type { NpmOptions } from "./code-tabs";
import type { MarkdownOptions } from "./compile";

// Each plugin of syntax loads its rules when the first page compiles, so the config of a site, which every server
// loads, doesn't load markdown-it.

/**
 * Renders a code block of the language `mermaid` as `<Mermaid chart="…" />`, a component of the site's components
 * module. The Markdown of the page keeps the code block.
 */
export function mermaidPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "mermaid",
    markdown: async () => ({ markdownItPlugins: [(await import("./mermaid")).mermaid] }),
  };
}

/**
 * Renders the containers of VitePress, `::: tip Title`, the directives of Fumadocs, `:::warning[Title]`, and GitHub's
 * alerts, `> [!NOTE]`, as `<Callout>` of the site's components module, and `::: details Title` as `<details>`.
 */
export function admonitionsPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "admonitions",
    markdown: async () => ({ markdownItPlugins: [(await import("./admonitions")).admonitions] }),
  };
}

/**
 * Renders a code block of the language `files` as a tree of `Files`, `Folder` and `File` of the site's components
 * module, and `<auto-files dir pattern>` as the tree of the files its patterns find in the folder `dir`, after
 * `remarkMdxFiles` of Fumadocs.
 */
export function filesPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "files",
    markdown: async () => ({ markdownItPlugins: [(await import("./files")).files] }),
  };
}

/**
 * Groups consecutive code blocks with a `tab` into tabs, and the code blocks inside `<CodeBlockTabs>` or `<Tabs>` into
 * its tabs, as `remarkCodeTab` of Fumadocs.
 */
export function codeTabsPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "code-tabs",
    markdown: async () => ({ markdownItPlugins: [(await import("./code-tabs")).codeTabs] }),
  };
}

/**
 * Writes a code block of the language `npm` or `package-install` as tabs of the command for each package manager, as
 * `remarkNpm` of Fumadocs.
 */
export function npmPlugin<C extends AppShape>(options?: NpmOptions): Plugin<C> {
  return {
    name: "npm",
    markdown: async () => ({ markdownItPlugins: [[(await import("./code-tabs")).npm, options]] }),
  };
}

/**
 * Writes consecutive headings that end with `[step]` or start with a number, like `1. Install`, as `<Steps>`, each
 * `<Step>` a heading with its content.
 */
export function stepsPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "steps",
    markdown: async () => ({ markdownItPlugins: [(await import("./steps")).steps] }),
  };
}

export type JoinedExtension = Required<MarkdownExtension> & {
  highlight: Required<MarkdownExtension["highlight"] & {}>;
};

export function joinExtensions(each: readonly (MarkdownExtension | undefined)[]): JoinedExtension {
  const joined: JoinedExtension = { markdownItPlugins: [], highlight: { transformers: [] } };

  for (const extension of each) {
    joined.markdownItPlugins.push(...(extension?.markdownItPlugins ?? []));
    joined.highlight.transformers.push(...(extension?.highlight?.transformers ?? []));
  }

  return joined;
}

export function mergeExtensions(
  extension: JoinedExtension,
  own: MarkdownOptions | undefined,
): MarkdownOptions | undefined {
  const { markdownItPlugins, highlight } = extension;
  if (markdownItPlugins.length === 0 && highlight.transformers.length === 0) return own;

  return {
    ...own,
    markdownItPlugins: [...markdownItPlugins, ...(own?.markdownItPlugins ?? [])],
    highlight: {
      ...own?.highlight,
      transformers: [...highlight.transformers, ...(own?.highlight?.transformers ?? [])],
    } as MarkdownOptions["highlight"],
  };
}
