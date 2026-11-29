import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { build } from "@vuesho/testing/cli";
import { groupCleanup, listenDev, startDev, writeProject } from "@vuesho/testing/project";

// `vitePlugins` of a plugin gives Vite plugins for the modules of the site, in the dev server and in the build.

const config = (plugins: string) => `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(${plugins});
`;

const answer = `{
  name: "site:answer",
  vitePlugins: () => ({
    name: "answer",
    transform: (code, id) => (id.endsWith("answer.ts") ? code.replace("__ANSWER__", "42") : undefined),
  }),
}`;

const files = {
  "content/index.md":
    '---\ntitle: Home\n---\n\nThe answer is {{ answer }}.\n\n<script setup>\nimport { answer } from "../src/answer";\n</script>\n',
  "src/answer.ts": 'export const answer = "__ANSWER__";\n',
  "vuesho.config.ts": config(answer),
};

test(
  "a plugin's Vite plugin transforms a module of the site in the build",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(files);
    build(root);
    const html = readFileSync(path.join(root, ".output/public/index.html"), "utf8");
    expect(html).toContain("The answer is 42.");
  },
);

test(
  "a plugin's Vite plugin transforms a module in the dev server, which restarts once the config gives no Vite plugin",
  { timeout: 120_000 },
  async () => {
    const { cleanup, undo } = groupCleanup();
    onTestFinished(undo);
    const root = await writeProject(files, cleanup);
    const server = await startDev(root, undefined, { cleanup });
    const origin = await listenDev(server, cleanup);
    const page = async () => (await fetch(`${origin}/`)).text();
    expect(await page()).toContain("The answer is 42.");

    // The server of the tests has no watcher, so the test tells it of the change, as Vite's watcher does.
    const restart = vi.spyOn(server, "restart").mockResolvedValue();
    const changed = path.join(root, "vuesho.config.ts");
    writeFileSync(changed, config(""));
    await server.environments.client.pluginContainer.watchChange(changed, { event: "update" });
    expect(restart).toHaveBeenCalledOnce();
  },
);
