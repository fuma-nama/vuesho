import MagicString from "magic-string";
import type { Program } from "estree";
import type { Nodes, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { mdxjs } from "micromark-extension-mdxjs";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

interface ConvertIssue {
  line: number;
  message: string;
}

interface IncludedSnippet {
  file: string;
  props: string[];
}

interface ConvertResult {
  markdown?: string;
  issues: ConvertIssue[];
  snippets: IncludedSnippet[];
}

const REACT_ATTRIBUTES: Record<string, string> = { className: "class", htmlFor: "for" };

const INCLUDE_ATTRIBUTES = ["cwd", "lang", "meta"];

const COMMENT_ONLY_EXPRESSION = /^\s*\/\*[\s\S]*\*\/\s*$/;

const escapeQuotes = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

function hasJsx(program: Program | undefined): boolean {
  let found = false;
  const visit = (value: unknown) => {
    if (found || typeof value !== "object" || value === null) return;
    if (Array.isArray(value)) return value.forEach(visit);

    const { type } = value as { type?: unknown };
    if (type === "JSXElement" || type === "JSXFragment") {
      found = true;
      return;
    }

    for (const child of Object.values(value)) visit(child);
  };
  visit(program?.body);

  return found;
}

export function convertMdx(source: string): ConvertResult {
  const issues: ConvertIssue[] = [];
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(source)?.[0] ?? "";
  const body = source.slice(frontmatter.length);
  const lineOffset = frontmatter.split("\n").length - 1;

  let tree: Root;
  try {
    tree = fromMarkdown(body, { extensions: [mdxjs()], mdastExtensions: [mdxFromMarkdown()] });
  } catch (error) {
    const place = (error as { line?: number }).line;
    const line = (place ?? 1) + lineOffset;
    return {
      issues: [{ line, message: `It isn't valid MDX: ${(error as Error).message}` }],
      snippets: [],
    };
  }

  const output = new MagicString(body);
  const imports: string[] = [];
  const exports: string[] = [];
  const report = (node: { position?: { start: { line: number } } }, message: string) =>
    issues.push({ line: (node.position?.start.line ?? 1) + lineOffset, message });
  const snippetFiles = new Map<string, string>();
  const snippets: IncludedSnippet[] = [];

  const visit = (node: Nodes) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;

    switch (node.type) {
      case "mdxjsEsm": {
        for (const statement of node.data?.estree?.body ?? []) {
          const [from, to] = statement.range!;
          const code = body.slice(from, to);
          if (statement.type !== "ImportDeclaration") {
            exports.push(code);
            continue;
          }

          const source = String(statement.source.value);
          if (/\.(jsx|tsx|js|ts)$/.test(source)) {
            report(
              node,
              `\`${source}\` is a React component, which a page of Vuesho renders as a Vue component.`,
            );
          }
          if (!source.endsWith(".mdx")) {
            imports.push(code);
            continue;
          }

          const markdownFile = source.replace(/\.mdx$/, ".md");
          const named: string[] = [];
          for (const specifier of statement.specifiers) {
            if (specifier.type === "ImportDefaultSpecifier") {
              snippetFiles.set(specifier.local.name, markdownFile);
            } else {
              named.push(body.slice(...specifier.range!));
            }
          }
          if (named.length > 0) {
            imports.push(`import { ${named.join(", ")} } from ${JSON.stringify(markdownFile)};`);
          }
        }

        output.remove(start!, end!);
        return;
      }
      case "mdxFlowExpression":
      case "mdxTextExpression": {
        if (COMMENT_ONLY_EXPRESSION.test(node.value)) {
          output.overwrite(start!, end!, `<!-- ${node.value.trim().slice(2, -2).trim()} -->`);
        } else if (hasJsx(node.data?.estree ?? undefined)) {
          report(node, `\`{${node.value}}\` holds JSX, which a template of Vue can't hold.`);
        } else {
          output.overwrite(start!, end!, `{{ ${node.value.trim()} }}`);
        }
        return;
      }
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement": {
        const snippet = node.name === null ? undefined : snippetFiles.get(node.name);
        if (snippet) {
          const name = node.name!;
          const closed = body.slice(start, end).trimEnd().endsWith("/>");
          if (node.type === "mdxJsxTextElement" || !closed) {
            report(
              node,
              `\`<${name}>\` is a snippet ${closed ? "inside a paragraph" : "with content"}, which an include can't be: put it on a line of its own, without content.`,
            );
          } else {
            const props: string[] = [];
            for (const attribute of node.attributes) {
              if (
                attribute.type !== "mdxJsxExpressionAttribute" &&
                !INCLUDE_ATTRIBUTES.includes(attribute.name)
              ) {
                props.push(attribute.name);
                continue;
              }

              const given =
                attribute.type === "mdxJsxExpressionAttribute"
                  ? "a spread"
                  : `\`${attribute.name}\``;
              report(
                node,
                `\`<${name}>\` gives its snippet ${given}, which an include takes as its own: give the values one by one, under other names.`,
              );
            }

            const root = snippet.startsWith("/");
            output.overwrite(
              start! + 1,
              start! + 1 + name.length,
              root ? "include cwd" : "include",
            );
            let selfClosingEnd = body.lastIndexOf("/>", end);
            while (/\s/.test(body[selfClosingEnd - 1]!)) selfClosingEnd--;
            output.overwrite(
              selfClosingEnd,
              end!,
              `>${root ? snippet.slice(1) : snippet}</include>`,
            );
            snippets.push({ file: snippet, props });
          }
        }

        const isFragment = node.name === null;
        if (isFragment) {
          output.overwrite(start!, start! + 2, "<template>");
          output.overwrite(end! - 3, end!, "</template>");
        }

        for (const attribute of node.attributes) {
          const from = attribute.position?.start.offset;
          const to = attribute.position?.end.offset;
          if (from === undefined || to === undefined) continue;

          if (attribute.type === "mdxJsxExpressionAttribute") {
            const spread = attribute.value.replace(/^\s*\.\.\./, "").trim();
            output.overwrite(from, to, `v-bind="${escapeQuotes(spread)}"`);
            continue;
          }

          const name = REACT_ATTRIBUTES[attribute.name] ?? attribute.name;
          const { value } = attribute;
          if (value !== null && typeof value === "object") {
            if (hasJsx(value.data?.estree ?? undefined)) {
              report(
                node,
                `\`${attribute.name}\` of \`<${node.name}>\` is JSX, which a prop of Vue takes as a slot.`,
              );
            } else {
              output.overwrite(from, to, `:${name}="${escapeQuotes(value.value.trim())}"`);
            }
          } else if (name !== attribute.name) {
            output.overwrite(from, from + attribute.name.length, name);
          }
        }
        break;
      }
    }

    if ("children" in node) {
      for (const child of node.children) visit(child as Nodes);
    }
  };

  visit(tree);

  const scripts = [
    exports.length > 0 ? `<script>\n${exports.join("\n")}\n</script>` : "",
    imports.length > 0 ? `<script setup>\n${imports.join("\n")}\n</script>` : "",
  ].filter(Boolean);
  const content = output.toString().trim();
  const markdown = [content, ...scripts].filter(Boolean).join("\n\n") + "\n";

  return {
    markdown: frontmatter && content ? `${frontmatter}\n${markdown}` : frontmatter + markdown,
    issues,
    snippets,
  };
}

async function listMdxFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;

    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listMdxFiles(file)));
    else if (entry.name.endsWith(".mdx")) out.push(file);
  }

  return out;
}

export async function convertPages(
  folders: readonly string[],
  log: (message: string) => void,
  root = process.cwd(),
): Promise<{ converted: number; failed: number }> {
  let converted = 0;
  let failed = 0;
  const props = new Map<string, Set<string>>();
  const dirs = folders.filter((dir) => existsSync(dir));
  const files = (await Promise.all(dirs.map(listMdxFiles))).flat();

  for (const file of files) {
    const { markdown, issues, snippets } = convertMdx(await readFile(file, "utf8"));

    for (const snippet of snippets) {
      const target = snippet.file.startsWith("/")
        ? path.resolve(root, snippet.file.slice(1))
        : path.resolve(path.dirname(file), snippet.file);
      const names = props.get(target) ?? new Set();
      for (const name of snippet.props) names.add(name);
      props.set(target, names);
    }

    const name = path.relative(root, file);
    for (const { line, message } of issues) log(`${name}:${line}: ${message}`);

    const target = file.replace(/\.mdx$/, ".md");
    if (markdown === undefined) {
      failed++;
      continue;
    }
    if (existsSync(target)) {
      log(`${name}: ${path.basename(target)} exists already, so it is left as it is.`);
      failed++;
      continue;
    }

    await writeFile(target, markdown);
    await rm(file);
    converted++;
  }

  for (const [file, names] of props) {
    if (names.size === 0 || !existsSync(file)) continue;

    const text = await readFile(file, "utf8");
    const declare = `defineProps([${[...names].map((name) => JSON.stringify(name)).join(", ")}]);`;
    const setup = /<script setup\b[^>]*>\r?\n/.exec(text);
    const declared = setup
      ? text.replace(setup[0], `${setup[0]}${declare}\n`)
      : `${text.trimEnd()}\n\n<script setup>\n${declare}\n</script>\n`;
    await writeFile(file, declared);
  }

  return { converted, failed };
}
