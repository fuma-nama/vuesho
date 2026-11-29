import path from "node:path";
import type { MarkdownIt } from "markdown-it";
import type { CompilerError, CompilerOptions } from "vue/compiler-sfc";
import type { HighlightOptions } from "../highlight/highlighter";
import { createBlurPlaceholder } from "../image/placeholder";
import { describeValue, VueshoError } from "../site/error";
import { BUILT_IN, isComponent, isDynamic } from "../vue-template";
import { codeBlocks } from "./code";
import { createPageEnv, diagnoseAt, findOffset, toPosition, type Diagnostic } from "./env";
import {
  assignHeadingKeys,
  readHeading,
  headings,
  collectTitleComponents,
  buildToc,
} from "./headings";
import type { Slug } from "./heading-ids";
import { createImageSizeReader, type ImageSizeOptions } from "./images";
import { createImageSizeReads, type ImageSizeReads, type RemoteImage } from "./remote-sizes";
import { include } from "./include";
import {
  generateAppImport,
  applyMarkdownTags,
  OUTPUTS_QUERY,
  createPageCompilerOptions,
  renderRules,
  renderTemplates,
  takeComponent,
  createTemplateError,
  toCode,
  type TemplateAst,
  type Written,
} from "./render";
import { generateComponentCode, readPageSfc, type PageOptions } from "./sfc";
import { createSyntaxParser } from "./syntax";
import { loadTemplateCompiler } from "./vite/component";

// The options of a plugin are `any`: a plugin with typed options doesn't fit `unknown`, and a list can't relate each
// plugin to the options beside it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Plugin = (md: MarkdownIt, ...options: any[]) => void;

/** A plugin of markdown-it, or a list of the plugin and its options. */
export type MarkdownItPlugin = Plugin | [Plugin, ...unknown[]];

/** How the Markdown of pages compiles, in the build and on the server. */
export interface MarkdownOptions {
  /** markdown-it plugins, which add syntax. The tokens they create render as their renderer's HTML. */
  markdownItPlugins?: MarkdownItPlugin[];
  /** The built-in highlighter's code themes, or `highlighter` to create another one. `transformers` apply to both. */
  highlight?: HighlightOptions;
  /** Reads image widths and heights in the build, so images take up their space before they load. @defaultValue {} */
  imageSize?: false | ImageSizeOptions;
  /**
   * `"blur"` gives each image file of a page the build compiles, next to the page or in `public`, a blurred copy that
   * shows until it loads, like `placeholder: "blur"` in `next/image`. The build makes it with sharp, which the site
   * installs.
   */
  imagePlaceholder?: "blur";
  /**
   * A module whose default export gives a heading's ID from its text, as a path from the project root, like
   * `"src/slug.ts"`.
   *
   * @defaultValue GitHub's slugger
   */
  slug?: string;
}

export interface GeneratedComponent {
  scripts: string;
  template: string;
  ast?: TemplateAst;
  props?: readonly string[];
  includedBy?: string;
  exports?: string;
  outputs?: boolean;
}

interface CompileInput extends PageOptions {
  source: string;
  filePath: string;
  /** Whether the module has the outputs, for the server. */
  data: boolean;
  templateOptions?: CompilerOptions;
  publicDir?: string;
  /** The file errors name. */
  display: string;
}

type LocatedDiagnostic = Omit<Diagnostic, "source"> & {
  file: string;
  line: number;
  column: number;
};

export class MarkdownError extends VueshoError {
  constructor(readonly diagnostics: LocatedDiagnostic[]) {
    super(
      diagnostics
        .map((item) => `${item.file}:${item.line}:${item.column}: ${item.message} (${item.code})`)
        .join("\n"),
    );
  }

  findLoc(file: string) {
    const first = this.diagnostics.find((item) => item.file === file);
    return first && { file, line: first.line, column: first.column - 1 };
  }
}

function findNonJson(value: unknown, at: string): { at: string; value: unknown } | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") return Number.isFinite(value) ? undefined : { at, value };
  if (typeof value !== "object") return { at, value };
  if (typeof (value as { toJSON?: unknown }).toJSON === "function")
    return findNonJson((value as { toJSON(): unknown }).toJSON(), at);

  // JSON leaves an undefined field out, and writes an undefined item of a list as `null`.
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      const found = item === undefined ? undefined : findNonJson(item, `${at}[${i}]`);
      if (found) return found;
    }

    return;
  }

  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return { at, value };

  for (const [key, item] of Object.entries(value)) {
    const found = item === undefined ? undefined : findNonJson(item, `${at}.${key}`);
    if (found) return found;
  }
}

/** The images of other sites of a page, each once, with the place of the first, where an error names it. */
function listRemoteImages(templates: readonly { written: Written }[]): RemoteImage[] {
  const remoteImages = new Map<string, RemoteImage>();

  for (const { written } of templates) {
    for (const image of written.remoteImages) {
      if (!remoteImages.has(image.url)) remoteImages.set(image.url, image);
    }
  }

  return [...remoteImages.values()];
}

/** A compiler of pages. One per options, since it holds the parser and the highlighter. */
export function createCompiler(
  options: MarkdownOptions = {},
  {
    slug,
    pageData = [],
    imageSizes = createImageSizeReads({ keepFailed: false }),
  }: {
    slug?: { module: string; slug: Slug };
    pageData?: readonly string[];
    /** The reads of the sizes of images of other sites, which the server module of a page awaits. */
    imageSizes?: ImageSizeReads;
  } = {},
) {
  const pageDataFields = new Set(pageData);
  // The include comes after the plugins whose core rules follow `inline`, like the ids of headings and the footnote
  // tail, so its rule is the first after `inline`, and theirs read the included files with the page.
  const md = createSyntaxParser()
    .use(headings, slug?.slug)
    .use(include, { cwd: process.cwd(), slug: slug?.slug });
  // The renderer's rules go first, since the rule of inline code falls back to the plain one.
  md.use(renderRules);
  const compiler = loadTemplateCompiler();

  const prepareCode = codeBlocks(md, options.highlight);
  const images = createImageSizeReader(
    options.imageSize,
    imageSizes,
    options.imagePlaceholder && createBlurPlaceholder,
  );

  for (const plugin of options.markdownItPlugins ?? []) {
    if (Array.isArray(plugin)) md.use(...plugin);
    else md.use(plugin);
  }

  return async function compile({
    source,
    filePath,
    data,
    templateOptions,
    publicDir,
    display,
    ...page
  }: CompileInput) {
    const env = createPageEnv(filePath);

    const check = () => {
      if (env.diagnostics.length === 0) return;

      const sorted = env.diagnostics.sort((a, b) => {
        if (a.source.file === b.source.file) return a.offset - b.offset;
        return a.source.file === filePath ? -1 : 0;
      });
      throw new MarkdownError(
        sorted.map(({ source, ...item }) => ({
          ...item,
          file: source.file,
          ...toPosition(source, item.offset),
        })),
      );
    };

    const tokens = md.parse(source, env);

    // The page data that rules give, as JSON. A field that no plugin names, or a value that JSON can't hold, is a
    // problem of the page, since the page data would lose it without a word, as `toJson()` fails on one that
    // `transformPage` gives.
    let fine = true;
    const report = (field: string, problem: string) => {
      fine = false;
      const message = `\`${field}\`, which a rule gives the page data in \`env.pageData\`, ${problem}`;
      diagnoseAt(env, env.source!, "E-PAGE-DATA", 0, message);
    };

    for (const [key, value] of Object.entries(env.pageData)) {
      if (value === undefined) continue;

      if (!pageDataFields.has(key)) {
        report(
          key,
          "is a field that no plugin names in `pageData`: name it in the plugin that adds the rule.",
        );
        continue;
      }

      const found = findNonJson(value, key);
      if (found)
        report(
          found.at,
          `is ${describeValue(found.value)}, which JSON can't hold: give it a JSON value.`,
        );
    }

    // A page with a problem fails, so its data isn't written.
    const pageDataJson = fine ? JSON.stringify(env.pageData) : "{}";

    // The problems of the syntax come before the plugins read the wrong tokens they make.
    check();

    const options: PageOptions = page;

    const sfc = readPageSfc(tokens, env, options);
    const { includes, params } = sfc;
    const restoreTags = applyMarkdownTags(tokens, sfc);
    const layout = assignHeadingKeys(tokens);
    // The theme renders the titles of the table of contents with the components they name, as Fumadocs renders them
    // with those of the page module, so the module exports them by the names of their roots. A heading only in the
    // table of contents renders nothing, so its components are taken here, and the template takes the others. A
    // component that `<script setup>` declares isn't one of the module, and renders its content there.
    const tocComponents = new Set<string>();

    for (const token of tokens) {
      const heading = token.type === "heading_open" ? readHeading(token) : undefined;
      if (!heading) continue;
      const source = env.sources.get(token) ?? env.source!;
      const component = sfc.findComponent(source);

      for (const name of collectTitleComponents(heading.title)) {
        if (heading.toc === "only")
          takeComponent(sfc, component, name, source, findOffset(source, token));

        const root = name.split(".")[0]!;
        const { declared, moduleNames } = component.scripts;
        const usable = isComponent(name) && !BUILT_IN.has(root) && !isDynamic(root);
        if (heading.toc === false || !usable) continue;
        // A component of the pages and one of `<script>` are bindings of the module, unlike one of `<script setup>`.
        if (declared.has(root) ? moduleNames.has(root) : sfc.options.components.get(root))
          tocComponents.add(root);
      }
    }

    check();
    await Promise.all([prepareCode(tokens), images(tokens, env, publicDir)]);

    const parts = [sfc.page, ...includes];
    const templates = renderTemplates(md, tokens, sfc, { layout, outputs: false });

    check();

    const parseOptions: CompilerOptions = {
      ...createPageCompilerOptions(templateOptions, compiler.isNativeTag),
      prefixIdentifiers: true,
    };
    const asts = templates.map(({ template }, i) => {
      const errors: CompilerError[] = [];
      const ast = compiler.parse(template, {
        ...parseOptions,
        onError: (error) => void errors.push(error),
      });
      if (errors[0]) throw createTemplateError(parts[i]!.file, errors[0]);

      return ast;
    });

    check();

    // A heading the server didn't render slugs its text in the browser with the site's slug.
    const slugged = slug !== undefined && layout.keyed.size > 0;
    const setup = slugged
      ? [
          `import _md_slug from ${JSON.stringify(slug.module)};`,
          `import { provide as _md_provide } from "vue";`,
          generateAppImport({ headingSlugKey: "_md_headingSlug" }),
          "_md_provide(_md_headingSlug, _md_slug);",
        ]
      : [];

    const { styles, scripts } = generateComponentCode(sfc.page, sfc, templates[0]!.written, {
      setup,
    });
    const includeComponents = includes.map((own, i) => {
      const code = generateComponentCode(own, sfc, templates[i + 1]!.written);
      const component: GeneratedComponent = {
        scripts: code.scripts,
        template: templates[i + 1]!.template,
        ast: asts[i + 1],
        props: [...own.source.props!.keys()],
        includedBy: display,
      };

      return { file: own.file, component, styles: code.styles };
    });

    // A page that declares its own props must include its params in them.
    const pageProps = sfc.page.scripts.ownProps && params.length > 0 ? params : undefined;
    const component: GeneratedComponent = {
      scripts,
      template: templates[0]!.template,
      ast: asts[0],
      props: pageProps,
    };

    if (tocComponents.size > 0) {
      const names = [...tocComponents].join(", ");
      component.exports = `const _md_tocComponents = { ${names} };\nexport { _md_tocComponents as tocComponents };\n`;
    }

    let dataModule: string | undefined;
    let remoteImages: RemoteImage[] = [];
    // For the server, the components of the page's outputs: the page's and each include's, from the same tokens, with
    // their elements as they are, so the render of the page, its tags given to the components of the module, comes
    // first.
    let outputs: GeneratedComponent[] | undefined;

    if (data) {
      const collection = options.module?.split("?")[1];
      const query = collection ? `${collection}&${OUTPUTS_QUERY}` : OUTPUTS_QUERY;
      const outputsModule = `./${path.basename(filePath)}?${query}`;
      const lines = [`export { default as outputs } from ${JSON.stringify(outputsModule)};`];

      if (!layout.dynamic) lines.push(`export const toc = ${toCode(buildToc(tokens))};`);
      if (slugged) lines.push(`export { default as slug } from ${JSON.stringify(slug.module)};`);

      if (pageDataJson !== "{}")
        lines.push(`export const pageData = JSON.parse(${toCode(pageDataJson)});`);

      const links = new Set<string>();
      for (const { written } of templates) for (const link of written.links) links.add(link);

      lines.push(`export const links = ${toCode([...links])};`, "");
      dataModule = lines.join("\n");
      remoteImages = listRemoteImages(templates);

      restoreTags();
      const rendered = renderTemplates(md, tokens, sfc, { layout, outputs: true });

      outputs = parts.map((part, i): GeneratedComponent => {
        const { written, template } = rendered[i]!;
        written.runtime.add("MdRoot");

        const component: GeneratedComponent = {
          scripts: generateComponentCode(part, sfc, written, { outputs: true }).scripts,
          template: `<MdRoot>\n${template}</MdRoot>`,
          outputs: true,
        };

        if (i > 0) {
          component.props = [...part.source.props!.keys()];
          component.includedBy = display;
        } else if (pageProps) component.props = pageProps;

        return component;
      });
    }

    return {
      component,
      data: dataModule,
      /** The images of other sites of the page, whose sizes the server's module of the page holds. */
      remoteImages,
      outputs,
      styles,
      includes: includeComponents,
      dependencies: new Set(env.dependencies),
    };
  };
}

export type MarkdownCompiler = ReturnType<typeof createCompiler>;
