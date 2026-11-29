import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { compilePage } from "../src/pages";

let folder: string | undefined;

test("a page compiles in a folder of its own, with its files", async () => {
  folder = (await compilePage({ source: "# Hi\n", files: { "a.md": "A" } })).dir;
  expect(existsSync(path.join(folder, "a.md"))).toBe(true);
});

test("the folder of a page goes once its test ends", () => {
  expect(existsSync(folder!)).toBe(false);
});

test("a page in a folder of its own can't take `files` too, which it wouldn't write", async () => {
  await expect(
    compilePage({ source: "# Hi\n", dir: import.meta.dirname, files: { "a.md": "A" } }),
  ).rejects.toThrow("`files` of a page are written in a new folder, which `dir` replaces");
});
