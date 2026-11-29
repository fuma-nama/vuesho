import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { evaluateConfig } from "../../src/vite/config";
import { build } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";
import { withNodeStackTraces } from "../stack-traces";

const readBuildPlugins = (root: string) =>
  evaluateConfig({ root, config: path.join(root, "vuesho.config.ts"), isDev: true });

test("the build runs the config once, also for a plugin created from the site, then once per change", async () => {
  const config = (plugins: string) => `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { counted } from "./counted";

const docs = defineDocs();
const notes = { files: [], notes: true };

export default createSite({ docs: docs.toSource(), notes }).plugins(counted({ name: "acme" }), ${plugins});
`;
  const root = await writeProject({
    "vuesho.config.ts": config(`{ name: "plain", theme: "acme/plain" }`),
    // This module logs each run, so the test can count the runs of the config.
    "counted.ts": `import { appendFileSync } from "node:fs";\nappendFileSync(new URL("./runs.log", import.meta.url), "run\\n");\nexport const counted = (value) => value;\n`,
  });
  const runs = async () =>
    (await readFile(path.join(root, "runs.log"), "utf8")).split("\n").length - 1;

  const plain = readBuildPlugins(root);
  expect((await plain.getBuildPlugins()).themes).toEqual([
    { plugin: "plain", module: "acme/plain" },
  ]);
  expect(await runs()).toBe(1);

  await writeFile(
    path.join(root, "vuesho.config.ts"),
    config(
      `(site) => ({ name: "notes", theme: site.getSources().get("notes").notes ? "acme/notes" : "acme/plain" })`,
    ),
  );
  const fromSite = readBuildPlugins(root);
  expect((await fromSite.getBuildPlugins()).themes).toEqual([
    { plugin: "notes", module: "acme/notes" },
  ]);
  expect(await runs()).toBe(2);

  expect(fromSite.invalidate(path.join(root, "counted.ts"))).toBe(true);
  await fromSite.getBuildPlugins();
  expect(await runs()).toBe(3);
});

test("a plugin created from the site reads the data collections of the content, and fails on the pages of a collection, naming them and where it is written", async () => {
  const config = (theme: string) =>
    writeProject(
      {
        "authors/fuma.yaml": "name: Fuma Nama\n",
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";
import { z } from "zod";

const docs = defineDocs();
const authors = defineCollections({ type: "meta", dir: "authors", schema: z.object({ name: z.string() }) });

export default createSite({ docs: docs.toSource({ baseDir: "docs" }), authors: authors.toSource() }).plugins(
  [(site) => ({ name: "acme", theme: ${theme} })],
);
`,
        "content/index.md": "---\ntitle: Home\n---\n",
      },
      undefined,
      ["zod"],
    );

  const read = await config(
    `\`acme/\${site.getSources().get("docs").baseDir}/\${site.getSources().get("authors").files[0].data.name}\``,
  );
  expect((await readBuildPlugins(read).getBuildPlugins()).themes).toEqual([
    { plugin: "acme", module: "acme/docs/Fuma Nama" },
  ]);

  const pages = await config(`String(site.getSources().get("docs").files().length)`);
  await withNodeStackTraces(() =>
    expect(readBuildPlugins(pages).getBuildPlugins()).rejects.toThrow(
      '[Vuesho] vuesho.config.ts:9:75: the collection "content" holds pages, which the build reads only after the config runs, since their frontmatter fields come from the plugins: read its pages in a hook of a plugin, like `this.getPages()`',
    ),
  );
});

test("a content that fails fails the build, naming where the config runs it", async () => {
  const config = (code: string) =>
    writeProject({
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
const broken = () => {
  throw new Error("no content");
};
${code}
`,
    });

  await withNodeStackTraces(async () => {
    await expect(
      readBuildPlugins(
        await config(`export default createSite(broken()).plugins({ name: "acme" });`),
      ).getBuildPlugins(),
    ).rejects.toThrow(
      "[Vuesho] vuesho.config.ts:5:27: running it for the build failed: no content",
    );
    await expect(
      readBuildPlugins(
        await config(
          `const posts = await Promise.reject(new Error("the source ran"));\nexport default createSite({ files: posts });`,
        ),
      ).getBuildPlugins(),
    ).rejects.toThrow(
      "[Vuesho] vuesho.config.ts:5:36: running it for the build failed: the source ran",
    );
  });
});

test(
  "the config reads the variables of `.env` from its first run, so the build has the plugins it creates from them, as the server does",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      ".env": "DOCS_EXTRA=on\n",
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
const extra = {
  name: "site:extra",
  async build({ emitFile }) {
    await emitFile("extra.txt", "extra");
  },
};

export default createSite(docs.toSource()).plugins(...(process.env.DOCS_EXTRA === "on" ? [extra] : []));
`,
    });

    build(root);
    expect(readFileSync(path.join(root, ".output/public/extra.txt"), "utf8")).toBe("extra");
  },
);
