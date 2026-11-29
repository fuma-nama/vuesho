// These tests build a site with the `vuesho` binary from the builds of the packages, so run `pnpm build` first.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, expect, test } from "vitest";
import { build } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("..", import.meta.url));

/** Writes a site whose home page is `page`, with the component of the stories in `src/Notice.vue`, and builds it. */
async function buildSite(page: string) {
  const dir = await writeProject(
    {
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@vuesho/story": "*", vuesho: "*" },
      }),
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { storyPlugin } from "@vuesho/story";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(storyPlugin());
`,
      "src/Notice.vue": readFileSync(path.join(pkg, "test/fixtures/components/Notice.vue"), "utf8"),
      "content/index.md": `---\ntitle: Notice\n---\n\n${page}\n`,
    },
    undefined,
    ["@vuesho/story"],
  );
  build(dir);
  return dir;
}

beforeAll(() => {
  expect(existsSync(path.join(pkg, "dist/index.js")), "build the packages first: pnpm build").toBe(
    true,
  );
});

test("the page of a story renders the component and its controls on the server", async () => {
  const dir = await buildSite(
    `<auto-story path="../src/Notice.vue" display-name="Notice" :args="{ initial: { text: 'Built', '#default': '!' } }" />`,
  );
  // The comments of fragments go, which hydration reads.
  const html = readFileSync(path.join(dir, ".output/public/index.html"), "utf8").replaceAll(
    /<!--[^]*?-->/g,
    "",
  );
  expect(html).toContain('<p class="notice">Built!</p>');
  for (const name of ["text", "level", "value", "items", "broken", "#default"]) {
    expect(html).toContain(`title="${name}"`);
  }
  // The stylesheet of the plugin joins the one compile of the stylesheet of the site, like the grid of a row.
  const styles = readdirSync(path.join(dir, ".output/public/assets"))
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(path.join(dir, ".output/public/assets", file), "utf8"));
  expect(styles.some((css) => css.includes("minmax(9rem,1fr)"))).toBe(true);
}, 120_000);

test("a story of `defineStory()` renders on a page, and the Markdown of the page has its table", async () => {
  const dir = await writeProject(
    {
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@vuesho/story": "*", vuesho: "*" },
      }),
      "vuesho.config.ts": `import { createSite, llmsPlugin } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { storyPlugin } from "@vuesho/story";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(storyPlugin(), llmsPlugin());
`,
      "src/components/content/NoticeStory.ts":
        'export { NoticeStory as default } from "../../stories";\n',
      "src/stories.ts": `import { defineStory } from "@vuesho/story/client";
import Notice from "./Notice.vue";

export const NoticeStory = defineStory(Notice, {
  displayName: "Notice",
  args: { initial: { text: "Built", "#default": "!" } },
});
`,
      "src/Notice.vue": readFileSync(path.join(pkg, "test/fixtures/components/Notice.vue"), "utf8"),
      "content/index.md": "---\ntitle: Notice\n---\n\n<NoticeStory />\n",
    },
    undefined,
    ["@vuesho/story"],
  );
  build(dir);
  const out = path.join(dir, ".output/public");
  const html = readFileSync(path.join(out, "index.html"), "utf8").replaceAll(/<!--[^]*?-->/g, "");
  expect(html).toContain('<p class="notice">Built!</p>');
  expect(html).toContain('title="level"');
  expect(readFileSync(path.join(out, "index.md"), "utf8")).toContain(
    "**Notice**\n\n| Prop        | Type               |\n| ----------- | ------------------ |\n| `text`      | `string`           |",
  );
}, 120_000);
