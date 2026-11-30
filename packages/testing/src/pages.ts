import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  provide,
  type App,
  type Component,
  type VNode,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { onTestFinished } from "vitest";
import { appStateKey } from "../../vuesho/src/app/composables";
import { imageSizesKey, linksKey } from "../../vuesho/src/app/composables";
import { MarkdownError, type MarkdownOptions } from "../../vuesho/src/markdown/compile";
import { createCache } from "../../vuesho/src/site/cache";
import {
  renderMarkdown,
  readRender,
  renderStructuredData,
  type OutputScope,
  type PageModule as CompiledPage,
} from "../../vuesho/src/markdown/outputs-server";
import { contentKey } from "../../vuesho/src/app/outputs";
import { headingIdsKey } from "../../vuesho/src/app/composables";
import { VueshoError } from "../../vuesho/src/site/error";
import { codeTabs, npm } from "../../vuesho/src/markdown/code-tabs";
import { steps } from "../../vuesho/src/markdown/steps";
import { compileComponent } from "../../vuesho/src/markdown/vite/component";
import type { GeneratedComponent } from "../../vuesho/src/markdown/compile";
import { createCompiler } from "../../vuesho/src/markdown/compile";
import { createImageSizeReads } from "../../vuesho/src/markdown/remote-sizes";
import * as components from "./page-components";

// The compiler of the build, for the tests of the packages whose syntax a page writes.
export { MarkdownError, type MarkdownOptions };

// The behavior of a page of Markdown, as a site sees it: the HTML it renders, its table of contents, its search data and
// its Markdown for each value of its props, or its problems, each at its line and column. A page compiles in a folder of
// its own, with the files it includes or imports, or in a folder of fixtures.

// A test in jsdom runs as code of the browser, where Vite rewrites `new URL(path, import.meta.url)` into a URL of its
// server, so the files of the pages are found through `import.meta.dirname`.
/** The components of the pages, a module whose exports render their names, props and slots. */
export const componentsModule = path.join(import.meta.dirname, "page-components.ts");
/** The folder of `public/` of the pages. */
export const publicDir = path.join(import.meta.dirname, "../public");

/** The syntax of Fumadocs that `recommendedPreset()` gives a site, code tabs and `npm`, and steps. */
export const fumadocs: MarkdownOptions = { markdownItPlugins: [codeTabs, npm, steps] };

export interface PageCase {
  source: string;
  /** The params of the page, which are its props. */
  params?: string[];
  /** The values of the props to render the page for. @defaultValue one render without props */
  props?: Record<string, unknown>[];
  /** Other files of the page's folder, by their paths from it. */
  files?: Record<string, string>;
  /** The folder of the page, whose files it reads, in place of a new folder with `files`. */
  dir?: string;
  /**
   * The module of the components of the pages, whose exports are the components a page has by their names.
   * @defaultValue `componentsModule`, whose components render their names
   */
  components?: string;
  options?: MarkdownOptions;
  /** The URLs of the files the page links to, by their keys, as the server resolves them. */
  links?: Record<string, string>;
  /** The sizes of the images of other sites on the page, by URL, as the server read them, or `null` for one it hides. */
  imageSizes?: Record<string, [number, number] | null>;
  /** The texts of the UI of the site, in the language of the page, like the heading of footnotes. */
  translations?: Record<string, string>;
  /** Keeps the HTML of highlighted code in the HTML of the page, which is otherwise the text of the code. */
  highlightedCode?: boolean;
  /** The fields of the page data that the plugins of the site name. */
  pageData?: string[];
  /** Also renders the page in the browser, without the server, in a test whose environment has a DOM. */
  browser?: boolean;
}

export interface PageOutputs {
  toc: unknown;
  structuredData: unknown;
  markdown: string;
  /** The page data that rules give, when they give any. */
  pageData?: Record<string, unknown>;
}

export type PageResult =
  | { problems: string[] }
  | { pages: (PageOutputs & { html: string; browserHtml?: string })[] }
  | { error: string };

/** The components of the pages, by name. */
const loadComponents = async (page: PageCase): Promise<Record<string, Component>> =>
  page.components ? import(/* @vite-ignore */ page.components) : components;

/**
 * Renders the outputs component of a compiled page for its props, as the server does without an app, and reads its
 * render.
 */
async function renderOutputs(mod: CompiledPage, props: Record<string, unknown>, page: PageCase) {
  let content: VNode[] = [];
  const app = createSSRApp(
    defineComponent({
      setup() {
        provide(contentKey, (vnodes) => (content = vnodes));
        return () => h(mod.outputs!, props);
      },
    }),
  );
  provideSite(app, page);
  await renderToString(app);

  return readRender(content, mod.slug);
}

/** The table of contents, search data and Markdown of a compiled page for its props, as the server renders them. */
export async function renderPageOutputs(
  mod: PageModule,
  props: Record<string, unknown> = {},
  page?: PageCase,
) {
  const compiled = mod as CompiledPage;
  const own = page ?? { source: "" };
  const rendered = await renderOutputs(compiled, props, own);
  const scope = createOutputScope(own, props);

  return {
    toc: compiled.toc ?? rendered.toc,
    headingIds: rendered.headingIds,
    structuredData: await renderStructuredData(rendered, scope),
    markdown: await renderMarkdown(rendered, scope),
  };
}

/** What a Markdown form reads of a running site, with the components of the page. */
const createOutputScope = (page: PageCase, props: Record<string, unknown>): OutputScope => ({
  page: { url: "/page", params: props as Record<string, string> },
  runtime: {
    ctx: {} as never,
    components: () => loadComponents(page),
  },
  readData: async () => undefined,
});

const compilers = createCache<ReturnType<typeof createCompiler>>();
/** The reads of the sizes of images of other sites, which the compiles of the pages start, as in development. */
export const imageSizeReads = createImageSizeReads({ keepFailed: false });
let count = 0;

/** Gives an app what a page reads of the site, as the server and the browser give it, with the ids of its headings. */
function provideSite(app: App, page: PageCase, headingIds?: Record<string, string[]>) {
  // Footnotes read the texts of the UI from the site, links to files and images of other sites what the server
  // resolved, and other links the shown page, which is none here.
  const { translations, links, imageSizes } = page;
  app.provide(appStateKey, {
    site: { i18n: translations && { translations } },
    shown: { value: undefined },
  } as never);

  if (links) app.provide(linksKey, links);
  if (imageSizes) app.provide(imageSizesKey, imageSizes);
  if (headingIds) app.provide(headingIdsKey, { ids: headingIds, claimed: new Map() });
}

export type PageModule = Record<string, unknown> & { default: Component };

/**
 * Compiles what the build's compiler gave for the page `file` as the plugin compiles a page for the server, or for the
 * browser, and imports the module from a file beside the page, so the relative imports of the page resolve. The
 * component of each include is a file beside the included file, which the page imports in place of its module. The
 * files are removed once imported.
 */
export async function importPage(
  out: {
    component: GeneratedComponent;
    data?: string;
    includes?: readonly { file: string; component: GeneratedComponent }[];
    outputs?: readonly GeneratedComponent[];
  },
  file: string,
  { ssr = true } = {},
): Promise<PageModule> {
  // Tests run in several processes, which may import pages of one folder.
  const run = `${process.pid}-${count++}`;
  const toSiblingFile = (of: string, name: string) =>
    path.join(path.dirname(of), `.${name}-${run}.ts`);

  const includes = (out.includes ?? []).map((include, i) => ({
    ...include,
    module: toSiblingFile(include.file, `include-${i}`),
    outputs: out.outputs?.[i + 1] && {
      component: out.outputs[i + 1]!,
      module: toSiblingFile(include.file, `include-outputs-${i}`),
    },
  }));
  const outputs = out.outputs?.[0] && {
    component: out.outputs[0],
    module: toSiblingFile(file, "outputs"),
  };

  // The file is TypeScript, which the test runner strips as the plugin does. Vite's CSS pipeline compiles the styles,
  // which the module imports.
  const compileModule = (component: GeneratedComponent, filename: string) =>
    compileComponent(component, { filename, id: "page", module: "page.md", ssr, isProd: true })
      .code.replace(/^import (?:(\S+) from )?"[^"]*\?vuesho-style[^"]*";$/gm, (_, name: string) =>
        name ? `const ${name} = {};` : "",
      )
      .replace(
        /^import (\S+) from "[^"]*\?vuesho-include[^"]*&index=(\d+)(&outputs)?";$/gm,
        (_, name: string, index: string, ofOutputs?: string) => {
          const include = includes[Number(index)]!;
          const target = ofOutputs ? include.outputs!.module : include.module;
          return `import ${name} from ${JSON.stringify(target)};`;
        },
      );

  const data = (out.data ?? "").replace(
    /"[^"]*\?vuesho-outputs"/,
    outputs ? JSON.stringify(outputs.module) : '"data:text/javascript,"',
  );

  const module = toSiblingFile(file, "page");
  const written = [module];
  for (const include of includes) {
    writeFileSync(include.module, compileModule(include.component, include.file));
    written.push(include.module);
    if (!include.outputs) continue;

    writeFileSync(include.outputs.module, compileModule(include.outputs.component, include.file));
    written.push(include.outputs.module);
  }
  if (outputs) {
    writeFileSync(outputs.module, compileModule(outputs.component, file));
    written.push(outputs.module);
  }
  writeFileSync(module, compileModule(out.component, file) + data);

  try {
    return await import(/* @vite-ignore */ module);
  } finally {
    for (const each of written) rmSync(each);
  }
}

/**
 * Compiles a page as the build does, giving what the compiler gave, with the file and the folder of the page. A page
 * with problems throws a `MarkdownError`.
 */
export async function compilePage(page: PageCase) {
  // The folder of the page and the path of its file, which is written in a new folder, removed after the test.
  const { source, files = {} } = page;
  let { dir } = page;
  if (dir && Object.keys(files).length > 0) {
    throw new Error(
      "`files` of a page are written in a new folder, which `dir` replaces: give one of them.",
    );
  }
  if (!dir) {
    const folder = mkdtempSync(path.join(tmpdir(), "vuesho-page-"));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      writeFileSync(path.join(folder, name), text);
    }
    writeFileSync(path.join(folder, "page.md"), source);
    dir = folder;
  }
  const file = path.join(dir, "page.md");
  const compiler = compilers([page.options, page.pageData], () =>
    createCompiler(page.options, { pageData: page.pageData, imageSizes: imageSizeReads }),
  );

  const out = await compiler({
    source: page.source,
    filePath: file,
    root: dir,
    display: "page.md",
    components: new Map(
      Object.keys(await loadComponents(page)).map((name) => [
        name,
        { from: page.components ?? componentsModule, export: name },
      ]),
    ),
    data: true,
    publicDir,
    params: page.params,
  });

  return { ...out, file, dir };
}

/** A page compiled as the build compiles it, rendered on the server for each value of its props. */
export async function buildPage(page: PageCase): Promise<PageResult> {
  let out: Awaited<ReturnType<typeof compilePage>>;
  try {
    out = await compilePage(page);
  } catch (error) {
    if (error instanceof MarkdownError) {
      return {
        problems: error.diagnostics.map((item) => `${item.code}@${item.line}:${item.column}`),
      };
    }
    // A problem found when the page renders, like the size of a remote image.
    if (error instanceof VueshoError && error.code !== undefined) {
      return { problems: [`${error.code}@${error.line}:${error.column}`] };
    }
    throw error;
  }

  const { file, dir } = out;
  let mod: PageModule;
  try {
    mod = await importPage(out, file);
  } catch (error) {
    return { error: (error as Error).message.split("\n")[0]!.replace(dir, "") };
  }

  // The compile of the server transformed the AST of each template, so the browser's compile parses them again.
  const dropAst = (component: GeneratedComponent) => ({ ...component, ast: undefined });
  const browser = page.browser
    ? await importPage(
        {
          component: dropAst(out.component),
          includes: out.includes.map((include) => ({
            ...include,
            component: dropAst(include.component),
          })),
        },
        file,
        { ssr: false },
      )
    : undefined;

  const pages = [];
  for (const props of page.props ?? [{}]) {
    const compiled = mod as CompiledPage;
    const rendered = await renderOutputs(compiled, props, page);
    const ids = compiled.toc ? undefined : rendered.headingIds;
    const scope = createOutputScope(page, props);

    // The HTML of the page that the server renders. Comments, and the placeholders of fragments and of a branch that
    // isn't rendered, which hydration doesn't read, are left out, so a test reads what the page shows. Vue writes a
    // style of the template as it is, and one of a VNode without its last semicolon, so a style is written one way.
    const serverApp = createSSRApp(mod.default, props);
    provideSite(serverApp, page, ids);
    let html = (await renderToString(serverApp))
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/ style="([^"]*);"/g, ' style="$1"');
    // The code of a highlighted block is its text unless kept.
    if (!page.highlightedCode) html = toPlainCode(html);

    // The HTML of the page that the browser renders on its own, once what it renders after it mounts has rendered.
    let browserHtml: string | undefined;
    if (browser) {
      const browserApp = createApp(browser.default, props);
      provideSite(browserApp, page, ids);
      const errors: unknown[] = [];
      browserApp.config.errorHandler = (error) => void errors.push(error);

      const root = document.createElement("div");
      browserApp.mount(root);
      await nextTick();
      if (errors[0]) throw errors[0];

      browserHtml = root.innerHTML.replace(/<!--[\s\S]*?-->/g, "");
      if (!page.highlightedCode) browserHtml = toPlainCode(browserHtml);
      browserApp.unmount();
    }

    pages.push({
      html,
      ...(browserHtml !== undefined && { browserHtml }),
      toc: compiled.toc ?? rendered.toc,
      structuredData: await renderStructuredData(rendered, scope),
      markdown: await renderMarkdown(rendered, scope),
      ...(mod.pageData !== undefined && { pageData: mod.pageData as Record<string, unknown> }),
    });
  }

  return { pages };
}

/** HTML with the code of a highlighted block as its text, so a test reads what the page shows. */
const toPlainCode = (html: string) =>
  html.replace(
    /<pre[^>]*>([\s\S]*?)<\/pre>/g,
    (_, inner: string) => `<pre>${inner.replace(/<[^>]+>/g, "")}</pre>`,
  );
