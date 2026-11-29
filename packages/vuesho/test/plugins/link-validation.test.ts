import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import type { BuildFile, BuildOutput, Plugin } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import type { PageContent, SourceFile } from "../../src/site/types";
import { defineI18n } from "../../src/i18n/index";
import {
  linkValidationPlugin,
  type DeadLink,
  type LinkValidationOptions,
} from "../../src/plugins/link-validation";
import { moduleKey } from "../../src/markdown/site";
import { buildSite } from "../../src/server/build";
import type { ServerOptions } from "../../src/server/handler";
import {
  createClientBuild,
  createMemoryOutput,
  serve,
  type ServeOptions,
} from "@vuesho/testing/serve";

/** The build reads the sources of pages from this folder, and a dead link names their files. */
const dir = mkdtempSync(path.join(tmpdir(), "vuesho-links-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type File = SourceFile<{ pageData: { title: string; html: string }; metaData: {} }>;

const page = (path: string, html: string): File => ({
  type: "page",
  path,
  data: { title: path, html },
});

/** A page of a collection, which names its file from the root of the project, as the build compiled it. */
const fromFile = (own: File, file: string) =>
  ({
    ...own,
    data: { ...own.data, [moduleKey]: { file, load: async () => ({ default: {} }) } },
  }) as File;

const body: Plugin = {
  name: "body",
  getPageBody: (page) =>
    "html" in page.data && typeof page.data.html === "string"
      ? { html: page.data.html }
      : undefined,
};

const html = (content: PageContent | undefined) =>
  content?.kind === "content" && content.body && "html" in content.body ? content.body.html : "";

async function deadLinks(
  files: File[],
  options: LinkValidationOptions = {},
  serveOptions: ServeOptions = {},
  i18n?: ReturnType<typeof defineI18n>,
  ...plugins: Plugin[]
): Promise<DeadLink[]> {
  let dead: DeadLink[] | undefined;
  const site = createSite({ files }, { i18n }).plugins(
    body,
    ...plugins,
    linkValidationPlugin({ report: (links) => void (dead = links), ...options }),
  );
  await serve(site, { html, ...serveOptions }).build();
  return dead!;
}

test("the `build` hook runs once the output is complete, with its files and the links of its pages", async () => {
  let output: BuildOutput | undefined;
  const contents: Record<string, string> = {};
  const site = createSite({
    files: [
      page("index.md", '<a href="/guide">Guide</a>'),
      page("guide.md", '<a href="#top">Top</a>'),
    ],
  }).plugins(body, {
    name: "inspect",
    async build(out) {
      output = out;
      for (const file of out.files) contents[file.path] = await file.text();
      await out.emitFile("report.json", JSON.stringify({ files: out.files.length }));
    },
  });
  const built = serve(site, { html, output: { "logo.svg": "<svg/>", "assets/app.js": "app" } });
  const { files } = await built.build();

  const paths = output!.files.map((file: BuildFile) => [file.path, file.file]);
  expect(paths).toEqual(
    expect.arrayContaining([
      ["/", "index.html"],
      ["/guide", "guide/index.html"],
      ["/404.html", "404.html"],
      ["/logo.svg", "logo.svg"],
      ["/assets/app.js", "assets/app.js"],
    ]),
  );
  expect(contents["/guide"]).toContain('<a href="#top">Top</a>');
  expect(contents["/logo.svg"]).toBe("<svg/>");
  expect(output!.links).toEqual(
    expect.arrayContaining([
      { href: "/guide", fromPathname: "/" },
      { href: "#top", fromPathname: "/guide" },
    ]),
  );
  expect(JSON.parse(String(files.get("/report.json")))).toEqual({ files: paths.length });
  expect(paths.map(([path]) => path)).not.toContain("/report.json");
});

test("a file the output has before the build wins over the page at its path, whose links the build doesn't read", async () => {
  let output: BuildOutput | undefined;
  const site = createSite({
    files: [
      page("index.md", '<a href="/guide">Guide</a>'),
      page("guide.md", '<a href="/gone">x</a>'),
    ],
  }).plugins(body, { name: "inspect", build: (out) => void (output = out) });
  const built = await serve(site, {
    html,
    output: { "guide/index.html": "<p>Public</p>" },
  }).build();
  expect(built.files.get("/guide/index.html")).toBe("<p>Public</p>");
  expect(built.paths).toContain("/");
  expect(built.paths).not.toContain("/guide");
  expect(output!.files.find((file) => file.file === "guide/index.html")?.path).toBe(
    "/guide/index.html",
  );
  expect(output!.links).toEqual([{ href: "/guide", fromPathname: "/" }]);
});

test("the build reads the links of its pages once a hook reads them", async () => {
  const read: string[] = [];
  const files = new Map<string, string | Uint8Array>();
  const output = createMemoryOutput(files);
  const counted = {
    ...output,
    read(file: string) {
      read.push(file);
      return output.read(file);
    },
  };
  const build = (plugin: Plugin) => {
    read.length = 0;
    files.clear();
    const options: ServerOptions = {
      site: createSite({ files: [page("index.md", '<a href="/">Home</a>')] }).plugins(body, plugin),
      assets: createClientBuild(),
      render: async ({ ctx, path }) => ({
        html: html((await ctx.getContent(path)) as PageContent),
      }),
    };
    return buildSite(options, counted);
  };
  await build({ name: "sitemap", build: () => {} });
  expect(read).toEqual([]);
  let links: BuildOutput["links"] | undefined;
  await build({ name: "links", build: (out) => void (links = out.links) });
  expect(read).toEqual(["index.html"]);
  expect(links).toEqual([{ href: "/", fromPathname: "/" }]);
});

test("a `build` hook that emits a file the output has fails, naming the plugin and the path", async () => {
  const emits = (file: string): Plugin => ({
    name: "emits",
    build: ({ emitFile }) => emitFile(file, "x"),
  });
  const build = (plugin: Plugin) =>
    serve(createSite({ files: [page("index.md", "")] }).plugins(body, plugin), {
      output: { "logo.svg": "<svg/>" },
    }).build();
  await expect(build(emits("index.html"))).rejects.toThrow(
    'The plugin "emits" emits "/index.html", which the output has already',
  );
  await expect(build(emits("/logo.svg"))).rejects.toThrow(
    'The plugin "emits" emits "/logo.svg", which the output has already',
  );
  // What counts is the path a file is served at. The page at `/` is `index.html`, so `index` is free.
  expect((await build(emits("index"))).files.get("/index")).toBe("x");
  await expect(build(emits("404"))).rejects.toThrow(
    'The plugin "emits" emits "/404", which the output has already: "404.html" is served at "/404". Emit it at another path.',
  );
  await expect(build(emits("logo.svg/index.html"))).rejects.toThrow(
    'The plugin "emits" emits "/logo.svg/index.html", which the output has already: "logo.svg" is served at "/logo.svg".',
  );
});

test("each `build` hook receives the files written before it, and its own files reach the hooks after it", async () => {
  const seen: Record<string, string[]> = {};
  const site = createSite({ files: [page("index.md", "")] }).plugins(
    body,
    {
      name: "gzip",
      async build({ files, emitFile }) {
        for (const file of files) await emitFile(`${file.file}.gz`, await file.bytes());
        seen.gzip = files.map((file) => file.file);
      },
    },
    {
      name: "after",
      async build({ files }) {
        seen.after = files.map((file) => file.file);
        expect(await files.find((file) => file.file === "index.html.gz")!.text()).toContain("<");
      },
    },
  );
  await serve(site, { html }).build();
  expect(seen.gzip).not.toContain("index.html.gz");
  expect(seen.after).toEqual([...seen.gzip!, ...seen.gzip!.map((file) => `${file}.gz`)]);
});

test("a path of a `prerender: true` rule that no route or plugin gives fails the build", async () => {
  const site = createSite({ files: [page("index.md", "")] }).plugins(body);
  await expect(
    serve(site, { routeRules: { "/feed.xml": { prerender: true } } }).build(),
  ).rejects.toThrow(
    '"/feed.xml" has a `prerender: true` rule, and no route or plugin gives it: add a route, emit it from a `build` hook, or remove the rule.',
  );
  const withHook = createSite({ files: [page("index.md", "")] }).plugins(body, {
    name: "feed",
    build: ({ emitFile }) => emitFile("feed/index.html", "<p>Feed</p>"),
  });
  const built = await serve(withHook, { routeRules: { "/feed": { prerender: true } } }).build();
  expect(built.files.get("/feed/index.html")).toBe("<p>Feed</p>");
  await expect(
    serve(withHook, { routeRules: { "/feed": { prerender: false } } }).build(),
  ).rejects.toThrow(
    'The plugin "feed" emits "/feed/index.html", which the route rules exclude from prerendering, and no server serves it: add the rule `"/feed": { prerender: true }` to `routeRules`.',
  );
});

test("a link to no page or file is dead, and a link to a page, a file of `public/` or the client build is not", async () => {
  const dead = await deadLinks(
    [
      page(
        "index.md",
        [
          '<a href="/guide">page</a>',
          '<a href="guide/">relative, with a slash</a>',
          '<a href="/logo.svg">public</a>',
          '<a href="/assets/app.js" download>client build</a>',
          '<a href="/missing">missing</a>',
          '<area href="/missing-area">',
          '<a href="mailto:me@example.com">mail</a>',
          '<a href="tel:123">phone</a>',
          '<a href="https://example.com/gone">another site</a>',
        ].join(""),
      ),
      page("guide.md", '<a href="../">up</a><a href="./other">relative</a>'),
    ],
    {},
    { output: { "logo.svg": "<svg/>", "assets/app.js": "" } },
  );
  expect(dead).toEqual([
    { page: "/", href: "/missing", reason: "not-found" },
    { page: "/", href: "/missing-area", reason: "not-found" },
    { page: "/guide", href: "./other", reason: "not-found" },
  ]);
});

test("a link is read from a start tag of the page, its attributes decoded, and not from a comment or raw text", async () => {
  const dead = await deadLinks([
    page(
      "index.md",
      `<title><a href="/title"></title><script>const a = '<a href="/script">';</script>
<style>a[href="/style"] {}</style><!-- <a href="/comment"> --><![CDATA[<a href="/cdata">]]>
<textarea><a href="/textarea"></TEXTAREA><a HREF="/one?a=1&amp;b=2" href="/ignored"><A href='/two#x&#45;y'></a>
<area href=/three alt=x><a href=/four>4</a><a name="old"></a><a>no href</a> 1 < 2 <svg><a href="/five"/></svg>`,
    ),
  ]);
  expect(dead).toEqual(
    ["/one?a=1&b=2", "/two#x-y", "/three", "/four", "/five"].map((href) => ({
      page: "/",
      href,
      reason: "not-found",
    })),
  );
});

test("a link resolves to a file as a static host serves it: the file, then `index.html` of its folder, then `.html`", async () => {
  const dead = await deadLinks(
    [
      page(
        "index.md",
        [
          '<a href="/legacy">folder</a>',
          '<a href="/legacy/">folder, with a slash</a>',
          '<a href="/legacy/index.html">its file</a>',
          '<a href="/old">.html</a>',
          '<a href="/old.html">its file</a>',
          '<a href="/old#part">a hash of it</a>',
          '<a href="/old#nope">a hash it lacks</a>',
          '<a href="/index.html">the root</a>',
          '<a href="/guide.html">a page named by its folder</a>',
        ].join(""),
      ),
      page("guide.md", ""),
    ],
    {},
    {
      output: {
        "legacy/index.html": "<p>Legacy</p>",
        "old.html": '<h2 id="part">Part</h2>',
      },
    },
  );
  expect(dead).toEqual([
    { page: "/", href: "/old#nope", reason: "anchor" },
    { page: "/", href: "/guide.html", reason: "not-found" },
  ]);
});

test("the links of the not found page aren't checked: a host serves it at any URL without a file", async () => {
  const dead = await deadLinks(
    [page("docs/intro.md", "<p>intro</p>")],
    {},
    {
      html: (content) =>
        content?.kind === "content" ? html(content) : '<a href="/">home</a><a href="./x">x</a>',
    },
  );
  expect(dead).toEqual([]);
});

test("the hash of a link names an element of its page", async () => {
  const dead = await deadLinks([
    page(
      "index.md",
      '<h2 id="intro">Intro</h2><a href="#intro">here</a><a href="#nope">here</a><a href="#top">top</a><a href="#">top</a>',
    ),
    page(
      "guide.md",
      '<a href="/#intro">there</a><a href="/#gone">there</a><a href="/#intro:~:text=Intro">text</a><a name="old"></a><a href="#old">old</a>',
    ),
  ]);
  expect(dead).toEqual([
    { page: "/", href: "#nope", reason: "anchor" },
    { page: "/guide", href: "/#gone", reason: "anchor" },
  ]);
});

test("with a base path, a link has it, and one without it is dead", async () => {
  const dead = await deadLinks(
    [
      page(
        "index.md",
        '<a href="/docs/guide">with</a><a href="/guide">without</a><a href="guide">relative</a>',
      ),
      page("guide.md", ""),
    ],
    {},
    { base: "/docs/" },
  );
  expect(dead).toEqual([{ page: "/", href: "/guide", reason: "not-found" }]);
});

test("a link to a page of another language is a link to its prefix", async () => {
  const i18n = defineI18n({
    languages: ["en", "cn"],
    defaultLanguage: "en",
    hideLocale: "default-locale",
  });
  const dead = await deadLinks(
    [
      page("index.md", '<a href="/cn/guide">中文</a><a href="/fr/guide">français</a>'),
      page("guide.md", ""),
      page("index.cn.md", '<a href="/guide">English</a><a href="/cn/missing">缺失</a>'),
      page("guide.cn.md", ""),
    ],
    {},
    {},
    i18n,
  );
  expect(dead).toEqual([
    { page: "/", href: "/fr/guide", reason: "not-found" },
    { page: "/cn", href: "/cn/missing", reason: "not-found" },
  ]);
});

test("a page the server renders on demand has no file, and a link to it is not dead", async () => {
  const dead = await deadLinks(
    [page("index.md", '<a href="/live">live</a>'), page("live.md", "")],
    {},
    { routeRules: { "/live": { prerender: false } } },
  );
  expect(dead).toEqual([]);
});

test("a link to the computer it was written on is dead, and another site is checked with `external`", async () => {
  const checked: string[] = [];
  const links = [
    '<a href="http://localhost:5173/guide">dev</a>',
    '<a href="https://127.0.0.1/">loopback</a>',
    '<a href="https://example.com/alive">alive</a>',
    '<a href="https://example.com/gone">gone</a>',
    '<a href="//example.com/gone">gone, twice</a>',
  ].join("");
  const dead = await deadLinks([page("index.md", links), page("guide.md", links)], {
    external(url) {
      checked.push(url.href);
      return !url.pathname.endsWith("/gone");
    },
  });
  expect(dead.map(({ page, href, reason }) => [page, href, reason])).toEqual([
    ["/", "http://localhost:5173/guide", "localhost"],
    ["/", "https://127.0.0.1/", "localhost"],
    ["/", "https://example.com/gone", "external"],
    ["/", "//example.com/gone", "external"],
    ["/guide", "http://localhost:5173/guide", "localhost"],
    ["/guide", "https://127.0.0.1/", "localhost"],
    ["/guide", "https://example.com/gone", "external"],
    ["/guide", "//example.com/gone", "external"],
  ]);
  // Each URL is checked once, and `//` takes the scheme of the page.
  expect(checked).toEqual([
    "https://example.com/alive",
    "https://example.com/gone",
    "http://example.com/gone",
  ]);
});

test("`ignore` skips a link, with its path in the site and its page", async () => {
  const seen: unknown[] = [];
  const dead = await deadLinks(
    [
      page(
        "index.md",
        '<a href="/docs/playground?x#y">play</a><a href="/docs/missing">missing</a><a href="http://localhost/">dev</a>',
      ),
    ],
    {
      ignore(link) {
        seen.push(link);
        return link.path === "/playground" || link.href.startsWith("http://localhost");
      },
    },
    { base: "/docs/" },
  );
  expect(dead).toEqual([{ page: "/", href: "/docs/missing", reason: "not-found" }]);
  expect(seen).toEqual([
    { href: "/docs/playground?x#y", path: "/playground", page: "/" },
    { href: "/docs/missing", path: "/missing", page: "/" },
    { href: "http://localhost/", page: "/" },
  ]);
});

test("the dead links fail the build in one error, naming each page, link and fix", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const site = createSite({
    files: [
      page("index.md", '<a href="/missing">a</a><a href="#nope">b</a>'),
      page("guide.md", '<a href="/gone">c</a>'),
    ],
  }).plugins(body, linkValidationPlugin());
  const error = await serve(site, { html })
    .build()
    .catch((error: Error) => error);
  expect((error as Error).message).toBe(
    [
      "[Vuesho] 3 dead links:",
      '- "/missing" on "/": not-found, link to a page or a file of the site, with its path written without the base path',
      '- "#nope" on "/": anchor, link to the id of an element of the page, like a heading',
      '- "/gone" on "/guide": not-found, link to a page or a file of the site, with its path written without the base path',
      "Or skip a link with `ignore` of `linkValidationPlugin()`, in `recommendedPreset({ linkValidation })`.",
    ].join("\n"),
  );
  warn.mockRestore();
});

test("the check is a plugin of the recommended preset, and `linkValidation: false` leaves it out", async () => {
  const files = [page("index.md", '<a href="/missing">a</a>')];
  const { recommendedPreset } = await import("../../src/plugins/preset");
  await expect(
    serve(createSite({ files }).plugins(body, recommendedPreset()), { html }).build(),
  ).rejects.toThrow('"/missing" on "/"');
  const built = await serve(
    createSite({ files }).plugins(body, recommendedPreset({ linkValidation: false })),
    { html },
  ).build();
  const index = new TextDecoder().decode(built.files.get("/index.html") as Uint8Array);
  expect(index).toContain('<a href="/missing">a</a>');
});

test("a dead link names the source file of its page, with the lines it is written at", async () => {
  // The file is named from the root of the project, and its source is read by its absolute path, whatever the working
  // directory is.
  const file = "content/index.md";
  mkdirSync(path.join(dir, "content"), { recursive: true });
  writeFileSync(
    path.join(dir, file),
    "# Home\n\nSee [it](/missing).\n\nAnd [it](/missing) [too](/gone).\n\n[Not it](/missing-area) [or](/gone/deeper)\n",
  );
  const dead = await deadLinks(
    [
      {
        ...fromFile(
          page(
            "index.md",
            '<a href="/docs/missing">a</a><a href="/docs/gone">b</a><a href="/docs/elsewhere">c</a>',
          ),
          file,
        ),
        absolutePath: path.join(dir, file),
      },
    ],
    {},
    { base: "/docs/" },
  );
  expect(dead).toEqual([
    { page: "/", href: "/docs/missing", reason: "not-found", file: `${file}:3,5` },
    { page: "/", href: "/docs/gone", reason: "not-found", file: `${file}:5` },
    // This link is written in no line of the file, since a component of the page renders it.
    { page: "/", href: "/docs/elsewhere", reason: "not-found", file },
  ]);
  expect(await deadLinks([fromFile(page("index.md", '<a href="/missing">a</a>'), file)])).toEqual([
    { page: "/", href: "/missing", reason: "not-found", file },
  ]);
  await expect(
    deadLinks([
      {
        ...fromFile(page("index.md", '<a href="/missing">a</a>'), "content/gone.md"),
        absolutePath: path.join(dir, "gone.md"),
      },
    ]),
  ).rejects.toThrow(
    `[Vuesho] The page "/" has the file "content/gone.md", whose \`absolutePath\` "${path.join(dir, "gone.md")}" can't be read to find the lines of its dead links: give the page the absolute path of its file in \`absolutePath\`, or leave it out. (ENOENT)`,
  );
});
