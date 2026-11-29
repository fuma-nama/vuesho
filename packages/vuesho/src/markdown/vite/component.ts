import * as compiler from "vue/compiler-sfc";
import type { CompilerError, CompilerOptions } from "vue/compiler-sfc";
import type { GeneratedComponent } from "../compile";
import { VueshoError } from "../../site/error";
import {
  INCLUDE_QUERY_FILTER,
  OUTPUTS_QUERY_FILTER,
  createPageCompilerOptions,
  readIncludeQuery,
  readStyleQuery,
  STYLE_QUERY_FILTER,
  createTemplateError,
} from "../render";
import { createHash } from "node:crypto";
import path from "node:path";
import { normalizePath, type DevEnvironment, type Environment, type Plugin } from "vite";
import { compileStyleAsync } from "vue/compiler-sfc";
import { toDevUrl, toRootId } from "../../vite/state";
import { VAPOR_IMPORT } from "../../vite/vapor";
import { formatCollectionQuery, readModuleId } from "../../content/module-id";
import { createRequire } from "node:module";

let siteCompiler:
  | { parse: typeof import("@vue/compiler-dom").parse; isNativeTag: (tag: string) => boolean }
  | undefined;

/** The template compiler of the site's own `vue`, so the AST matches the compiler that compiles the page. */
export function loadTemplateCompiler() {
  if (siteCompiler) return siteCompiler;
  const vue = createRequire(import.meta.resolve("vue/package.json"));
  const dom = createRequire(vue.resolve("@vue/compiler-sfc"))(
    "@vue/compiler-dom",
  ) as typeof import("@vue/compiler-dom");

  siteCompiler = { parse: dom.parse, isNativeTag: dom.parserOptions.isNativeTag! };
  return siteCompiler;
}

interface CompileComponentOptions {
  filename: string;
  id: string;
  module: string;
  ssr: boolean;
  isProd: boolean;
  compilerOptions?: CompilerOptions;
}

/**
 * Compiles a generated component to an ES module with Vue's compiler, as `@vitejs/plugin-vue` compiles a component with
 * `<script setup>`. A Vapor component needs the inlined template in production, where its runtime doesn't unwrap the
 * refs that `setup()` returns to a separate render function.
 *
 * Pages are compiled here rather than by the Vue plugin, which keeps the descriptor of every file it compiled for the
 * life of the process. Their template isn't passed to `parse()` either, whose cache keeps the last 500 sources with the
 * AST of their templates. Either way, every page of a large build would stay in memory. Only the scripts go through
 * `parse()`, whose cache keeps them: about 28 MB on the Vitest docs, with their code blocks. A template that comes with
 * its `ast` is compiled from it, and the compile transforms that AST, so it serves one compile. There is no source map,
 * since it would map the module to the generated source rather than to the file the author wrote.
 *
 * On the full builds of the benchmark (`scripts/bench`, at commit e8ab7e07), compiling the pages with the Vue plugin
 * measured 20% to 30% more peak memory and 5% to 7% more time: 2.15 GB against 1.79 GB and 3.89 s against 3.62 s on the
 * Vitest docs without the sizes of remote images, 3.06 GB against 2.35 GB and 5.92 s against 5.64 s on the Fumadocs
 * docs.
 *
 * The server renders the browser's component through Vue's virtual DOM, as it renders the compiled UI, so a build
 * compiles a page once for both, and `shared` tells whether the code is that one. A page that needs Vue's compile for
 * the server has one of its own there: a Vapor component, whose browser code creates the DOM itself, and one with
 * `v-bind()` in a style, whose variables only that compile writes into the HTML.
 *
 * When the server's component renders, it adds its module, by its id from the root, to the `modules` of the SSR
 * context, as `@vitejs/plugin-vue` does for a `.vue` file (https://vite.dev/guide/ssr#generating-preload-directives).
 * The document of a page then links the files of the browser build that load what it rendered.
 */
export function compileComponent(
  { scripts, template, ast, props, includedBy, exports = "", outputs }: GeneratedComponent,
  { filename, id, module, ssr, isProd, compilerOptions }: CompileComponentOptions,
): { code: string; lang: string; shared: boolean } {
  const { descriptor, errors } = compiler.parse(scripts, { filename, sourceMap: false });
  if (errors[0]) throw errors[0];

  // The descriptor has `vapor` for `<script setup vapor>` only on the versions of Vue that have Vapor.
  const vapor = (descriptor as { vapor?: boolean }).vapor ? { vapor: true } : {};
  const shared = !vapor.vapor && descriptor.cssVars.length === 0;
  const forServer = ssr && !shared;
  const scoped = descriptor.styles.some((style) => style.scoped);

  const templateCompilerOptions: CompilerOptions = {
    ...createPageCompilerOptions(compilerOptions, loadTemplateCompiler().isNativeTag),
    prefixIdentifiers: true,
    // `compileTemplate` maps the code to the template unless this is off.
    sourceMap: false,
    // The server walks the vnodes of an outputs component, which a static part would hold as its HTML, and whose texts
    // keep the lines of the Markdown.
    ...(outputs && { hoistStatic: false, whitespace: "preserve" as const }),
  };

  // `@vitejs/plugin-vue` also inlines the template of a component with `<script setup>` in a build.
  const inline = isProd && descriptor.scriptSetup !== null;
  const start = { line: 1, column: 1, offset: 0 };

  // `parse()` caches the descriptor, so the template goes on a copy.
  const withTemplate: compiler.SFCDescriptor = inline
    ? {
        ...descriptor,
        template: {
          type: "template",
          content: template,
          ast,
          attrs: {},
          loc: { source: template, start, end: start },
        },
      }
    : descriptor;

  let script: compiler.SFCScriptBlock;
  try {
    script = compiler.compileScript(withTemplate, {
      id,
      isProd,
      sourceMap: false,
      genDefaultAs: "_sfc_main",
      ...vapor,
      ...(inline && {
        inlineTemplate: true,
        templateOptions: { ssr: forServer, compilerOptions: templateCompilerOptions },
      }),
    });
  } catch (error) {
    // For an error of the inlined template, `compileScript` ends the message with a code frame of the scripts, which
    // is cut off here.
    if (inline && typeof (error as Partial<CompilerError>).code === "number") {
      const { message } = error as CompilerError;
      const frame = message.indexOf(`\n\n${filename}\n`);

      throw createTemplateError(filename, {
        ...(error as CompilerError),
        message: frame === -1 ? message : message.slice(0, frame),
      });
    }

    throw error;
  }

  const missing = props?.filter((name) => !script.bindings?.[name]?.startsWith("props"));
  if (missing?.length) {
    const names = missing.map((name) => `\`${name}\``).join(", ");
    if (includedBy === undefined) {
      throw new VueshoError(
        `the page receives its params as props (${names}), and its \`defineProps()\` doesn't declare them: add them to its props, like \`defineProps({ ${missing[0]}: String })\`, or remove its \`defineProps()\`.`,
        { file: filename, code: "E-PAGE-PROPS" },
      );
    }

    throw new VueshoError(
      `${includedBy} includes this file with the props ${names}, which its \`defineProps()\` doesn't declare: declare them, like \`defineProps<{ ${missing[0]}: string }>()\` in its \`<script setup lang="ts">\`, or remove them from the include.`,
      { file: filename, code: "E-INCLUDE" },
    );
  }

  let code = script.content;

  if (!inline) {
    const render = compiler.compileTemplate({
      source: template,
      ast,
      filename,
      id,
      scoped,
      ssr: forServer,
      ssrCssVars: descriptor.cssVars,
      isProd,
      ...vapor,
      compilerOptions: { ...templateCompilerOptions, bindingMetadata: script.bindings },
    });

    const error = render.errors[0];
    if (error) throw createTemplateError(filename, error);

    // The render function becomes an option of the component, as the README of compiler-sfc assembles one.
    const name = forServer ? "ssrRender" : "render";
    code += `\n${render.code}\n_sfc_main.${name} = ${name};`;
  }

  const scope = scoped ? `_sfc_main.__scopeId = ${JSON.stringify(`data-v-${id}`)};\n` : "";

  // An import of `<script setup>` is an import of the module, which `exports` reads. The caller strips TypeScript once
  // `exports` is in, so an import that only `exports` reads stays.
  code = `${code}\n${scope}${exports}export default _sfc_main;\n`;
  // A Vapor page of the browser hands the interop to the app (`vite/vapor.ts`).
  if (vapor.vapor && !ssr) code = `${VAPOR_IMPORT}\n${code}`;

  return {
    code: ssr ? toServerModule(code, module, shared) : code,
    lang: descriptor.scriptSetup?.lang ?? descriptor.script?.lang ?? "js",
    shared,
  };
}

/**
 * The browser's code of a template whose roots are all static renders one static vnode of all of them, which Vue's
 * server renderer writes as they are, while the browser hydrates the root of a component of several nodes as the
 * fragment that Vue's compile for the server writes around them: its hydration takes a static root "SSRed as a
 * fragment" (`hydrateNode()` of `@vue/runtime-core`), and otherwise takes the next node for the next sibling. So the
 * server renders a static root of the browser's code in a fragment. A template of one root compiles to a block of it,
 * never to a static root.
 *
 * This works around a gap between Vue's two halves, in Vue 3.5.46 and 3.6.0-rc.15, which Vue's own compile for the
 * server never meets: `renderVNode()` of `@vue/server-renderer` writes a `Static` vnode with no fragment markers
 * (`case Static`), while the component branch of `hydrateNode()` of `@vue/runtime-core` looks past a component for its
 * closing marker only when it starts with `<!--[`
 * (https://github.com/vuejs/core/blob/v3.5.46/packages/server-renderer/src/render.ts and
 * https://github.com/vuejs/core/blob/v3.5.46/packages/runtime-core/src/hydration.ts). A page compiles once for both,
 * which measured faster and lighter on a full build than a second compile for the server, as Vue's SSR guide gives. It
 * goes when Vue's server renderer marks a static root.
 */
export function toServerModule(code: string, module: string, shared: boolean): string {
  const register = `const context = _sfc_useSSRContext();
  (context.modules ??= new Set()).add(${JSON.stringify(module)});`;

  if (!shared) {
    return `${code}
import { useSSRContext as _sfc_useSSRContext } from "vue";
const _sfc_setup = _sfc_main.setup;
_sfc_main.setup = (props, ctx) => {
  ${register}
  return _sfc_setup ? _sfc_setup(props, ctx) : undefined;
};
`;
  }

  // With its template inlined, the setup returns the render, after a top-level await too.
  return `${code}
import { useSSRContext as _sfc_useSSRContext, Fragment as _sfc_Fragment, Static as _sfc_Static, createVNode as _sfc_createVNode } from "vue";
const _sfc_root = (render) => function (...args) {
  const root = render.apply(this, args);
  return root?.type === _sfc_Static ? _sfc_createVNode(_sfc_Fragment, null, [root]) : root;
};
const _sfc_rooted = (out) => (typeof out === "function" ? _sfc_root(out) : out);
if (_sfc_main.render) _sfc_main.render = _sfc_root(_sfc_main.render);
const _sfc_setup = _sfc_main.setup;
_sfc_main.setup = (props, ctx) => {
  ${register}
  const out = _sfc_setup?.(props, ctx);
  return out instanceof Promise ? out.then(_sfc_rooted) : _sfc_rooted(out);
};
`;
}

/**
 * Hashes the id of a page's module from the root (`toRootId`) into the scope of its scoped styles.
 * `@vitejs/plugin-vue` gives a `.vue` file the same id in development, and in a build with `componentIdGenerator:
 * "filepath"`, since its default for a build hashes the source too.
 */
export const hashStyleScope = (module: string) =>
  createHash("sha256").update(module).digest("hex").slice(0, 8);

/**
 * A page's component imports each block as `<page>?vuesho-style&index=N`, with `&scoped` and `lang.<lang>` or
 * `lang.module.<lang>`, so Vite's CSS plugin compiles its language, PostCSS and CSS modules. This plugin has no
 * `enforce`, so it runs after Vite's CSS plugin. Vue's `compileStyle` then gives `v-bind()` its variables and a scoped
 * style its scope, the scope of the file the block is written in, as `@vitejs/plugin-vue` does for a `.vue` file.
 *
 * The component of an include is `<included file>?vuesho-include&page=<page>&index=N`, at the included file so the
 * imports of its scripts resolve from it, and its styles are `<included file>?vuesho-style&index=N&page=<page>`.
 *
 * What is kept of a page is set when it compiles. In a build, the page imports its sub-modules after that. In
 * development, the browser can also request a sub-module on its own, like a style the document links after an edit of
 * the page, so loading a sub-module compiles its page first. A sub-module is then never older than its page.
 */
export function createPageSubModules(
  project: () => { isDev: boolean },
  includeCode: (
    environment: Environment,
    component: GeneratedComponent,
    id: string,
    file: string,
  ) => Promise<string>,
) {
  const pages = new Map<
    string,
    {
      watched: readonly string[];
      styles: Map<string, readonly string[]>;
      includes: GeneratedComponent[];
      outputs?: GeneratedComponent[];
    }
  >();

  async function ensurePageCompiled(environment: Environment, page: string) {
    const { root } = environment.config;
    const file = normalizePath(path.resolve(root, page));

    // Transforming the page's module compiles it again when an edit invalidated it. It is requested by the URL the
    // browser imports it from, so the updates of the dev server name the same module.
    if (environment.mode === "dev") {
      await (environment as DevEnvironment).transformRequest(`/${await toDevUrl(root, file)}`);
    }

    return file;
  }

  const plugin: Plugin = {
    name: "vuesho:page-sub-modules",
    load: {
      filter: { id: [STYLE_QUERY_FILTER, INCLUDE_QUERY_FILTER, OUTPUTS_QUERY_FILTER] },
      async handler(id) {
        const [file = "", query = ""] = id.split("?");
        const style = readStyleQuery(query);

        if (style) {
          const page = pages.get(await ensurePageCompiled(this.environment, style.page ?? file));
          for (const read of page?.watched ?? []) this.addWatchFile(read);

          const content = page?.styles.get(file)?.[style.index];
          if (content === undefined) {
            this.error(new VueshoError(`${id} is a style of a page that has none.`));
          }

          return content;
        }

        const collection = readModuleId(`${file}?${query}`).collection;
        const own = OUTPUTS_QUERY_FILTER.test(id)
          ? {
              page:
                collection === undefined ? file : `${file}?${formatCollectionQuery(collection)}`,
              index: -1,
              outputs: true,
            }
          : readIncludeQuery(query);

        const page = pages.get(await ensurePageCompiled(this.environment, own.page));
        // A sub-module is compiled with its page, so an edit of a file the page read updates it too.
        for (const read of page?.watched ?? []) this.addWatchFile(read);

        // The outputs of the page itself are the first of its outputs, at the index -1 of its includes.
        const list = own.outputs ? page?.outputs : page?.includes;
        const index = own.outputs ? own.index + 1 : own.index;
        const component = list?.[index];
        if (component === undefined) {
          this.error(new VueshoError(`${id} is a sub-module of a page that has none.`));
        }

        const code = await includeCode(this.environment, component, id, file);

        // The AST of the template serves one compile, which transforms it, so the other environment of a build parses
        // the template again.
        list![index] = { ...component, ast: undefined };
        return { code, map: { mappings: "" } };
      },
    },
    transform: {
      filter: { id: STYLE_QUERY_FILTER },
      async handler(source, id) {
        const [file = "", query = ""] = id.split("?");
        const out = await compileStyleAsync({
          source,
          filename: file,
          id: `data-v-${hashStyleScope(toRootId(this.environment.config.root, file))}`,
          scoped: readStyleQuery(query)!.scoped,
          isProd: !project().isDev,
        });
        if (out.errors[0]) throw out.errors[0];

        // The style maps to no line of the page. Rollup reads `map: null` as code that didn't move, which would map each
        // line to the line of the same number in the page
        // (https://rollupjs.org/plugin-development/#source-code-transformations).
        return { code: out.code, map: { mappings: "" } };
      },
    },
  };

  return {
    plugin,
    set(
      page: string,
      own: readonly string[],
      included: readonly {
        file: string;
        component: GeneratedComponent;
        styles: readonly string[];
      }[],
      outputComponents: readonly GeneratedComponent[] | undefined,
      read: readonly string[],
    ) {
      // The module of the page may have the query of its collection, and its own styles are at its file.
      const styles = new Map<string, readonly string[]>();

      if (own.length > 0) styles.set(page.split("?")[0]!, own);

      for (const { file, styles: list } of included) {
        if (list.length > 0) styles.set(normalizePath(file), list);
      }

      pages.set(page, {
        watched: read,
        styles,
        includes: included.map(({ component }) => component),
        // The browser's compile in development has no outputs, so the server's stay.
        outputs: outputComponents ? [...outputComponents] : pages.get(page)?.outputs,
      });
    },
  };
}
