import {
  cpSync,
  existsSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, cli, listen, listFiles } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

// A site of two vaults on a built Node server: `vault`, relative to the root, and a vault outside the project, given by
// its absolute path, which the server reads again on each request.

const note = (title: string) => `---\ntitle: ${title}\n---\n\nA note.\n`;

let root: string;
let outside: string;
let copies: string;
beforeAll(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-outside-")));
  writeFileSync(path.join(outside, "far.md"), note("Far"));
  root = await createProject(
    {
      "vault/near.md": note("Near"),
      "vault/meta.json": '{ "title": "Notes" }',
      "vault/diagram.png": "png",
      // Outside `include`, so neither listed nor served.
      "vault/notes.txt": "Notes",
      "vault/.obsidian/app.json": "{}",
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createObsidian, obsidianPlugin } from "@vuesho/obsidian";

const vault = createObsidian({ dir: "vault", include: ["**/*.{md,json,png}"] });
const far = createObsidian({ dir: ${JSON.stringify(outside)}, files: { path: "/far-files" } });

export default createSite({
  notes: vault.source({ baseDir: "notes" }),
  far: far.source({ baseDir: "far", staleTime: 0 }),
}).plugins(obsidianPlugin());
`,
    },
    ["@vuesho/obsidian"],
  );
  symlinkSync(path.join(root, "vault/near.md"), path.join(root, "vault/link.md"));
  build(root, { NITRO_PRESET: "node-server" });
  copies = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-output-")));
  cpSync(path.join(root, ".output"), copies, { recursive: true });
}, 120_000);
afterAll(() => {
  for (const dir of [root, outside, copies]) rmSync(dir, { recursive: true, force: true });
});

const title = async (url: URL, page: string) =>
  (await (await fetch(new URL(page, url))).text()).match(/<title>([^<]*)/)?.[1];

test("a copy of the output serves the notes and the media of a relative vault, without the project", async () => {
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/notes/near")).toBe("Near");
  const image = await fetch(new URL("/obsidian-files/diagram.png", url));
  expect(image.headers.get("Content-Type")).toBe("image/png");
  expect(await image.text()).toBe("png");
  // The output has the files of `include`, and no other.
  const vault = path.join(copies, "server/vault");
  for (const file of ["near.md", "meta.json", "diagram.png"]) {
    expect(existsSync(path.join(vault, file)), file).toBe(true);
  }
  for (const file of ["notes.txt", ".obsidian/app.json", "link.md"]) {
    expect(existsSync(path.join(vault, file)), file).toBe(false);
  }
}, 60_000);

test("a vault given by its absolute path, outside the project, is read where it is", async () => {
  expect(listFiles(copies).filter((file) => path.basename(file) === "far.md")).toEqual([]);
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/far/far")).toBe("Far");
  writeFileSync(path.join(outside, "far.md"), note("Farther"));
  expect(await title(url, "/far/far")).toBe("Farther");
}, 60_000);

test("`vuesho preview` serves the notes and the media of a relative vault", async () => {
  const url = await listen([cli, "preview", root]);
  expect(await title(url, "/notes/near")).toBe("Near");
  expect(await (await fetch(new URL("/obsidian-files/diagram.png", url))).text()).toBe("png");
}, 60_000);
