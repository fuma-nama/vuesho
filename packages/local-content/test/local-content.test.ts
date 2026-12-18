import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createSite, VueshoError } from "vuesho/config";
import { defaultMetaSchema, type StandardSchemaV1 } from "vuesho/content";
import { writeFiles } from "@vuesho/testing/files";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { serve } from "@vuesho/testing/serve";
import { createLocalContent, localContentPlugin, parseMeta, serveFolders } from "../src";
import { isMissingPath } from "../src/content";

function folder(files: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "vuesho-folder-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  writeFiles(dir, files);
  return dir;
}

test("a read lists the files and parses each once while it is unchanged", async () => {
  const dir = folder({
    "a.txt": "a",
    "meta.json": '{ "title": "Root" }',
    "[framework]/meta.ts": "export default (params) => ({ title: params.framework });\n",
  });
  const parsed: string[] = [];
  const content = createLocalContent(
    async (file) => {
      parsed.push(file.path);
      if (file.path.endsWith(".txt")) {
        return { type: "page" as const, data: { title: await file.read() } };
      }
      return parseMeta(file, defaultMetaSchema);
    },
    { dir, include: ["**/*"] },
  );
  const files = content.source().files as (env: {}) => Promise<
    { path: string; data: { title?: string } }[]
  >;
  const read = () => files({});
  const first = await read();
  expect(first.map((file) => file.path)).toEqual(["[framework]/meta.ts", "a.txt", "meta.json"]);
  expect(first.map((file) => file.data.title)).toEqual([undefined, "a", "Root"]);
  const meta = first[0] as unknown as {
    dataAt: (params: Record<string, string>) => Promise<{ title: string }>;
  };
  expect((await meta.dataAt({ framework: "vue" })).title).toBe("vue");
  expect(await read()).toBe(first);
  expect(parsed).toHaveLength(3);
});

test("a meta file of a folder with params validates with an asynchronous schema, at the params of its pages", async () => {
  const dir = folder({
    "[framework]/meta.ts":
      'export const staticParams = [{ framework: "waku" }, { framework: "astro" }];\nexport default (params) => ({ title: params.framework });\n',
    "[framework]/index.txt": "Home",
  });
  const validated: unknown[] = [];
  const schema: StandardSchemaV1 = {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: async (value) => {
        validated.push(value);
        return { value };
      },
    },
  };
  const content = createLocalContent(
    async (file) => {
      if (file.path.endsWith(".txt")) {
        return { type: "page" as const, data: { title: await file.read() } };
      }
      return parseMeta(file, schema);
    },
    { dir, include: ["**/*"] },
  );
  const ctx = await serve(createSite(content.source())).context();
  expect(
    ctx
      .getPageTree()
      .children.map((node) => node.name)
      .sort(),
  ).toEqual(["astro", "waku"]);
  expect(validated).toContainEqual({ title: "astro" });
});

test("a YAML meta file is parsed as a JSON one", async () => {
  const yaml = folder({ "meta.yaml": 'title: Guide\npages:\n  - install\n  - "..."\n' });
  const content = createLocalContent((file) => parseMeta(file, defaultMetaSchema), {
    dir: yaml,
    include: ["meta.yaml"],
  });
  const [meta] = await (content.source().files as (env: {}) => Promise<{ data: object }[]>)({});
  expect(meta!.data).toEqual({ title: "Guide", pages: ["install", "..."] });
});

test("the source enters no hidden file or folder and follows no link, in a stable order", async () => {
  const listed = folder();
  const outside = folder({ "o.md": "" });
  const names = ["b.md", "a/c.md", "a/.obsidian/app.json", ".git/HEAD", ".h.md", "Z.md"];
  writeFiles(listed, Object.fromEntries(names.map((file) => [file, ""])));
  symlinkSync(outside, path.join(listed, "linked"));
  symlinkSync(path.join(listed, "b.md"), path.join(listed, "l.md"));
  const content = createLocalContent(async () => ({ type: "page" as const, data: {} }), {
    dir: listed,
    include: ["**/*"],
  });
  const files = await (content.source().files as (env: {}) => Promise<{ path: string }[]>)({});
  expect(files.map((file) => file.path)).toEqual(["Z.md", "a/c.md", "b.md"]);
});

test("a problem of a file fails the read, naming the file", async () => {
  const dir = folder({ "meta.json": "{}" });
  const content = createLocalContent(
    async () => {
      throw new Error("bad");
    },
    { dir, include: ["meta.json"] },
  );
  await expect((content.source().files as (env: {}) => Promise<unknown>)({})).rejects.toThrow(
    `${path.join(dir, "meta.json")}: bad`,
  );
});

test("a parse that fails with a VueshoError keeps its line, its column and its code", async () => {
  const dir = folder({ "page.md": "x" });
  const content = createLocalContent(
    async () => {
      throw new VueshoError("Bad.", { line: 3, column: 4, code: "E-TEST" });
    },
    { dir, include: ["page.md"] },
  );
  const read = (content.source().files as (env: {}) => Promise<unknown>)({});
  await expect(read).rejects.toThrow(`${path.join(dir, "page.md")}:3:4: Bad. (E-TEST)`);
  const { cause } = (await read.catch((error: unknown) => error)) as { cause: VueshoError[] };
  expect(cause[0]).toMatchObject({ line: 3, column: 4, code: "E-TEST" });
});

test("a path that doesn't exist, or that goes through a file, is missing", async () => {
  const dir = folder({ "a.txt": "a" });
  const missing = (file: string) =>
    stat(path.join(dir, file)).then(
      () => false,
      (error: unknown) => isMissingPath(error),
    );
  expect(await missing("b.txt")).toBe(true);
  expect(await missing("a.txt/child")).toBe(true);
});

test("on a server, a later read logs a file that fails and keeps its last good parse, or leaves a new one out", async () => {
  const dir = folder({ "a.txt": "a", "b.txt": "b" });
  const content = createLocalContent(
    async (file) => {
      const text = await file.read();
      if (text.startsWith("bad")) throw new Error("bad text");
      return { type: "page" as const, data: { title: text } };
    },
    { dir, include: ["*.txt"] },
  );
  const files = content.source().files as (env: {}) => Promise<
    { path: string; data: { title: string } }[]
  >;
  const read = () => files({});
  expect((await read()).map((file) => file.data.title)).toEqual(["a", "b"]);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  writeFileSync(path.join(dir, "a.txt"), "bad edit");
  writeFileSync(path.join(dir, "c.txt"), "bad new");
  writeFileSync(path.join(dir, "b.txt"), "b2");
  expect((await read()).map((file) => [file.path, file.data.title])).toEqual([
    ["a.txt", "a"],
    ["b.txt", "b2"],
  ]);
  expect(logged).toHaveBeenCalledOnce();
  expect(String(logged.mock.calls[0]![0])).toContain(`${path.join(dir, "a.txt")}: bad text`);
  writeFileSync(path.join(dir, "a.txt"), "fixed");
  expect((await read()).map((file) => file.data.title)).toEqual(["fixed", "b2"]);
});

test("the folder serves the files `files.serve` allows, never a hidden one or one outside it", async () => {
  const dir = folder({
    "a.txt": "a",
    ".hidden/b.txt": "b",
    "docs/page.md": "a page",
    "docs/draft.md": "a draft",
    "docs/img.png": "png",
    "docs/chart.svg":
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.cookie)</script></svg>',
    "docs/report.zip": "zip",
    "docs/a#b.png": "a#b",
    "docs/50%.png": "50%",
    "docs/my img.png": "my img",
  });
  const content = createLocalContent(
    async (file) => {
      const text = await readFile(file.absolutePath, "utf8");
      return text === "a draft" ? undefined : { type: "page" as const, data: { title: text } };
    },
    {
      dir,
      include: ["**/*.md"],
      files: {
        path: "/files/",
        url: (file) => (file.endsWith(".zip") ? `/downloads/${file}` : undefined),
        serve: (_file, entry) => entry === undefined,
      },
    },
  );
  const outside = folder({ "private.txt": "private" });
  symlinkSync(outside, path.join(dir, "linked"));
  const site = createSite(content.source()).plugins(localContentPlugin());
  const get = serve(site);
  const png = await get("/files/docs/img.png");
  expect(png.headers.get("Content-Type")).toBe("image/png");
  expect(png.headers.get("Content-Security-Policy")).toBeNull();
  expect(await png.text()).toBe("png");
  const svg = await get("/files/docs/chart.svg");
  expect(svg.headers.get("Content-Type")).toBe("image/svg+xml");
  expect(svg.headers.get("Content-Security-Policy")).toBe(
    "script-src 'none'; frame-src 'none'; sandbox;",
  );
  expect((await get("/files/docs/report.zip")).headers.get("Content-Type")).toBe("application/zip");
  expect((await get("/files/a.txt")).headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  for (const file of [
    "docs/page.md",
    "docs/draft.md",
    ".hidden/b.txt",
    "..%2F..%2Fx.txt",
    "linked/private.txt",
  ]) {
    expect((await get(`/files/${file}`)).status, file).toBe(404);
  }

  const page = path.join(dir, "docs/page.md");
  const src = (url: string) => content.src(url, page);
  expect(src("./img.png")).toBe("/files/docs/img.png");
  expect(src("../a.txt?raw")).toBe("/files/a.txt");
  expect(src("./report.zip")).toBe("/downloads/docs/report.zip");
  expect(src("./draft.md")).toBeUndefined();
  expect(src("../.hidden/b.txt")).toBeUndefined();
  expect(src("../../outside.png")).toBeUndefined();
  expect(src("./a%23b.png")).toBe("/files/docs/a%23b.png");
  expect(src("./50%25.png")).toBe("/files/docs/50%25.png");
  expect(src("./my%20img.png")).toBe("/files/docs/my img.png");
  expect(await (await get("/files/docs/a%23b.png")).text()).toBe("a#b");
  expect(await (await get("/files/docs/my%20img.png")).text()).toBe("my img");
  expect(await (await get("/files/docs/50%25.png")).text()).toBe("50%");
});

test.skipIf(process.getuid?.() === 0)(
  "a served file that can't be read fails the request, rather than reading as missing",
  async () => {
    const dir = folder({ "docs/page.md": "a page", "docs/locked.png": "png" });
    chmodSync(path.join(dir, "docs/locked.png"), 0o000);
    onTestFinished(() => chmodSync(path.join(dir, "docs/locked.png"), 0o644));
    const content = createLocalContent(
      async (file) => ({ type: "page" as const, data: { title: await file.read() } }),
      { dir, include: ["**/*.md"], files: { path: "/files/", serve: () => true } },
    );
    const get = serve(createSite(content.source()).plugins(localContentPlugin()));
    await expect(get("/files/docs/locked.png")).rejects.toThrow("EACCES");
    expect((await get("/files/docs/missing.png")).status).toBe(404);
  },
);

test("`files.serve` gives the files the source lists that the route serves, by what `parse` gave for them", async () => {
  const dir = folder({
    "note.md": "a note",
    "draft.md": "a draft",
    "img.png": "png",
    "private/secret.md": "a secret",
  });
  const parse = async (file: { path: string }) => file.path.endsWith(".png") || undefined;
  const build = () => [{ type: "page" as const, path: "index.md", data: { title: "Notes" } }];
  const content = createLocalContent(parse, {
    dir,
    include: ["*"],
    build,
    files: { path: "/files", serve: (_file, entry) => entry?.parsed === true },
  });
  const served = serve(createSite(content.source()).plugins(localContentPlugin()));
  expect(await (await served("/files/img.png")).text()).toBe("png");
  for (const file of ["note.md", "draft.md", "private/secret.md"]) {
    expect((await served(`/files/${file}`)).status, file).toBe(404);
  }
  const none = createLocalContent(parse, { dir, include: ["*"], build });
  const plugin = localContentPlugin();
  const ctx = await serve(createSite(none.source()).plugins(plugin)).context();
  const createApi = vi.fn();
  await plugin.routes!.call(ctx, { createApi } as never);
  expect(createApi).not.toHaveBeenCalled();
  expect(none.src("./img.png", path.join(dir, "note.md"))).toBeUndefined();
});

test("a read of a folder that doesn't exist, or of a file, fails naming it, while an empty folder lists nothing", async () => {
  const parent = folder();
  const read = (folder: string) =>
    createLocalContent(async () => undefined, {
      dir: folder,
      include: ["**/*"],
    }).source().files as (env: {}) => Promise<unknown[]>;
  const missing = path.join(parent, "missing");
  await expect(read(missing)({})).rejects.toThrow(
    `The folder ${missing} of a local content source doesn't exist. Fix the path, or deploy the folder with the server.`,
  );
  const file = path.join(parent, "file.md");
  writeFileSync(file, "");
  await expect(read(file)({})).rejects.toThrow(
    `The folder ${file} of a local content source is a file.`,
  );
  const empty = path.join(parent, "empty");
  mkdirSync(empty);
  expect(await read(empty)({})).toEqual([]);
});

const imageFolder = (image: string, route: string) =>
  createLocalContent(async (file) => ({ type: "page", data: { title: file.path } }), {
    dir: folder({ "page.md": "a page", "img.png": image }),
    include: ["*.md"],
    files: { path: route, serve: (_file, entry) => entry === undefined },
  });

test("one plugin serves the files of every folder at the route of each, and a static build writes them", async () => {
  const first = imageFolder("first", "/first-files");
  const second = imageFolder("second", "/second-files");
  const site = createSite({
    first: first.source({ baseDir: "first" }),
    again: first.source({ baseDir: "again" }),
    second: second.source({ baseDir: "second" }),
  }).plugins(localContentPlugin());
  const get = serve(site);
  expect(await (await get("/first-files/img.png")).text()).toBe("first");
  expect(await (await get("/second-files/img.png")).text()).toBe("second");
  expect(first.src("./img.png", path.join(first.dir, "page.md"))).toBe("/first-files/img.png");
  const { files } = await serve(site, { static: true }).build();
  const text = (file: string) => {
    const content = files.get(file);
    return typeof content === "string" ? content : new TextDecoder().decode(content);
  };
  expect(text("/first-files/img.png")).toBe("first");
  expect(text("/second-files/img.png")).toBe("second");
});

test("a plugin of a source of its own kind serves the files of the folders it gives, and no other", async () => {
  const mine = imageFolder("mine", "/mine-files");
  const other = imageFolder("other", "/other-files");
  const folderKey = Symbol("folder");
  const vault = { ...mine.source({ baseDir: "mine" }), [folderKey]: mine };
  const site = createSite({
    mine: vault,
    other: other.source({ baseDir: "other" }),
  }).plugins({ name: "mine", ...serveFolders(folderKey) });
  const get = serve(site);
  expect(await (await get("/mine-files/img.png")).text()).toBe("mine");
  expect((await get("/other-files/img.png")).status).toBe(404);
});

test("two folders at one route fail the start, naming both", async () => {
  const first = imageFolder("first", "/files");
  const second = imageFolder("second", "/files/");
  const site = createSite({
    first: first.source({ baseDir: "first" }),
    second: second.source({ baseDir: "second" }),
  }).plugins(localContentPlugin());
  await expect(serve(site)("/")).rejects.toThrow(
    `The folders ${first.dir} and ${second.dir} both serve their files at "/files": give one of them another \`files.path\`.`,
  );
});

test("a folder without a page has its route, which serves a file once a read lists it", async () => {
  const dir = folder();
  const content = createLocalContent(async () => undefined, {
    dir,
    include: ["*.md"],
    files: { path: "/files", serve: (_file, entry) => entry === undefined },
  });
  const get = serve(createSite(content.source()).plugins(localContentPlugin()));
  const ctx = await get.context();
  writeFileSync(path.join(dir, "img.png"), "png");
  await ctx.revalidateLoader();
  expect(content.src("./img.png", path.join(dir, "page.md"))).toBe("/files/img.png");
  expect(await (await get("/files/img.png")).text()).toBe("png");
});

test("in development, the plugin watches a folder without a page, whose first page then shows", async () => {
  const dir = folder();
  const root = await writeProject(
    {
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createLocalContent, localContentPlugin } from "@vuesho/local-content";

const notes = createLocalContent(async (file) => ({ type: "page", data: { title: file.path } }), {
  dir: ${JSON.stringify(dir)},
  include: ["*.md"],
});

export default createSite(notes.source()).plugins(localContentPlugin());
`,
    },
    undefined,
    ["@vuesho/local-content"],
  );
  const origin = await listenDev(await startDev(root));
  expect((await fetch(`${origin}/note`)).status).toBe(404);
  writeFileSync(path.join(dir, "note.md"), "");
  await vi.waitFor(async () => expect((await fetch(`${origin}/note`)).status).toBe(200), {
    timeout: 10_000,
  });
});
