// A story of `defineStory()` in `vuesho dev` and in Chrome: the page renders it and hydrates, and an edit of the
// component's types gives the open page its new controls. Run `pnpm build` first, since the server runs the builds.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test } from "vitest";
import { cli, listen } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";
import { launchBrowser } from "@vuesho/testing/browser";

const pkg = fileURLToPath(new URL("..", import.meta.url));
const notice = readFileSync(path.join(pkg, "test/fixtures/components/Notice.vue"), "utf8");

test(
  "a story of `defineStory()` renders and hydrates in the dev server, and takes the new types of its component",
  { timeout: 180_000 },
  async () => {
    const root = await writeProject(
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
        "src/components/content/NoticeStory.ts":
          'export { NoticeStory as default } from "../../stories";\n',
        "src/stories.ts": `import { defineStory } from "@vuesho/story/client";
import Notice from "./Notice.vue";

export const NoticeStory = defineStory(Notice, { displayName: "Notice", args: { initial: { text: "Dev" } } });
`,
        "src/Notice.vue": notice,
        "content/index.md": "---\ntitle: Notice\n---\n\n<NoticeStory />\n",
      },
      undefined,
      ["@vuesho/story"],
    );
    // The packages are links outside the project, so the dev server must be allowed to read them.
    const allow = JSON.stringify([root, path.resolve(pkg, "../..")]);
    writeFileSync(
      path.join(root, "vite.config.mjs"),
      `import vuesho from "vuesho/vite";\n\nexport default { plugins: [vuesho()], server: { fs: { allow: ${allow} } } };\n`,
    );
    const url = await listen([cli, "dev", root]);
    const browser = await launchBrowser();
    onTestFinished(() => browser.close());
    const page = await browser.open();
    await page.addInitScript(`document.addEventListener("readystatechange", () => {
      if (document.readyState === "interactive") window.__server = document.querySelector(".notice");
    });`);

    await page.goto(url.href);
    await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");
    expect(
      await page.evaluate(
        "!!window.__server && document.querySelector('.notice') === window.__server",
      ),
    ).toBe(true);
    await page.waitForText(".notice", "Dev");
    expect(await page.evaluate(`!!document.querySelector('[title="level"]')`)).toBe(true);
    expect(page.problems).toEqual([]);

    // A new prop of the component is a new control of the story, once the module of the story compiles again.
    writeFileSync(
      path.join(root, "src/Notice.vue"),
      notice.replace("  text: string;\n", "  text: string;\n  tone?: string;\n"),
    );
    await page.waitFor(`!!document.querySelector('[title="tone"]')`, "the control of the new prop");
    expect(page.problems).toEqual([]);
  },
);
