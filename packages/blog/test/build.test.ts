// These tests build a site with the `vuesho` binary from the builds of the packages, so run `pnpm build` first.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, expect, test } from "vitest";
import { build } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("..", import.meta.url));

beforeAll(() => {
  expect(existsSync(path.join(pkg, "dist/index.js")), "build the packages first: pnpm build").toBe(
    true,
  );
});

test(
  "a post can also be a page of the docs, whose collection lists the folder of the blog",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(
      {
        "package.json": JSON.stringify({
          type: "module",
          dependencies: { "@vuesho/blog": "*", vuesho: "*" },
        }),
        "vuesho.config.ts": `import { blogPlugin } from "@vuesho/blog";
import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

// the docs list \`content/blog\` too, whose post is the page \`/blog/hello\` of the docs and \`/posts/hello\` of the blog
const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "content/blog" });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "posts" }) }).plugins(
  blogPlugin({ source: "blog" }),
);
`,
        "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
        "content/blog/hello.md": "---\ntitle: Hello\ndate: 2026-11-01\n---\n\nOur blog is open.\n",
      },
      undefined,
      ["@vuesho/blog"],
    );
    build(root);
    const html = (url: string) =>
      readFileSync(path.join(root, ".output/public", url, "index.html"), "utf8");
    const docsPage = html("blog/hello");
    expect(docsPage).toContain("<title>Hello</title>");
    expect(docsPage).toContain("Our blog is open.");
    expect(docsPage).toContain('id="nd-docs-layout"');
    const post = html("posts/hello");
    expect(post).toContain("<title>Hello</title>");
    expect(post).toContain("Our blog is open.");
    expect(post).toContain('id="nd-home-layout"');
  },
);
