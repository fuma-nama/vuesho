import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { createMintlifyAsyncAPI } from "../src/asyncapi";
import { createMintlifyOpenAPI } from "../src/openapi";

/** A project whose `docs.json` has `api`, removed after the test. */
function project(api: unknown): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const docs = { name: "API", colors: { primary: "#000000" }, navigation: { pages: [] }, api };
  writeFileSync(path.join(root, "docs.json"), JSON.stringify(docs));
  return root;
}

test("`api.openapi` gives the documents, a URL as it is and a path from the root, and the proxy is on by default", async () => {
  const root = project({
    openapi: ["https://example.com/openapi.json", { source: "specs/api.yaml" }],
  });
  const { openapi, proxy } = createMintlifyOpenAPI({ root });
  expect(openapi.ids).toEqual(["openapi", "api"]);
  expect(proxy).toBe(true);
  expect(
    createMintlifyOpenAPI({ root: project({ openapi: "a.yaml", playground: { proxy: false } }) })
      .proxy,
  ).toBeUndefined();
  expect(() => createMintlifyOpenAPI({ root: project({}) })).toThrow("has no `api.openapi`");
});

test("`api.asyncapi` gives the documents, a URL as it is and a path from the root", async () => {
  const root = project({
    asyncapi: ["https://example.com/events.yaml", { source: "specs/chat.yaml" }],
  });
  writeFileSync(
    path.join(root, "chat.yaml"),
    "asyncapi: 3.0.0\ninfo:\n  title: Chat\n  version: 1.0.0\n",
  );
  expect(createMintlifyAsyncAPI({ root }).ids).toEqual(["events", "chat"]);
  // The options of `createAsyncAPI()` replace those of `docs.json`.
  const own = createMintlifyAsyncAPI({ root, input: [path.join(root, "chat.yaml")] });
  expect(own.ids).toEqual(["chat"]);
  expect((await own.get("chat")).info.title).toBe("Chat");
  expect(() => createMintlifyAsyncAPI({ root: project({}) })).toThrow("has no `api.asyncapi`");
});
