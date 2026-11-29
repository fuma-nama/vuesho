import path from "node:path";
import { expect, test } from "vitest";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";

test('a collection is a source of its pages and meta files, and one of `type: "meta"` of its data files, validated', async () => {
  // A route of a plugin returns the files of the sources, as the server of the site evaluates them.
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
const authors = defineCollections({ type: "meta", dir: "authors" });

export default createSite(docs.toSource({ baseDir: "docs" })).plugins({
  name: "files",
  routes({ createApi }) {
    createApi({
      path: "/api/files",
      GET: () => {
        const source = docs.toSource({ baseDir: "docs" });
        return Response.json({ baseDir: source.baseDir, docs: source.files, authors: authors.toSource().files });
      },
    });
  },
});
`,
    "content/index.md": "---\ntitle: Home\n---\n",
    "content/guide/meta.json": '{ "title": "Guide" }',
    "authors/fuma.json": '{ "title": "Fuma", "url": "https://fuma.dev" }',
  });
  const origin = await listenDev(await startDev(root));
  const response = await fetch(`${origin}/api/files`);
  // The built-in schema of meta files leaves out the fields it doesn't list, like `url`.
  expect(await response.json()).toEqual({
    baseDir: "docs",
    docs: [
      {
        type: "page",
        path: "index.md",
        absolutePath: path.join(root, "content/index.md"),
        data: { title: "Home" },
      },
      {
        type: "meta",
        path: "guide/meta.json",
        absolutePath: path.join(root, "content/guide/meta.json"),
        data: { title: "Guide" },
      },
    ],
    authors: [
      {
        type: "meta",
        path: "fuma.json",
        absolutePath: path.join(root, "authors/fuma.json"),
        data: { title: "Fuma" },
      },
    ],
  });
});
