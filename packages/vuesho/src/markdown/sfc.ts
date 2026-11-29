import path from "node:path";
import type { Token } from "markdown-it";
import { stripFrontmatter } from "../content/data-in-code";
import { listDeclaredNames, ScriptError, tryParse, type Node } from "../vite/macro";
import { camelize } from "../vue-template";
import { diagnoseAt, type PageEnv, type Source } from "./env";
import {
  generateComponentImports,
  type ComponentMap,
  type ComponentSource,
} from "./page-components";
import {
  generateAppImport,
  formatIncludeQuery,
  toIncludeTag,
  formatStyleQuery,
  toCode,
  type Written,
} from "./render";
import { parseLang, readSfcBlock, type SfcBlock } from "./syntax";
import { readIncludeSite } from "./vue-elements";
import { toPosixPath } from "../site/file-path";

export interface PageOptions {
  root: string;
  /**
   * The id of the page's module from the root, which its sub-modules name it by: the id of its file, with the
   * query of its collection when it has one, like `content/index.md?collection=docs`.
   */
  module?: string;
  params?: readonly string[];
  /** The components of the pages by name, which a page imports those it uses from. */
  components: ComponentMap;
}

interface FoundBlock {
  block: SfcBlock;
  contentOffset: number;
  source: Source;
}

function groupBlocks(found: FoundBlock[]) {
  let setup: FoundBlock | undefined;
  let script: FoundBlock | undefined;
  const styles: SfcBlock[] = [];
  const others: SfcBlock[] = [];

  for (const each of found) {
    const { block } = each;

    // Vue reports a second `<script setup>` or `<script>`, which stays among the others.
    if (block.kind === "setup" && !setup) {
      setup = each;
    } else if (block.kind === "script" && !script) {
      script = each;
    } else {
      others.push(block);
      if (block.kind === "style") styles.push(block);
    }
  }

  return {
    setup,
    script,
    styles,
    others,
    lang: parseLang(setup?.block.attrs ?? script?.block.attrs ?? "") ?? "js",
  };
}

export type Blocks = ReturnType<typeof groupBlocks>;

function isDefinePropsCall(node: Node | null | undefined): boolean {
  if (node?.type === "TSAsExpression") return isDefinePropsCall(node.expression);
  if (node?.type !== "CallExpression") return false;
  if (node.callee.type === "Identifier" && node.callee.name === "defineProps") return true;
  return (node.arguments as Node[]).some(isDefinePropsCall);
}

export interface PageComponent {
  file: string;
  source: Source;
  /** The name errors give its file. */
  display: string;
  blocks: Blocks;
  scripts: { declared: Set<string>; moduleNames: Set<string>; ownProps: boolean; failed: boolean };
  include?: number;
  host?: PageComponent;
}

export interface PageSfc {
  env: PageEnv;
  options: PageOptions;
  params: string[];
  page: PageComponent;
  includes: PageComponent[];
  /**
   * The components of the pages that the components of the page import, by their local names: a component's name, or
   * `Md_<tag>` for an element. The components of the page share them, and the server's module of the page reads them too.
   */
  imports: Map<string, ComponentSource>;
  findComponent: (source: Source) => PageComponent;
}

export function readPageSfc(tokens: readonly Token[], env: PageEnv, options: PageOptions): PageSfc {
  const readComponent = (
    file: string,
    source: Source,
    blocks: Blocks,
    display: string,
  ): PageComponent => {
    // Sets, since the template checks each component it names against them.
    const declared = new Set<string>();
    const moduleNames = new Set<string>();
    let ownProps = false;
    let failed = false;

    for (const own of [blocks.setup, blocks.script]) {
      if (!own) continue;
      const { block } = own;
      const read = tryParse(block.content, blocks.lang);
      if (read instanceof ScriptError) {
        failed = true;

        const tag = block.kind === "setup" ? "<script setup>" : "<script>";

        diagnoseAt(
          env,
          own.source,
          "E-SCRIPT-SYNTAX",
          own.contentOffset + read.offset,
          `The \`${tag}\` of ${display} has a syntax error: ${read.message}. Fix the script.`,
        );

        continue;
      }

      for (const statement of read.body as Node[]) {
        for (const each of listDeclaredNames(statement)) {
          declared.add(each);
          if (own === blocks.script || statement.type === "ImportDeclaration")
            moduleNames.add(each);
        }

        const from = statement.source?.value;
        if (
          statement.type === "ImportDeclaration" &&
          statement.importKind !== "type" &&
          typeof from === "string" &&
          from.endsWith(".md") &&
          (statement.specifiers as Node[]).some(({ type }) => type === "ImportDefaultSpecifier")
        ) {
          diagnoseAt(
            env,
            own.source,
            "E-MARKDOWN-IMPORT",
            own.contentOffset + (statement.start as number),
            `\`${from}\` is a Markdown file, which a page doesn't render as a component: include it with \`<include>${from}</include>\`, or write the part as a \`.vue\` component.`,
          );
        }

        if (own !== blocks.setup) continue;
        if (statement.type === "ExpressionStatement" && isDefinePropsCall(statement.expression))
          ownProps = true;
        if (
          statement.type === "VariableDeclaration" &&
          (statement.declarations as Node[]).some((declarator) =>
            isDefinePropsCall(declarator.init),
          )
        )
          ownProps = true;
      }
    }

    return {
      file,
      source,
      display,
      blocks,
      scripts: { declared, moduleNames, ownProps, failed },
    };
  };

  // The blocks of the page, whose frontmatter in code is data of the build, which the component leaves out. Their
  // tokens are hidden, since the template leaves them out.
  const pageSource = env.source!;
  const pageBlocks: FoundBlock[] = [];

  for (const token of tokens) {
    const block = readSfcBlock(token, pageSource);
    if (!block) continue;
    token.hidden = true;
    pageBlocks.push({ ...block, source: pageSource });
  }

  const script = pageBlocks.find(({ block }) => block.kind === "script");
  if (script && script.block.content.includes("frontmatter")) {
    const { block } = script;
    const content = stripFrontmatter(
      {
        content: block.content,
        offset: script.contentOffset,
        lang: parseLang(block.attrs) ?? "js",
      },
      pageSource.text,
      env.file,
    );

    if (content !== block.content)
      script.block = { ...block, content, raw: `<script${block.attrs}>${content}</script>` };
  }

  const page = readComponent(env.file, pageSource, groupBlocks(pageBlocks), "the page");
  const includes: PageComponent[] = [];
  const includesBySource = new Map<Source, PageComponent>();
  const sfc: PageSfc = {
    env,
    options,
    params: (options.params ?? []).map(camelize),
    page,
    includes,
    imports: new Map(),
    findComponent(source) {
      for (let own: Source | undefined = source; own; own = own.embed?.in) {
        const found = includesBySource.get(own);
        if (found) return found;
      }

      return page;
    },
  };

  for (const token of tokens) {
    const site = token.type === "vue_open" ? readIncludeSite(token) : undefined;
    if (!site) continue;

    const { file } = site.source;
    const display = `\`${toPosixPath(path.relative(path.dirname(env.file), file))}\``;
    const blocks = groupBlocks(site.blocks.map((block) => ({ ...block, source: site.source })));

    const include: PageComponent = readComponent(file, site.source, blocks, display);
    include.include = includes.length;
    include.host = sfc.findComponent(site.source.embed!.in);
    includes.push(include);
    includesBySource.set(site.source, include);
  }

  return sfc;
}

/**
 * The imports of a component are relative to its file: the page's, or the included file's, so the imports of an
 * included file's scripts resolve from it.
 */
export function generateComponentCode(
  component: PageComponent,
  { env, options, params, page, includes, imports }: PageSfc,
  written: Written,
  { setup = [], outputs = false }: { setup?: readonly string[]; outputs?: boolean } = {},
) {
  const { file, blocks, scripts } = component;
  const toSpecifier = (target: string) => {
    const relative = toPosixPath(path.relative(path.dirname(file), target));
    return relative.startsWith(".") ? relative : `./${relative}`;
  };

  const head: string[] = [];

  if (imports.size > 0) head.push(generateComponentImports(imports));

  head.push(...written.media);

  for (const { target, relative, name, local } of env.modules.values()) {
    const from = JSON.stringify(relative ? toSpecifier(target) : target);

    if (name === "default") {
      head.push(`import ${local} from ${from};`);
    } else {
      const imported = /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
      head.push(`import { ${imported} as ${local} } from ${from};`);
    }
  }

  const fileId = toPosixPath(path.relative(options.root, page.file));
  const pageId = options.module ?? fileId;

  for (const include of includes) {
    if (include.host !== component) continue;

    const query = formatIncludeQuery({ page: pageId, index: include.include!, outputs });
    const from = JSON.stringify(`${toSpecifier(include.file)}?${query}`);
    head.push(`import ${toIncludeTag(include.include!)} from ${from};`);
  }

  if (!outputs) {
    for (const [index, style] of blocks.styles.entries()) {
      const { attrs } = style;

      // `<style module>` is `$style`, and `<style module="name">` is `name`.
      const module = /\bmodule\b(?:=["']([^"']*)["'])?/.exec(attrs);
      const query = formatStyleQuery({
        index,
        // The style of an included file is compiled with the page that includes it, and the style of a page with the
        // module of its collection.
        page: component === page && pageId === fileId ? undefined : pageId,
        scoped: /\bscoped\b/.test(attrs),
        module: module !== null,
        lang: parseLang(attrs) ?? "css",
      });

      const from = JSON.stringify(`./${path.basename(file)}?${query}`);
      head.push(module ? `import ${module[1] || "$style"} from ${from};` : `import ${from};`);
    }
  }

  if (component === page && params.length > 0 && !scripts.ownProps) {
    const props = params.map((name) => `${name}: String`).join(", ");
    head.push(`const { ${params.join(", ")} } = defineProps({ ${props} });`);
  }

  head.push(...setup);

  if (written.runtime.size > 0) {
    const runtime: Record<string, string> = {};
    for (const name of written.runtime)
      runtime[name] = name === "computeHeadingKey" ? "_md_key" : name;
    head.push(generateAppImport(runtime));
  }

  if (written.base) head.push("const _md_base = import.meta.env.BASE_URL;");

  if (written.uiTexts)
    head.push(
      generateAppImport({ useUiTexts: "_md_useUiTexts" }),
      "const _md_uiTexts = _md_useUiTexts();",
    );

  if (written.links.length > 0)
    head.push(generateAppImport({ useLinks: "_md_useLinks" }), "const _md_link = _md_useLinks();");

  if (written.remoteImages.length > 0)
    head.push(
      generateAppImport({ useImageSizes: "_md_useImageSizes" }),
      "const _md_imageSize = _md_useImageSizes();",
    );

  for (const [value, name] of written.constants) head.push(`const ${name} = ${toCode(value)};`);

  const { lang } = blocks;
  // A component always has `<script setup>`, so its template reads the bindings of its scripts.
  head.push(blocks.setup?.block.content ?? "");
  const body = head.join("\n").trim() || "// the page";
  const parts: string[] = [];

  if (blocks.script) parts.push(blocks.script.block.raw);

  const attrs = blocks.setup?.block.attrs ?? (lang === "js" ? " setup" : ` lang="${lang}" setup`);
  parts.push(`<script${attrs}>\n${body}\n</script>`);
  for (const block of blocks.others) parts.push(block.raw);

  return {
    scripts: `${parts.join("\n")}\n`,
    styles: blocks.styles.map((block) => block.content),
  };
}
