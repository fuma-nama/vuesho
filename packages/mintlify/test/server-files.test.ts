import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, listen } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

// A site with the OpenAPI documents of a `docs.json`, whose built server reads that `docs.json` and the documents when it
// starts. `DOCS_PATH` names another `docs.json`, and `WITH_MINTLIFY` adds the plugin of the Mintlify project, which reads
// the `docs.json` at the root. Every page renders on demand.
const docs = (title: string) =>
  JSON.stringify({
    name: title,
    colors: { primary: "#000000" },
    navigation: { pages: ["index"] },
    api: { openapi: "openapi/main.yaml" },
  });
const files: Record<string, string> = {
  "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
  "docs.json": docs("Root"),
  "api/docs.json": docs("API"),
  "openapi/main.yaml": `openapi: 3.1.0
info: { title: Main, version: 1.0.0 }
paths:
  /things:
    get:
      operationId: listThings
      responses:
        "200":
          description: The things
          content:
            application/json:
              schema: { $ref: "./thing.yaml" }
`,
  "openapi/thing.yaml": "type: object\nproperties:\n  refMarkerField: { type: string }\n",
  "vuesho.config.ts": `import { createMintlify } from "@vuesho/mintlify";
import { createMintlifyOpenAPI } from "@vuesho/mintlify/openapi";
import { openapiPlugin } from "@vuesho/openapi";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const { openapi, proxy } = createMintlifyOpenAPI({ path: process.env.DOCS_PATH });
const plugins = [openapiPlugin({ proxy }), ...(process.env.WITH_MINTLIFY ? [createMintlify().plugin()] : [])];

export default createSite({
  docs: defineDocs().toSource(),
  openapi: openapi.staticSource({ baseDir: "openapi" }),
}).plugins(...plugins);
`,
  "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { preset: "node-server", routeRules: { "/**": { prerender: false } } },
});
`,
};

let root: string;
let copies: string;
beforeAll(async () => {
  root = await createProject(files, ["@vuesho/mintlify", "@vuesho/openapi"]);
  copies = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-mintlify-copies-")));
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(copies, { recursive: true, force: true });
});

/** Builds the site, then serves a copy of its output alone, without the project, and gives the page of the operation. */
async function serveAlone(name: string, env: NodeJS.ProcessEnv) {
  build(root, env);
  const copy = path.join(copies, name);
  cpSync(path.join(root, ".output"), copy, { recursive: true });
  const url = await listen([path.join(copy, "server/index.mjs")], env);
  return (await fetch(new URL("/openapi/listThings", url))).text();
}

test("a built server has the `docs.json` of `createMintlifyOpenAPI()` and its documents, without the Mintlify plugin", async () => {
  expect(await serveAlone("alone", {})).toContain("refMarkerField");
}, 120_000);

test("a built server has the `docs.json` that `createMintlifyOpenAPI()` reads from another path, beside the Mintlify plugin", async () => {
  const env = { DOCS_PATH: "api/docs.json", WITH_MINTLIFY: "1" };
  expect(await serveAlone("other-path", env)).toContain("refMarkerField");
}, 120_000);
