import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  forEachElementNode,
  getScriptLang,
  parse,
  scriptFeatures,
  type VueCodegenFile,
  type VueCodegenFilePlugin,
  type VueCodegenPlugin,
  type VueCodegenWriters,
  type VueFormat,
  type VueIRPlugin,
  type VuePluginContext,
} from "@vue/content-mapper";
import type { ElementNode } from "@vue/compiler-dom";
import { rewriteRouteTypes } from "../../custom-pages/type-check";
import { isNotAPage, parseParamNames } from "../../routes/paths";
import { VueshoError } from "../../site/error";
import { camelize } from "../../vue-template";
import type { MarkdownItPlugin } from "../compile";
import {
  createPageEnv,
  readContentLine,
  findContentOffset,
  findLine,
  getLineEnd,
  getLineStart,
  readTagSpan,
  type ContentSpan,
} from "../env";
import { PAGE_COMPONENTS_FILE } from "../page-components";
import { createPageCompilerOptions } from "../render";
import { readSfcBlock, createSyntaxParser } from "../syntax";
import { readTag } from "../vue-elements";

/** The entry of the plugin in `plugins` of a `contentMappers` entry of `tsconfig.json`. */
interface Config {
  /**
   * The plugins of markdown-it that add syntax to the pages, as in the compile options of the site: each a module from
   * the folder of the nearest `tsconfig.json` above a page, or a list of it and the plugin's options. The module's default
   * export is the plugin, or `module#name` names an export.
   */
  markdownItPlugins?: (string | [string, ...unknown[]])[];
}

const FORMAT = "vuesho";
const LIB = "vuesho/type-check/vue";

// The constants of the template's AST and the tags of HTML, from the site's Vue. The mapper compiles the templates with
// its own `@vue/compiler-dom`, whose AST has the same constants.
const dom = createRequire(createRequire(import.meta.url).resolve("vue/compiler-sfc"))(
  "@vue/compiler-dom",
) as typeof import("@vue/compiler-dom");
const { NodeTypes } = dom;

// markdown-it reads `\|` in a table cell as `|`.
const toPatternAllowingEscapedPipes = (piece: string) =>
  new RegExp(
    piece.replace(/[\\^$.*+?()[\]{}|]/g, (char) => (char === "|" ? "\\\\?\\|" : `\\${char}`)),
    "g",
  );

function toFileOffset(text: string, start: number, content: string, index: number): number {
  let offset = start;
  for (let i = 0; i < index; i++) offset += content[i] === "|" && text[offset] === "\\" ? 2 : 1;
  return offset;
}

function findTsconfig(file: string): string {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const tsconfig = path.join(dir, "tsconfig.json");
    if (existsSync(tsconfig)) return tsconfig;
    if (path.dirname(dir) === dir) return path.join(path.dirname(file), "tsconfig.json");
  }
}

function createParser(config: Config, tsconfig: string) {
  const md = createSyntaxParser();
  const require = createRequire(tsconfig);

  for (const entry of config.markdownItPlugins ?? []) {
    const [specifier, ...options] = Array.isArray(entry) ? entry : [entry];
    const [module, name] = specifier.split("#") as [string, string?];
    const loaded = require(module) as Record<string, unknown> | ((...args: never) => unknown);
    let plugin: unknown;
    if (name !== undefined) plugin = (loaded as Record<string, unknown>)[name];
    else plugin = typeof loaded === "function" ? loaded : loaded.default;

    if (typeof plugin !== "function") {
      const fix =
        name === undefined
          ? `name its export, like "${module}#plugin"`
          : `the module has no function "${name}"`;
      throw new VueshoError(
        `"${specifier}" of \`markdownItPlugins\` of \`vuesho/type-check\` in ${tsconfig} is no plugin of markdown-it: ${fix}.`,
      );
    }

    md.use(plugin as Extract<MarkdownItPlugin, unknown[]>[0], ...options);
  }

  return md;
}

/**
 * Reads a page as Vuesho compiles it: its tags and expressions of Vue are the template at their places, with the rest
 * blank, and its `<script>` and `<style>` are blocks.
 */
function createFormat(config: Config): VueFormat {
  // The context of the plugins of the IR has no folder of the project, so the plugins of markdown-it resolve from the
  // nearest `tsconfig.json` above a page.
  const parsers = new Map<string, ReturnType<typeof createSyntaxParser>>();

  return {
    parse(fileName, text) {
      const tsconfig = findTsconfig(fileName);
      let md = parsers.get(tsconfig);
      if (!md) parsers.set(tsconfig, (md = createParser(config, tsconfig)));
      const env = createPageEnv(fileName);
      const tokens = md.parse(text, env);
      const source = env.source!;
      const blank = source.text.replace(/[^\n]/g, " ");
      const templateChars = blank.split("");
      const blockChars = blank.split("");
      const put = (into: string[], at: number, piece: string) => {
        for (let i = 0; i < piece.length; i++) into[at + i] = piece[i]!;
      };

      const copy = (piece: string, at: number) => {
        if (source.text.startsWith(piece, at)) put(templateChars, at, piece);
      };

      const copyLines = (content: string, line: number, end = source.text.length) => {
        for (const [i, piece] of content.split("\n").entries()) {
          const stop = Math.min(end, getLineEnd(source, line + i));
          if (piece) copy(piece, stop - piece.length);
        }
      };

      const searchStartByLine: number[] = [];
      const findOnLine = (piece: string, line: number) => {
        const pattern = toPatternAllowingEscapedPipes(piece);
        pattern.lastIndex = searchStartByLine[line] ?? getLineStart(source, line);

        const match = pattern.exec(source.text.slice(0, getLineEnd(source, line)));
        if (!match) return -1;
        searchStartByLine[line] = pattern.lastIndex;

        return match.index;
      };

      for (const token of tokens) {
        const tag = /^vue_(open|close|tag)$/.test(token.type) ? readTagSpan(token) : undefined;
        const sfcBlock = readSfcBlock(token, source);

        if (token.type === "inline") {
          const { content } = token;
          const line = token.map ? undefined : readContentLine(token);
          const start =
            line !== undefined && !content.includes("\n") ? findOnLine(content, line) : -1;

          for (const child of token.children ?? []) {
            const span = (child.meta as { at?: ContentSpan } | null)?.at;
            if (!span || !(readTag(child) || child.type === "vue_interpolation")) continue;

            for (let from = span[0]; from < span[1];) {
              const newline = content.indexOf("\n", from);
              const to = newline < 0 || newline > span[1] ? span[1] : newline;
              const piece = content.slice(from, to);
              const at = findContentOffset(source, token, from);
              const found = line === undefined ? at : findOnLine(piece, findLine(source, at));

              if (start >= 0) {
                put(templateChars, toFileOffset(source.text, start, content, from), piece);
              } else if (found >= 0) copy(piece, found);

              from = to + 1;
            }
          }
        } else if (tag) copyLines(token.content, findLine(source, tag.start), tag.end);
        else if (sfcBlock) put(blockChars, sfcBlock.offset, sfcBlock.block.raw);
        else if (token.type === "html_block" && token.map) copyLines(token.content, token.map[0]);
      }

      // The options of an include are its own, not props of the file it includes.
      for (const match of templateChars.join("").matchAll(/<include\b([^>]*)>/g)) {
        const own = /(\s)(cwd|lang|meta)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
        for (const attribute of match[1]!.matchAll(own)) {
          for (let i = 1; i < attribute[0].length; i++) {
            templateChars[match.index + "<include".length + attribute.index + i] = " ";
          }
        }
      }

      // markdown-it reads every line ending as `\n`, and the tools map offsets of the file.
      const endings = text.match(/\r\n|\r|\n/g) ?? [];
      const restore = (chars: string[]) =>
        chars
          .join("")
          .split("\n")
          .map((line, i) => line + (endings[i] ?? ""))
          .join("");

      const result = parse(restore(blockChars));
      result.template = { content: restore(templateChars), offset: 0, lang: "html" };
      return result;
    },
  };
}

function dedupeAttributes(node: ElementNode) {
  const names = new Set<string>();
  node.props = node.props.filter((prop) => {
    if (prop.type !== NodeTypes.ATTRIBUTE) return true;
    if (names.has(prop.name)) return false;

    names.add(prop.name);
    return true;
  });
}

/**
 * Reads the pages of a site for `@vue/content-mapper` with the format `vuesho`. A tag of Markdown that isn't an element of
 * HTML, like `<auto-files>`, is an element, as it is to Vuesho, and takes an attribute more than once, but `<include>` is
 * the component of the file it includes.
 */
export const ir = ({ config, vueCompilerOptions }: VuePluginContext): VueIRPlugin =>
  vueCompilerOptions.format !== FORMAT
    ? {}
    : {
        formats: { [FORMAT]: createFormat(config) },
        resolveTemplateCompilerOptions(options) {
          const page = createPageCompilerOptions(options, dom.parserOptions.isNativeTag!);
          const isCustomElement = (tag: string) => tag !== "include" && page.isCustomElement!(tag);
          return {
            ...page,
            isCustomElement,
            nodeTransforms: [
              ...(options.nodeTransforms ?? []),
              (node) => {
                if (node.type === NodeTypes.ELEMENT && isCustomElement(node.tag)) {
                  dedupeAttributes(node);
                }
                // A page takes no attributes, so none of its elements is a root that they fall through to. The mapper
                // writes the type of such a root with a `-`, like `<auto-files>`, as `__VLS_intrinsics.auto-files`
                // (`lib/codegen/template/element.js` of `@vue/content-mapper` 4.0.0-alpha.13, to report as "Fallthrough
                // target of a hyphenated custom element root is emitted as `__VLS_intrinsics.auto-files`").
                if (node.type === NodeTypes.ROOT) {
                  const at = node.loc.end;
                  node.children.push({
                    type: NodeTypes.TEXT,
                    content: "",
                    loc: { start: at, end: at, source: "" },
                  });
                }
              },
            ],
          };
        },
      };

/**
 * Types the pages of a site, in their format, and the custom pages of `src/pages`. A page reads its components from the
 * file of `vuesho prepare`, its path params in its template, and its params in a function `frontmatter`, and each include
 * of a page passes the props of the file it includes.
 */
export const codegen: VueCodegenPlugin = (file, { vueCompilerOptions, projectDirectory }) => {
  const { fileName, ir: blocks } = file;
  const isPage = vueCompilerOptions.format === FORMAT;
  const config = `The config of the type check in ${projectDirectory}`;

  if (!isPage) {
    if (fileName.endsWith(".md")) {
      throw new VueshoError(
        `${config} lists \`vuesho/type-check\` in \`plugins\` of the entry of \`contentMappers\` of the pages without its format: set \`"format": "${FORMAT}"\` in its \`options\`.`,
      );
    }
    return { rewrite: (writers) => rewriteRouteTypes(file, projectDirectory, writers) };
  }

  if (vueCompilerOptions.lib !== LIB) {
    throw new VueshoError(
      `${config} reads the components of the pages from \`${LIB}\` in the entry of \`contentMappers\` of the pages: set \`"lib": "${LIB}"\` in its \`options\`.`,
    );
  }

  const params = isNotAPage(path.basename(fileName))
    ? []
    : parseParamNames(path.relative(projectDirectory, fileName));
  const { analysis } = file;
  const setup = analysis.getScriptSetupRanges();
  const script = analysis.getScriptRanges();
  const declared: string[] = [];

  if (!setup?.defineProps) {
    for (const param of params) {
      const name = camelize(param);
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
      if (!setup?.bindings.has(name) && !script?.bindings.has(name)) declared.push(name);
    }
  }

  const typed = getScriptLang(blocks).startsWith("ts");
  const includes = checkIncludes(file, projectDirectory, typed);
  const components = path.join(projectDirectory, PAGE_COMPONENTS_FILE).replace(/\.d\.ts$/, ".js");

  return {
    ...includes,
    rewrite(writers) {
      // The scripts of a page read its params too, from the start of the first, which runs before the others. That of a
      // generic `<script setup>` is in its function, which takes no `declare`.
      const first = writers.script ?? writers.scriptSetup;
      for (const name of declared) {
        first?.insertBefore(
          0,
          typed ? `let ${name}!: string;\n` : `var ${name} = /** @type {string} */ ("");\n`,
        );
      }
      typeFrontmatter(file, params, writers);
    },
    templateContext: () =>
      declared.length > 0 ? [`{ ${declared.map((name) => `${name}: string`).join("; ")} }`] : [],
    declarations: () => [
      // A file that isn't written maps nowhere, so the check below, at the start of the page, names the fix.
      `import {} from ${JSON.stringify(components)};\n`,
      {
        source: blocks.template!,
        start: 0,
        end: 0,
        data: { features: scriptFeatures },
        text: typed
          ? `(null as unknown as import("${LIB}").CheckPrepared) satisfies true;`
          : `/** @satisfies {true} */ (/** @type {import("${LIB}").CheckPrepared} */ (/** @type {unknown} */ (null)));`,
      },
      "\n",
      ...(includes.declarations?.() ?? []),
    ],
  };
};

/** Gives `export const frontmatter = (params) => ...` of a page the params of the page, unless it types them itself. */
function typeFrontmatter(
  { ts, ir: blocks }: VueCodegenFile,
  params: string[],
  { script }: VueCodegenWriters,
) {
  const block = blocks.script;
  if (!block || !script) return;
  const { ast } = block;
  const typed = block.lang.startsWith("ts");

  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some((each) => each.kind === ts.SyntaxKind.ExportKeyword)) continue;

    const declaration = statement.declarationList.declarations.find(
      ({ name }) => ts.isIdentifier(name) && name.text === "frontmatter",
    );
    if (!declaration) continue;

    const start = statement.getStart(ast);
    const { initializer } = declaration;
    const typedParams =
      initializer &&
      (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) &&
      initializer.parameters[0]?.type;
    const typedInComment = /@(type|satisfies|param)\b/.test(ast.text.slice(statement.pos, start));

    if (!declaration.type && !typedParams && !typedInComment) {
      const type = `Record<string, unknown> | ((params: { ${params.map((name) => `${JSON.stringify(name)}: string`).join("; ")} }) => Record<string, unknown>)`;
      if (typed) script.insertAfter(declaration.name.end, `: ${type}`);
      else script.insertBefore(start, `/** @type {${type}} */ `);
    }

    return;
  }
}

/**
 * Checks each `<include>` of a Markdown file against the props of the file it includes, at the end of the template, where
 * the instance of each include has the props it passes.
 */
function checkIncludes(
  { ir: blocks, fileName, template, name }: VueCodegenFile,
  projectDirectory: string,
  typed: boolean,
): Pick<VueCodegenFilePlugin, "templateReads" | "templateTypes" | "declarations"> {
  const found = new Map<ElementNode, string>();
  for (const node of blocks.template?.ast ? forEachElementNode(blocks.template.ast) : []) {
    if (node.tag !== "include") continue;
    // The compiler moves the content of a component into its slots.
    const element = /^<include\b([^>]*)>([\s\S]*?)<\/include\s*>$/.exec(
      blocks.content.slice(node.loc.start.offset, node.loc.end.offset),
    );
    if (!element) continue;
    const [, attributes, content] = element as unknown as [string, string, string];
    const specifier = content.trim().replace(/(#[^/]*)?(\{\d*,\d*\})?$/, "");

    if (!/\blang\b/.test(attributes) && specifier.endsWith(".md")) {
      const from = /(?:^|\s)cwd\b/.test(attributes) ? projectDirectory : path.dirname(fileName);
      found.set(node, path.resolve(from, specifier));
    }
  }
  if (found.size === 0) return {};

  const check = name("IncludeProps");
  const aliases = [...found.keys()].map((_, i) => name(`Include${i}`));
  return {
    templateReads: () => ({
      instances: new Map([...found.keys()].map((node) => [node, { hoisted: true }])),
    }),
    declarations: () => {
      const component = "abstract new (...args: any) => { $props: unknown }";
      const props =
        'InstanceType<C>["$props"] & { [K in Exclude<keyof P, keyof InstanceType<C>["$props"]>]: never }';
      return [
        typed
          ? `type ${check}<C extends ${component}, P extends ${props}> = P;\n`
          : `/**\n * @template {${component}} C\n * @template {${props}} P\n * @typedef {P} ${check}\n */\n`,
      ];
    },
    templateTypes: () =>
      Array.from(found, ([node, file], i) => {
        const start = node.loc.start.offset + 1;
        return {
          name: aliases[i]!,
          code: [
            `${check}<typeof import(${JSON.stringify(file)})["default"], `,
            {
              source: blocks.template!,
              start,
              end: start + "include".length,
              data: { features: scriptFeatures },
              text: `(${template.instanceType(node)})["$props"]`,
            },
            ">",
          ],
        };
      }),
  };
}
