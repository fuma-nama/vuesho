// The remark of Fumadocs, which the tests compare the compiler's ids with: remark and its plugins are dependencies of
// `fumadocs-core`, so they load as Fumadocs loads them, with the installed versions.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const core = createRequire(import.meta.url).resolve("fumadocs-core/package.json");
const load = async (specifier: string) =>
  import(pathToFileURL(createRequire(core).resolve(specifier)).href);

/** Reads `$…$` as inline math, a node without children whose value is the TeX, as remark-math does. */
function remarkInlineMath() {
  return (tree: any) => {
    const visit = (node: any) => {
      if (!node.children) return;
      node.children = node.children.flatMap((child: any) => {
        if (child.type !== "text") return (visit(child), [child]);
        return (child.value as string)
          .split(/(\$[^$]+\$)/)
          .filter(Boolean)
          .map((part) =>
            /^\$[^$]+\$$/.test(part)
              ? { type: "inlineMath", value: part.slice(1, -1) }
              : { type: "text", value: part },
          );
      });
    };
    visit(tree);
  };
}

/** Parses Markdown with remark and inline math, into a tree of mdast. */
export async function parseMarkdown(source: string): Promise<any> {
  const { remark } = await load("remark");
  const processor = remark().use(remarkInlineMath);
  return processor.run(processor.parse(source));
}

/**
 * The ids that `remarkBlockId` of Fumadocs gives the blocks of `test/fixtures/block-ids.md`, as `tag#id` in the order
 * of the document, through remark-gfm, inline math and remark-rehype.
 */
export async function blockIds(): Promise<string[]> {
  const [{ remark }, { default: remarkGfm }, { default: remarkRehype }, { remarkBlockId }] =
    await Promise.all([
      load("remark"),
      load("remark-gfm"),
      load("remark-rehype"),
      load("fumadocs-core/mdx-plugins/remark-block-id"),
    ]);
  const processor = remark()
    .use(remarkGfm)
    .use(remarkInlineMath)
    .use(remarkBlockId)
    .use(remarkRehype);
  const source = readFileSync(path.join(import.meta.dirname, "../fixtures/block-ids.md"), "utf8");
  const ids: string[] = [];
  const walk = (node: any) => {
    if (node.type === "element" && node.properties?.["data-block"] !== undefined) {
      ids.push(`${node.tagName}#${node.properties.id}`);
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(await processor.run(processor.parse(source)));
  return ids;
}
