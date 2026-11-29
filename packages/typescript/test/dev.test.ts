import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { startDev, writeProject } from "@vuesho/testing/project";

// A page of a site in development, compiled by its dev server.
test("an edit of a file a table reads compiles its page again", async () => {
  const root = await writeProject(
    {
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { autoTypeTablePlugin } from "@vuesho/typescript";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(autoTypeTablePlugin());
`,
      "content/index.md":
        '---\ntitle: Home\n---\n\n<auto-type-table path="../props.ts" name="Props" />\n',
      "props.ts":
        'import type { Size } from "./size";\n\nexport interface Props {\n  size: Size;\n}\n',
      "size.ts": 'export type Size = "small";\n',
    },
    undefined,
    ["@vuesho/typescript"],
  );
  const server = await startDev(root);
  const page = path.join(root, "content/index.md");
  // The Markdown of the table, in the outputs component of the page, which the server of the site loads.
  const markdown = async () => {
    const outputs = `${page}?vuesho-outputs`;
    const { code } = (await server.environments.ssr.transformRequest(outputs))!;
    const literal = /"### Props(?:[^"\\]|\\.)*"/.exec(code)![0];
    return `${(JSON.parse(literal) as string).trim()}\n`;
  };
  const table = (size: string) =>
    "### Props\n\n| Prop   | Type      | Description |\n| ------ | --------- | ----------- |\n" +
    `| \`size\` | \`"${size}"\` |             |\n`;
  expect(await markdown()).toBe(table("small"));

  // an edit of the file that the file of the table imports
  const size = path.join(root, "size.ts");
  await writeFile(size, 'export type Size = "large";\n');
  // The server has no watcher of its own, so the test tells it of the change, which it handles asynchronously.
  server.watcher.emit("change", size);
  await vi.waitFor(async () => expect(await markdown()).toBe(table("large")), { timeout: 10_000 });
});
