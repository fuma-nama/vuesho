import {
  cpSync,
  existsSync,
  mkdirSync,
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

// A site of folders on a built Node server: `notes`, relative to the root, a folder outside the project, given by its
// absolute path, which the server reads again on each request, and two relative folders without a file to ship: `empty`
// and `drafts`, whose one file `include` leaves out.

let root: string;
let outside: string;
let copies: string;
beforeAll(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-outside-")));
  writeFileSync(path.join(outside, "far.md"), "Far");
  root = await createProject(
    {
      "notes/near.md": "Near",
      "notes/img.png": "png",
      // Neither listed nor served.
      "notes/draft.txt": "Draft",
      "notes/.hidden.md": "Hidden",
      "drafts/todo.txt": "Todo",
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createLocalContent, localContentPlugin } from "@vuesho/local-content";

const parse = async (file) => ({ type: "page", data: { title: await file.read() } });
const notes = createLocalContent(parse, {
  dir: "notes",
  include: ["*.md"],
  files: { path: "/note-files", serve: (file) => file.endsWith(".png") },
});
const far = createLocalContent(parse, { dir: ${JSON.stringify(outside)}, include: ["*.md"] });
const empty = createLocalContent(parse, { dir: "empty", include: ["*.md"] });
const drafts = createLocalContent(parse, { dir: "drafts", include: ["*.md"] });

export default createSite({
  notes: notes.source({ baseDir: "notes" }),
  far: far.source({ baseDir: "far", staleTime: 0 }),
  empty: empty.source({ baseDir: "empty" }),
  drafts: drafts.source({ baseDir: "drafts" }),
}).plugins(localContentPlugin());
`,
    },
    ["@vuesho/local-content"],
  );
  symlinkSync(path.join(root, "notes/near.md"), path.join(root, "notes/link.md"));
  mkdirSync(path.join(root, "empty"));
  build(root, { NITRO_PRESET: "node-server" });
  copies = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-output-")));
  cpSync(path.join(root, ".output"), copies, { recursive: true });
}, 120_000);
afterAll(() => {
  for (const dir of [root, outside, copies]) rmSync(dir, { recursive: true, force: true });
});

const title = async (url: URL, page: string) =>
  (await (await fetch(new URL(page, url))).text()).match(/<title>([^<]*)/)?.[1];

test("a copy of the output serves the pages and the files of a relative folder, without the project", async () => {
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/notes/near")).toBe("Near");
  const image = await fetch(new URL("/note-files/img.png", url));
  expect(image.headers.get("Content-Type")).toBe("image/png");
  expect(await image.text()).toBe("png");
  // The output has the files that the source lists and the route serves, and no other.
  const notes = path.join(copies, "server/notes");
  expect(existsSync(path.join(notes, "near.md"))).toBe(true);
  expect(existsSync(path.join(notes, "img.png"))).toBe(true);
  for (const file of ["draft.txt", ".hidden.md", "link.md"]) {
    expect(existsSync(path.join(notes, file)), file).toBe(false);
  }
}, 60_000);

test("a relative folder without a file to ship is in the output, and lists nothing", async () => {
  const server = path.join(copies, "server");
  expect(existsSync(path.join(server, "empty"))).toBe(true);
  expect(existsSync(path.join(server, "drafts"))).toBe(true);
  expect(existsSync(path.join(server, "drafts/todo.txt"))).toBe(false);
  // A folder missing from the output fails the first read of the site, so its pages would fail too.
  const url = await listen([path.join(server, "index.mjs")]);
  expect(await title(url, "/notes/near")).toBe("Near");
  expect((await fetch(new URL("/empty", url))).status).toBe(404);
}, 60_000);

test("a folder given by its absolute path, outside the project, is read where it is", async () => {
  expect(listFiles(copies).filter((file) => path.basename(file) === "far.md")).toEqual([]);
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/far/far")).toBe("Far");
  writeFileSync(path.join(outside, "far.md"), "Farther");
  expect(await title(url, "/far/far")).toBe("Farther");
}, 60_000);

test("`vuesho preview` serves the pages and the files of a relative folder", async () => {
  const url = await listen([cli, "preview", root]);
  expect(await title(url, "/notes/near")).toBe("Near");
  expect(await (await fetch(new URL("/note-files/img.png", url))).text()).toBe("png");
}, 60_000);
