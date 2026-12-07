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

export { MarkdownError, type MarkdownOptions };

// A test in jsdom runs as code of the browser, where Vite rewrites `new URL(path, import.meta.url)` into a URL of its
// server, so the files of the pages are found through `import.meta.dirname`.
export const componentsModule = path.join(import.meta.dirname, "page-components.ts");
export const publicDir = path.join(import.meta.dirname, "../public");

export const fumadocs: MarkdownOptions = { markdownItPlugins: [codeTabs, npm, steps] };

export interface PageCase {
  source: string;
  params?: string[];
  props?: Record<string, unknown>[];
  files?: Record<string, string>;
  dir?: string;
  components?: string;
  options?: MarkdownOptions;
  links?: Record<string, string>;
  imageSizes?: Record<string, [number, number] | null>;
  translations?: Record<string, string>;
  highlightedCode?: boolean;
  pageData?: string[];
  browser?: boolean;
}

export interface PageOutputs {
  toc: unknown;
  structuredData: unknown;
  markdown: string;
  pageData?: Record<string, unknown>;
}

export type PageResult =
  | { problems: string[] }
  | { pages: (PageOutputs & { html: string; browserHtml?: string })[] }
  | { error: string };

const loadComponents = async (page: PageCase): Promise<Record<string, Component>> =>
  page.components ? import(/* @vite-ignore */ page.components) : components;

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

const createOutputScope = (page: PageCase, props: Record<string, unknown>): OutputScope => ({
  page: { url: "/page", params: props as Record<string, string> },
  runtime: {
    ctx: {} as never,
    components: () => loadComponents(page),
  },
  readData: async () => undefined,
});

const compilers = createCache<ReturnType<typeof createCompiler>>();
export const imageSizeReads = createImageSizeReads({ keepFailed: false });
let count = 0;

function provideSite(app: App, page: PageCase, headingIds?: Record<string, string[]>) {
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

  // The test runner has no CSS pipeline for the styles that the module imports.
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

export async function compilePage(page: PageCase) {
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

    const serverApp = createSSRApp(mod.default, props);
    provideSite(serverApp, page, ids);
    let html = (await renderToString(serverApp))
      .replace(/<!--[\s\S]*?-->/g, "")
      // Vue writes a style of the template as it is, and one of a VNode without its last semicolon.
      .replace(/ style="([^"]*);"/g, ' style="$1"');
    if (!page.highlightedCode) html = toPlainCode(html);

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

const toPlainCode = (html: string) =>
  html.replace(
    /<pre[^>]*>([\s\S]*?)<\/pre>/g,
    (_, inner: string) => `<pre>${inner.replace(/<[^>]+>/g, "")}</pre>`,
  );
