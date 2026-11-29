import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Code, VueLanguagePlugin } from "@vue/language-core";
import type * as TS from "typescript";
import { findRouteTypes } from "../custom-pages/type-check";
import { isNotAPage, PAGES_DIR, parseParamNames } from "../routes/paths";
import { VueshoError } from "../site/error";
import { camelize } from "../vue-template";
import type { MarkdownItPlugin } from "./compile";
import {
  createPageEnv,
  readContentLine,
  findContentOffset,
  findLine,
  getLineEnd,
  getLineStart,
  readTagSpan,
  type ContentSpan,
} from "./env";
import { PAGE_COMPONENTS_FILE, type ComponentSource } from "./page-components";
import { createPageCompilerOptions } from "./render";
import { readSfcBlock, createSyntaxParser } from "./syntax";
import { readTag } from "./vue-elements";

// Pages for Vue's language tools, which type-check them in the editor and in `vue-tsc`. The tools read the code of a
// block by its place in the file, so the template of a page keeps each tag and `{{ }}` of Vue where the file has it.

/** The entry of the plugin in `vueCompilerOptions.plugins` of `tsconfig.json`. */
interface Config {
  /**
   * The plugins of markdown-it that add syntax to the pages, as in the compile options of the site: each a module from the
   * folder of `tsconfig.json`, or a list of it and the plugin's options. The module's default export is the plugin, or
   * `module#name` names an export.
   */
  markdownItPlugins?: (string | [string, ...unknown[]])[];
}

function insertAt(code: Code[], source: string, offset: number, text: string) {
  const i = code.findIndex(
    (piece) =>
      typeof piece !== "string" &&
      piece[1] === source &&
      piece[2] <= offset &&
      offset <= piece[2] + piece[0].length,
  );
  if (i < 0) return;
  const [content, , start, data] = code[i] as Exclude<Code, string>;

  code.splice(i, 1, [content.slice(0, offset - start), source, start, data], text, [
    content.slice(offset - start),
    source,
    offset,
    data,
  ]);
}

/**
 * Reads the pages of a site for Vue's language tools, in place of their reading of VitePress's Markdown, whose option
 * `vitePressExtensions` lists the files. Code without a place in the file is how the tools write what no file has, and
 * they drop a problem in it.
 */
const plugin: VueLanguagePlugin<Config> = (context) => {
  const { compilerOptions, vueCompilerOptions, config } = context;
  const { typescript: ts, "@vue/compiler-dom": dom, "@vue/language-core": core } = context.modules;

  const tsconfig =
    typeof compilerOptions.configFilePath === "string"
      ? compilerOptions.configFilePath
      : path.join(process.cwd(), "tsconfig.json");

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

  const pages = new Map<string, { template: string; includes: [name: string, file: string][] }>();
  /** How many pages have each template, so `compileSFCTemplate` knows a template of a page. */
  const templates = new Map<string, number>();
  const count = (template: string, by: number) => {
    const next = (templates.get(template) ?? 0) + by;
    if (next > 0) templates.set(template, next);
    else templates.delete(template);
  };

  const root = path.dirname(tsconfig);
  const pagesDir = path.join(root, PAGES_DIR);

  const written = path.join(root, PAGE_COMPONENTS_FILE);

  // The components come from the config, which only Vuesho runs, so the check doesn't start without them.
  if (!existsSync(written)) {
    throw new VueshoError(
      `\`vuesho/type-check\` reads the components of the pages from ${PAGE_COMPONENTS_FILE}, which isn't written yet: run \`vuesho prepare\` before the check, like \`vuesho prepare && vue-tsc --noEmit\`.`,
    );
  }

  let read: { mtime?: number; components: Record<string, ComponentSource> } = { components: {} };

  /** The components of the pages, as the build resolved them. */
  function readComponents() {
    // The editor's language server outlives a run of `vuesho dev`, which writes the file again when they change.
    const mtime = statSync(written, { throwIfNoEntry: false })?.mtimeMs ?? read.mtime;
    if (mtime !== read.mtime)
      read = { mtime, components: JSON.parse(readFileSync(written, "utf8")) };
    return read.components;
  }

  return [
    {
      version: 2.2,
      name: "vuesho",
      // Before `file-md` of the tools, which reads the same files.
      order: -1,
      parseSFC2(fileName, languageId, text) {
        if (languageId !== "markdown") return;
        // The template and the blocks of the page, each as long as the file: the template has the tags and the `{{ }}`
        // of Vue that the compiler reads, the blocks have `<script>`, `<script setup>` and `<style>`, and the rest of
        // each is blank. Text and code are blank, so nothing that a page writes as text, like `\{{` or a code block,
        // reads as Vue.
        const env = createPageEnv(fileName);

        const tokens = md.parse(text, env);
        const source = env.source!;
        const blank = source.text.replace(/[^\n]/g, " ");
        const templateChars = blank.split("");
        const blockChars = blank.split("");
        const put = (into: string[], at: number, piece: string) => {
          for (let i = 0; i < piece.length; i++) into[at + i] = piece[i]!;
        };

        /**
         * Writes a piece at `at` where the file has it: a rule that changes a content, like one that cuts the `[!NOTE]`
         * of an alert, moves its pieces from where the parse places them.
         */
        const copy = (piece: string, at: number) => {
          if (source.text.startsWith(piece, at)) put(templateChars, at, piece);
        };

        /**
         * Copies the lines of a block from `line`, as the block has them without the markers of its containers, like
         * the `>` of a quote: each ends its line in the file, or ends at `end`.
         */
        const copyLines = (content: string, line: number, end = source.text.length) => {
          for (const [i, piece] of content.split("\n").entries()) {
            const stop = Math.min(end, getLineEnd(source, line + i));
            if (piece) copy(piece, stop - piece.length);
          }
        };

        /**
         * Where each line has the end of the last content found on it, so the cells of a row are found in their order.
         */
        const ends: number[] = [];
        /**
         * Where `line` next has `piece`, for a content that markdown-it doesn't place, like a cell or an inline note.
         * markdown-it reads `\|` in a cell as `|`, so the line may have `\|` for a `|` of the piece.
         */
        const find = (piece: string, line: number) => {
          const pattern = new RegExp(
            piece.replace(/[\\^$.*+?()[\]{}|]/g, (char) =>
              char === "|" ? "\\\\?\\|" : `\\${char}`,
            ),
            "g",
          );

          pattern.lastIndex = ends[line] ?? getLineStart(source, line);

          const match = pattern.exec(source.text.slice(0, getLineEnd(source, line)));
          if (!match) return -1;
          ends[line] = pattern.lastIndex;

          return match.index;
        };

        for (const token of tokens) {
          const tag = /^vue_(open|close|tag)$/.test(token.type) ? readTagSpan(token) : undefined;
          const sfcBlock = readSfcBlock(token, source);

          if (token.type === "inline") {
            // Copy the spans of the tags and `{{ }}` of the content where the parse places them. A content without
            // lines of its own, like a cell, is where its line next has its text, and an index of it moves past each
            // `\|` that the file has for its `|`. A piece of a content without lines over several lines, like an inline
            // note, is found on its line.
            const { content } = token;
            const line = token.map ? undefined : readContentLine(token);
            const start = line !== undefined && !content.includes("\n") ? find(content, line) : -1;

            for (const child of token.children ?? []) {
              const span = (child.meta as { at?: ContentSpan } | null)?.at;
              if (!span || !(readTag(child) || child.type === "vue_interpolation")) continue;

              for (let from = span[0]; from < span[1];) {
                const newline = content.indexOf("\n", from);
                const to = newline < 0 || newline > span[1] ? span[1] : newline;
                const piece = content.slice(from, to);
                const at = findContentOffset(source, token, from);
                const found = line === undefined ? at : find(piece, findLine(source, at));

                if (start >= 0) {
                  let offset = start;

                  for (let i = 0; i < from; i++)
                    offset += content[i] === "|" && source.text[offset] === "\\" ? 2 : 1;

                  put(templateChars, offset, piece);
                } else if (found >= 0) copy(piece, found);

                from = to + 1;
              }
            }
          } else if (tag) copyLines(token.content, findLine(source, tag.start), tag.end);
          else if (sfcBlock) put(blockChars, sfcBlock.offset, sfcBlock.block.raw);
          else if (token.type === "html_block" && token.map) copyLines(token.content, token.map[0]);
        }

        // Give each include of a Markdown file in the template the component of the file, as the compiler renders it,
        // so the tools check the props it gives. Its tag becomes a name of the same length, which the script imports,
        // and the attributes of the include itself, `cwd`, `lang` and `meta`, are blank. An include of code stays an
        // element.
        const includes: [name: string, file: string][] = [];
        const written = templateChars.join("");
        const tags = /<include\b([^>]*)>|<\/include\s*>/g;
        let open: { start: number; end: number; attributes: string } | undefined;

        for (const match of written.matchAll(tags)) {
          if (!match[0].startsWith("</")) {
            open = {
              start: match.index,
              end: match.index + match[0].length,
              attributes: match[1]!,
            };
            continue;
          }

          if (!open) continue;

          const specifier = source.text
            .slice(open.end, match.index)
            .trim()
            .replace(/(#[^/]*)?(\{\d*,\d*\})?$/, "");

          const { attributes, start } = open;

          open = undefined;
          if (/\blang\b/.test(attributes) || !specifier.endsWith(".md")) continue;
          const from = /(?:^|\s)cwd\b/.test(attributes) ? root : path.dirname(fileName);
          const name = `Inc${String(includes.length).padStart(4, "0")}`;
          includes.push([name, path.resolve(from, specifier)]);

          for (const at of [start + 1, match.index + 2])
            for (let i = 0; i < name.length; i++) templateChars[at + i] = name[i]!;

          const own = /(\s)(cwd|lang|meta)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
          for (const attribute of attributes.matchAll(own))
            for (let i = 1; i < attribute[0].length; i++)
              templateChars[start + "<include".length + attribute.index + i] = " ";
        }

        // markdown-it reads every line ending as `\n`, and the tools map offsets of the file.
        const endings = text.match(/\r\n|\r|\n/g) ?? [];
        const restore = (chars: string[]) =>
          chars
            .join("")
            .split("\n")
            .map((line, i) => line + (endings[i] ?? ""))
            .join("");

        const template = restore(templateChars);
        const blocks = restore(blockChars);

        const previous = pages.get(fileName);
        if (previous !== undefined) count(previous.template, -1);
        pages.set(fileName, { template, includes });
        count(template, 1);

        const sfc = core.parse(blocks);
        const lines = template.split("\n");

        sfc.descriptor.filename = fileName;
        sfc.descriptor.template = {
          type: "template",
          content: template,
          attrs: {},
          loc: {
            source: template,
            start: { line: 1, column: 1, offset: 0 },
            end: { line: lines.length, column: lines.at(-1)!.length + 1, offset: template.length },
          },
        };

        return sfc;
      },
      // A tag that isn't a component's is an element, as in the compiler, while a `.vue` file keeps Vue's resolution.
      compileSFCTemplate(lang, template, options) {
        if (lang !== "html" || !templates.has(template)) return;

        const own = createPageCompilerOptions(options, dom.parserOptions.isNativeTag!);
        const ast = core.compileTemplate(template, own);

        // The element of a plugin, like `<auto-files>`, reads its attributes as a list, where a name can repeat.
        for (const node of core.forEachElementNode(ast)) {
          if (!own.isCustomElement!(node.tag)) continue;

          const names = new Set<string>();
          node.props = node.props.filter((prop) => {
            if (prop.type !== dom.NodeTypes.ATTRIBUTE) return true;
            if (names.has(prop.name)) return false;

            names.add(prop.name);
            return true;
          });
        }

        return { ast, code: "", preamble: "" };
      },
    },
    {
      version: 2.2,
      name: "vuesho (page scope)",
      // After `vue-tsx` of the tools, which generates the script.
      order: 1,
      resolveEmbeddedCode(fileName, ir, embedded) {
        const lang = /^script_(js|jsx|ts|tsx)$/.exec(embedded.id)?.[1];
        if (!lang) return;

        const typed = lang.startsWith("ts");
        const code = embedded.content;
        const blocks = [ir.script, ir.scriptSetup].filter((block) => block !== undefined);
        const routeTypes = findRouteTypes(ts, pagesDir, fileName, blocks, typed);
        if (routeTypes) {
          for (const { block, offset, text } of routeTypes) insertAt(code, block, offset, text);
          return;
        }

        const page = pages.get(fileName);
        if (!page) return;
        // The params of a page, from the `[param]` segments of its path from the folder of `tsconfig.json`. A file whose
        // name starts with `_` is no page (`isNotAPage()`) but a file that pages include, which takes what its includes
        // give.
        const params = isNotAPage(path.basename(fileName))
          ? []
          : parseParamNames(path.relative(path.dirname(tsconfig), fileName));

        const setup = ir.scriptSetup
          ? core.parseScriptSetupRanges(ts, ir.scriptSetup.ast, vueCompilerOptions)
          : undefined;

        const script = ir.script
          ? core.parseScriptRanges(ts, ir.script.ast, vueCompilerOptions)
          : undefined;

        // A param is a prop by the name Vue gives it. The compiler declares a page's params as props unless its
        // `<script setup>` declares props of its own, and a name the page declares itself is the page's.
        const declared: string[] = [];

        if (!setup?.defineProps) {
          for (const param of params) {
            const name = camelize(param);
            if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
            if (!setup?.bindings.has(name) && !script?.bindings.has(name)) declared.push(name);
          }
        }

        const references = code.findLastIndex(
          (piece) => typeof piece === "string" && piece.startsWith("/// <reference"),
        );

        // The place of the type of an alias of the tools: after `type <name> = `, or in JavaScript before
        // `} <name> */`.
        const findAliasType = (name: string) => {
          const alias = code.indexOf(`type ${name} = `);
          if (alias >= 0) return alias + 1;

          const comment = code.findIndex(
            (piece) => typeof piece === "string" && piece.startsWith(`} ${name} */`),
          );
          return comment - 1;
        };

        // The components of the pages are the page's global components, as in the build, where a component that the
        // page imports or declares itself wins over one of the same name. A lowercase name replaces an element of
        // Markdown, which a tag of the page isn't. A module is named by the JavaScript file a TypeScript file becomes.
        const globals = findAliasType(core.names.GlobalComponents);
        if (globals >= 0 && typeof code[globals] === "string") {
          const types: string[] = [];

          for (const [name, { from, export: own }] of Object.entries(readComponents())) {
            if (!/^[A-Z]/.test(name)) continue;
            const module = JSON.stringify(from.replace(/\.([cm]?)ts(x?)$/, ".$1js$2"));
            types.push(`${name}: typeof import(${module})[${JSON.stringify(own)}]`);
          }

          code[globals] = `${code[globals] as string} & { ${types.join("; ")} }`;
        }

        if (references >= 0 && page.includes.length > 0) {
          // The components of the includes are local components of the template, which their imports give.
          const at = findAliasType(core.names.LocalComponents);

          if (at >= 0 && typeof code[at] === "string") {
            const types = page.includes.map(([name]) => `${name}: typeof ${name}`).join("; ");
            code[at] = `${code[at] as string} & { ${types} }`;
            code.splice(
              references + 1,
              0,
              ...page.includes.map(
                ([name, file]) => `import ${name} from ${JSON.stringify(file)};\n`,
              ),
            );
          }
        }

        const context = code.indexOf(`const ${core.names.ctx} = `);
        const end = code.indexOf(";\n", context);

        if (declared.length > 0 && references >= 0 && context >= 0 && end >= 0) {
          code.splice(end, 0, " }");
          code.splice(context + 1, 0, `{ ...{ ${declared.join(", ")} }, ...`);
          code.splice(
            references + 1,
            0,
            typed
              ? `declare const ${declared.map((name) => `${name}: string`).join(", ")};\n`
              : declared.map((name) => `var ${name} = /** @type {string} */ ("");\n`).join(""),
          );
        }

        // The build calls a function of `frontmatter` with the params, by the names of the path. It is the
        // `export const frontmatter` of the `<script>`, unless it or the params of its function have a type of their
        // own: where its statement starts, after its comments, and where its name ends. `vue-tsc` gives a plugin the
        // compiler's bundle of TypeScript, whose nodes have no methods and which lacks the guards the compiler doesn't
        // use, so this reads kinds and comments.
        let frontmatter: { statement: number; name: number } | undefined;

        for (const statement of ir.script?.ast.statements ?? []) {
          if (statement.kind !== ts.SyntaxKind.VariableStatement) continue;

          const variables = statement as TS.VariableStatement;
          if (!variables.modifiers?.some((each) => each.kind === ts.SyntaxKind.ExportKeyword))
            continue;

          const declaration = variables.declarationList.declarations.find(
            ({ name }) =>
              name.kind === ts.SyntaxKind.Identifier && ts.idText(name) === "frontmatter",
          );
          if (!declaration) continue;

          const { text } = ir.script!.ast;
          const comments = ts.getLeadingCommentRanges(text, statement.pos) ?? [];
          const { initializer } = declaration;
          const isFunction =
            initializer?.kind === ts.SyntaxKind.ArrowFunction ||
            initializer?.kind === ts.SyntaxKind.FunctionExpression;
          const typedParams = isFunction && (initializer as TS.ArrowFunction).parameters[0]?.type;
          const typedInComment = comments.some(({ pos, end }) =>
            /@(type|satisfies|param)\b/.test(text.slice(pos, end)),
          );

          if (!declaration.type && !typedParams && !typedInComment) {
            let start = comments.at(-1)?.end ?? statement.pos;
            while (/\s/.test(text[start] ?? "")) start++;
            frontmatter = { statement: start, name: declaration.name.end };
          }

          break;
        }

        if (frontmatter) {
          const type = `Record<string, unknown> | ((params: { ${params.map((name) => `${JSON.stringify(name)}: string`).join("; ")} }) => Record<string, unknown>)`;
          if (typed) {
            insertAt(code, ir.script!.name, frontmatter.name, `: ${type}`);
          } else {
            insertAt(code, ir.script!.name, frontmatter.statement, `/** @type {${type}} */ `);
          }
        }
      },
    },
  ];
};

// Vue's tools load a plugin with `require()`, which returns this export of an ES module.
export { plugin as "module.exports" };
