// These tests build a site with the `vuesho` binary from the builds of the packages, so run `pnpm build` first.
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runVuesho } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("..", import.meta.url));
let root: string;
const read = (file: string) => readFileSync(path.join(root, ".output/public", file), "utf8");

const spec = `openapi: 3.1.0
info: { title: Notes, version: "1" }
paths:
  /notes:
    get:
      operationId: listNotes
      summary: List notes
      responses:
        "200": { description: The notes }
webhooks:
  noteCreated:
    post:
      summary: Note created
      requestBody:
        content:
          application/json:
            schema: { type: object, properties: { id: { type: string } } }
      responses:
        "200": { description: Received }
`;

const config = (plugins: string) => `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { createOpenAPI, openapiPlugin } from "@vuesho/openapi";

const docs = defineDocs();
const openapi = createOpenAPI({ input: { notes: "./notes.yaml" } });
// Another document of the same ID, in a source of its own.
const other = createOpenAPI({ input: { notes: "./other/notes.yaml" } });

export default createSite({
  docs: docs.toSource(),
  api: await openapi.staticSource({ baseDir: "api" }),
  other: await other.staticSource({ baseDir: "other" }),
}).plugins(${plugins});
`;

/** Writes a site with the pages of the document and `vuesho.config.ts`, in a new folder, and builds it. */
async function buildSite(vueshoConfig: string) {
  const dir = await createProject(
    {
      "notes.yaml": spec,
      "other/notes.yaml": spec.replace("The notes", "Other notes"),
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@vuesho/openapi": "*", vuesho: "*" },
      }),
      "vuesho.config.ts": vueshoConfig,
      "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
    },
    ["@vuesho/openapi"],
  );
  const result = runVuesho(["build", dir]);
  return { dir, result };
}

beforeAll(async () => {
  expect(existsSync(path.join(pkg, "dist/client.js")), "build the packages first: pnpm build").toBe(
    true,
  );
  const { dir, result } = await buildSite(config("openapiPlugin(), recommendedPreset()"));
  root = dir;
  expect(result.status, result.log).toBe(0);
}, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("a page of the document has the Markdown of its operation, in llms-full.txt too", () => {
  expect(read("api/listNotes.md")).toContain("`GET /notes`");
  // A webhook without an `operationId` is named by its slug, in lowercase.
  expect(read("api/notecreated.md")).toContain(
    "export interface NoteCreatedRequestBody {\n  id?: string;\n}",
  );
  expect(read("llms-full.txt")).toContain("`GET /notes`");
});

test("two documents of one ID in two sources each render on their pages, from data routes of their own", () => {
  expect(read("api/listNotes/index.html")).toContain("The notes");
  expect(read("api/listNotes/index.html")).not.toContain("Other notes");
  expect(read("other/listNotes/index.html")).toContain("Other notes");
  expect(read("other/listNotes/index.html")).not.toContain("The notes");
  const responseOf = (file: string) =>
    JSON.parse(read(file)).document.paths["/notes"].get.responses["200"].description;
  expect(responseOf("_openapi/api/notes.json")).toBe("The notes");
  expect(responseOf("_openapi/other/notes.json")).toBe("Other notes");
});

test("the generator of TypeScript types is in one chunk of the browser, which no page loads before it is used", () => {
  const assets = readdirSync(path.join(root, ".output/public/assets")).filter((file) =>
    file.endsWith(".js"),
  );
  // These are two texts of the code that `@fumari/json-schema-ts` writes.
  const generators = assets.filter((file) => {
    const code = read(`assets/${file}`);
    return code.includes("Record<string, never>") && code.includes("@example ");
  });
  expect(generators).toHaveLength(1);
  for (const page of ["index.html", "api/listNotes/index.html", "api/notecreated/index.html"]) {
    expect(read(page)).not.toContain(generators[0]);
  }
  const imports = assets.filter((file) => read(`assets/${file}`).includes(generators[0]!));
  expect(imports).not.toHaveLength(0);
  for (const file of imports) {
    expect(read(`assets/${file}`)).toMatch(
      new RegExp(`import\\([^)]*${generators[0]!.replaceAll(".", "\\.")}`),
    );
  }
});
