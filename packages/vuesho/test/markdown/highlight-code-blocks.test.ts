import type { ShikiTransformer } from "@shikijs/types";
import markdownIt from "markdown-it";
import { expect, test, vi } from "vitest";
import { createHighlights } from "../../src/highlight/index";
import { highlightCodeBlocks } from "../../src/markdown/index";
import { createSite } from "../../src/site/site";
import { serve } from "@vuesho/testing/serve";

const block = "const a = 1; // [!code highlight]\n";
const source = '```ts title="app.ts"\n' + block + "```\n\n```ts\n" + block + "```\n";

async function render(options?: Parameters<typeof highlightCodeBlocks>[2]) {
  const md = markdownIt();
  const tokens = md.parse(source, {});
  const highlight = await highlightCodeBlocks(md, tokens, options);
  return md.renderer.render(tokens, { ...md.options, highlight }, {});
}

test("a code block keeps the meta of its info and the notations of Fumadocs", async () => {
  const html = await render();
  const [first, second] = html.split("</pre>");
  expect(first).toContain('title="app.ts"');
  expect(first).toContain("highlighted");
  expect(second).not.toContain('title="app.ts"');
});

test("on the server of a site, the transformers of the site run, with their `_fd_prepare` hooks first", async () => {
  const prepared: number[] = [];
  const transformer: ShikiTransformer = {
    name: "site",
    async _fd_prepare(_code, options) {
      prepared.push(options.meta!._position as number);
      return ["rust"];
    },
    pre(node) {
      node.properties["data-site"] = "";
    },
  };
  const site = createSite({ files: [] })
    .plugins({
      name: "rendered",
      routes({ createApi }) {
        createApi({ path: "/api/code", GET: async () => new Response(await render()) });
      },
    })
    .config({ markdown: { highlight: { transformers: [transformer] } } });

  const html = await (await serve(site)("/api/code")).text();
  expect(html).toContain("data-site");
  expect(prepared).toEqual([0, 1]);
});

test("`highlighter` replaces the site's", async () => {
  const highlighter = createHighlights();
  const codeToHast = vi.spyOn(highlighter, "codeToHast");
  await render({ highlighter });
  expect(codeToHast).toHaveBeenCalledTimes(2);
});
