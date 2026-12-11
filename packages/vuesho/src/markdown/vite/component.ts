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

// Not compiled by the Vue plugin, which keeps the descriptor of every file it compiled, nor through the cache of
// `parse()`, which keeps the AST of the last 500 templates: on the full builds of `scripts/bench` (at commit e8ab7e07),
// the Vue plugin measured 20% to 30% more peak memory and 5% to 7% more time. A Vapor component needs the inlined
// template in production, where its runtime doesn't unwrap the refs that `setup()` returns to a render function.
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
    sourceMap: false,
    ...(outputs && { hoistStatic: false, whitespace: "preserve" as const }),
  };

  const inline = isProd && descriptor.scriptSetup !== null;
  const start = { line: 1, column: 1, offset: 0 };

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

    const name = forServer ? "ssrRender" : "render";
    code += `\n${render.code}\n_sfc_main.${name} = ${name};`;
  }

  const scope = scoped ? `_sfc_main.__scopeId = ${JSON.stringify(`data-v-${id}`)};\n` : "";

  code = `${code}\n${scope}${exports}export default _sfc_main;\n`;
  if (vapor.vapor && !ssr) code = `${VAPOR_IMPORT}\n${code}`;

  return {
    code: ssr ? toServerModule(code, module, shared) : code,
    lang: descriptor.scriptSetup?.lang ?? descriptor.script?.lang ?? "js",
    shared,
  };
}

// Works around a gap of Vue 3.5.46 and 3.6.0-rc.15 that its own compile for the server never meets: `renderVNode()` of
// `@vue/server-renderer` writes a `Static` vnode with no fragment markers, while `hydrateNode()` of `@vue/runtime-core`
// looks past a component of several roots for its closing marker only when it starts with `<!--[`
// (https://github.com/vuejs/core/blob/v3.5.46/packages/server-renderer/src/render.ts and
// https://github.com/vuejs/core/blob/v3.5.46/packages/runtime-core/src/hydration.ts). Remove it when Vue's server
// renderer marks a static root.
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

// As `@vitejs/plugin-vue` scopes a `.vue` file with the `componentIdGenerator: "filepath"` of `appPlugins()`.
export const hashStyleScope = (module: string) =>
  createHash("sha256").update(module).digest("hex").slice(0, 8);

// Without `enforce`, this runs after Vite's CSS plugin, which compiles the language, PostCSS and CSS modules of a
// style.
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
        for (const read of page?.watched ?? []) this.addWatchFile(read);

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

        // Rollup reads `map: null` as code that didn't move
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
      const styles = new Map<string, readonly string[]>();

      if (own.length > 0) styles.set(page.split("?")[0]!, own);

      for (const { file, styles: list } of included) {
        if (list.length > 0) styles.set(normalizePath(file), list);
      }

      pages.set(page, {
        watched: read,
        styles,
        includes: included.map(({ component }) => component),
        outputs: outputComponents ? [...outputComponents] : pages.get(page)?.outputs,
      });
    },
  };
}
