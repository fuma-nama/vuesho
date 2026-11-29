import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { scanPages } from "../../src/custom-pages/vite";
import { toRoutePath } from "../../src/routes/paths";
import { writeProject } from "@vuesho/testing/project";

test("maps page files to route paths", () => {
  expect(toRoutePath("index.vue")).toBe("/");
  expect(toRoutePath("about.vue")).toBe("/about");
  expect(toRoutePath("blog/index.vue")).toBe("/blog");
  // Only a last segment `index` is dropped, so this page doesn't take the path of `about.vue`.
  expect(toRoutePath("index/about.vue")).toBe("/index/about");
  expect(toRoutePath("blog/[slug].vue")).toBe("/blog/[slug]");
  expect(toRoutePath("files/[...path].vue")).toBe("/files/[...path]");
});

test("a page file that isn't a route fails, naming it from the root of the project", async () => {
  const root = await writeProject({});
  await mkdir(path.join(root, "src/pages"), { recursive: true });
  await writeFile(path.join(root, "src/pages/[a][b].vue"), "<template><p /></template>");
  await expect(scanPages(path.join(root, "src/pages"), root)).rejects.toThrow(
    '[Vuesho] The page "src/pages/[a][b].vue" is invalid: `[a][b]` has two params without text between them.',
  );
});

test("a project without a pages folder, or whose `src` is a file, has no custom pages", async () => {
  const root = await writeProject({});
  expect(await scanPages(path.join(root, "src/pages"), root)).toEqual([]);
  await writeFile(path.join(root, "src"), "");
  expect(await scanPages(path.join(root, "src/pages"), root)).toEqual([]);
});
