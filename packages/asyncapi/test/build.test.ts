// These tests build a site with the `vuesho` binary from the builds of the packages, so run `pnpm build` first.
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runVuesho } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("..", import.meta.url));
let root: string;
const read = (file: string) => readFileSync(path.join(root, ".output/public", file), "utf8");

const spec = `asyncapi: 3.0.0
info: { title: Chat, version: "1" }
servers:
  local: { host: "localhost:8080", protocol: ws }
channels:
  room:
    address: /rooms/{roomId}
    parameters:
      roomId: { enum: [general, random] }
    messages:
      said:
        title: Said
        payload:
          type: object
          properties:
            text: { type: string }
operations:
  onSaid:
    action: send
    title: On said
    channel: { $ref: "#/channels/room" }
    messages: [{ $ref: "#/channels/room/messages/said" }]
`;

const config = (plugins: string) => `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { asyncapiPlugin, createAsyncAPI } from "@vuesho/asyncapi";

const docs = defineDocs();
const asyncapi = createAsyncAPI({ input: { chat: "./chat.yaml" } });

export default createSite({
  docs: docs.toSource(),
  api: await asyncapi.staticSource({ baseDir: "api" }),
}).plugins(${plugins});
`;

/** Writes a site with the pages of the document and `vuesho.config.ts`, in a new folder, and builds it. */
async function buildSite(vueshoConfig: string) {
  const dir = await createProject(
    {
      "chat.yaml": spec,
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@vuesho/asyncapi": "*", vuesho: "*" },
      }),
      "vuesho.config.ts": vueshoConfig,
      "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
    },
    ["@vuesho/asyncapi"],
  );
  const result = runVuesho(["build", dir]);
  return { dir, result };
}

beforeAll(async () => {
  expect(existsSync(path.join(pkg, "dist/client.js")), "build the packages first: pnpm build").toBe(
    true,
  );
  const { dir, result } = await buildSite(config("asyncapiPlugin(), recommendedPreset()"));
  root = dir;
  expect(result.status, result.log).toBe(0);
}, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("a page of the document renders its operation, with its Markdown in llms-full.txt", () => {
  expect(read("api/onSaid/index.html")).toContain("Chat sends these messages to you");
  // The data route of the document is under its source, `api`.
  expect(existsSync(path.join(root, ".output/public/_asyncapi/api/chat.json"))).toBe(true);
  const markdown = read("api/onSaid.md");
  expect(markdown).toContain("Chat sends these messages to you.\n\nAddress: `/rooms/{roomId}`");
  expect(markdown).toContain("export interface SaidPayload {\n  text?: string;\n}");
  expect(read("llms-full.txt")).toContain("Chat sends these messages to you.");
});
