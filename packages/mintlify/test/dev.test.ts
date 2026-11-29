import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Plugin as VitePlugin } from "vite";
import { expect, onTestFinished, test, vi } from "vitest";
import { createMintlify } from "../src";

// `docs.json` sets the languages, the theme and the page tree of a site, which only a start applies, so in development an
// edit of it or of a file of its `$ref`s restarts the dev server through the Vite plugin of `mintlify.plugin()`, and of
// no other file.
test("in development, an edit of docs.json or of a file of its `$ref`s restarts the dev server, which reads it again", async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-dev-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, "navigation.json"), JSON.stringify({ pages: ["intro"] }));
  writeFileSync(
    path.join(root, "docs.json"),
    JSON.stringify({
      theme: "mint",
      name: "Docs",
      colors: { primary: "#000000" },
      navigation: { $ref: "./navigation.json" },
    }),
  );

  const plugin = createMintlify({ root }).plugin();
  const vite = (await plugin.vitePlugins!()) as VitePlugin;
  const hotUpdate = vite.hotUpdate as (
    this: { environment: { name: string } },
    options: { file: string; server: { restart: () => Promise<void> } },
  ) => unknown;
  const restart = vi.fn(async () => {});
  const edit = (file: string, environment = "client") =>
    hotUpdate.call(
      { environment: { name: environment } },
      { file: path.join(root, file), server: { restart } },
    );

  expect(edit("docs.json")).toEqual([]);
  expect(edit("navigation.json")).toEqual([]);
  // Once per edit, for the environment of the browser.
  edit("docs.json", "ssr");
  edit("content/intro.mdx");
  expect(restart).toHaveBeenCalledTimes(2);
});
