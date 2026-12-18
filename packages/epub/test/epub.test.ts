import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import { createSite, type Plugin, type Site } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { build } from "@vuesho/testing/cli";
import { createProject, listenDev, startDev } from "@vuesho/testing/project";
import { serve as serveSite } from "@vuesho/testing/serve";
import { epubPlugin } from "../src";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-epub-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function siteOf(texts: Record<string, string | undefined>, ...plugins: Plugin[]) {
  const names = Object.keys(texts).map((file) => file.replace(/\.md$/, ""));
  return createSite({
    files: [
      { type: "meta", path: "meta.json", data: { pages: names } },
      ...Object.keys(texts).map((file) => ({
        type: "page" as const,
        path: file,
        data: {
          title:
            file === "index.md"
              ? "Home"
              : file.replace(/\.md$/, "").replace(/^./, (c) => c.toUpperCase()),
        },
      })),
    ],
  })
    .plugins({ name: "text", getPageText: (page) => texts[page.path] }, ...plugins)
    .config({ site: { name: "Acme Docs" } });
}

async function buildBook(site: Site, files: Record<string, string> = {}, at = "/docs.epub") {
  const { files: output } = await serveSite(site, { output: files }).build();
  const book = output.get(at);
  expect(book, at).toBeInstanceOf(Uint8Array);
  return book as Uint8Array;
}

const bookOf = async (site: Site, files?: Record<string, string>) =>
  open(await buildBook(site, files));

const i18n = defineI18n({ languages: ["en", "ja"], defaultLanguage: "en" });

const i18nSiteOf = (...plugins: Plugin[]) =>
  createSite(
    {
      files: [
        { type: "meta", path: "meta.json", data: { pages: ["index", "guide"] } },
        ...["index.md", "index.ja.md", "guide.md", "guide.ja.md"].map((path) => ({
          type: "page" as const,
          path,
          data: { title: path.replace(/\.md$/, "") },
        })),
      ],
    },
    { i18n },
  )
    .plugins({ name: "text", getPageText: (page) => `Text of ${page.path}.\n` }, ...plugins)
    .config({ site: { name: "Acme", languages: { ja: { lang: "ja-JP", name: "アクメ" } } } });

function open(book: Uint8Array) {
  const files = unzipSync(book);
  return { names: Object.keys(files), text: (name: string) => strFromU8(files[name]!), files };
}

function parseXhtml(text: string) {
  const document = new new JSDOM().window.DOMParser().parseFromString(
    text,
    "application/xhtml+xml",
  );
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
  return document;
}

describe("the book", () => {
  test("a chapter for each page with text in the order of the page tree, with the files of EPUB 3", async () => {
    const bytes = await buildBook(
      siteOf(
        {
          "index.md": "Welcome.\n",
          "guide.md": "Read this.\n",
          "empty.md": undefined,
          "changelog.md": "Changes.\n",
        },
        epubPlugin({
          author: ["Ann", "Bo"],
          description: "All of it.",
          filter: ({ page }) => page!.path !== "changelog.md",
        }),
      ),
    );
    expect(strFromU8(bytes.subarray(30, 58))).toBe("mimetypeapplication/epub+zip");
    expect(bytes[8]).toBe(0);

    const book = open(bytes);
    expect(book.names).toEqual([
      "mimetype",
      "META-INF/container.xml",
      "OEBPS/content.opf",
      "OEBPS/toc.xhtml",
      "OEBPS/toc.ncx",
      "OEBPS/style.css",
      "OEBPS/chapter-0.xhtml",
      "OEBPS/chapter-1.xhtml",
    ]);
    const opf = book.text("OEBPS/content.opf");
    expect(opf).toContain("<dc:title>Acme Docs</dc:title>");
    expect(opf).toContain("<dc:creator>Ann</dc:creator>\n<dc:creator>Bo</dc:creator>");
    expect(opf).toContain("<dc:description>All of it.</dc:description>");
    expect(opf).toContain("<dc:language>en</dc:language>");
    expect(opf).toContain("<dc:publisher>anonymous</dc:publisher>");
    const toc = parseXhtml(book.text("OEBPS/toc.xhtml"));
    expect(
      [...toc.querySelectorAll("nav li a")].map((a) => [a.textContent, a.getAttribute("href")]),
    ).toEqual([
      ["Home", "chapter-0.xhtml"],
      ["Guide", "chapter-1.xhtml"],
    ]);
    expect(book.text("OEBPS/toc.ncx")).toContain("<text>2. Guide</text>");
    const chapter = parseXhtml(book.text("OEBPS/chapter-1.xhtml"));
    expect(chapter.querySelector("h1")?.textContent).toBe("Guide");
    expect(chapter.querySelector("p")?.textContent).toBe("Read this.");
  });

  test("a chapter has the syntax of the Markdown of a page, as XHTML with the attributes a book keeps", async () => {
    const markdown = `## Install [#setup]

Run \`npm i{:sh}\`, see https://vuejs.org.

- [x] Done
- [ ] Next

A note[^1].

[^1]: The note.

<Tabs :items="['a', 'b']" onclick="alert(1)" data-x="1" aria-label="Tabs"><Tab value="a">Text<br>with <b>bold</b></Tab></Tabs>
`;
    const book = await bookOf(siteOf({ "index.md": markdown }, epubPlugin()));
    const text = book.text("OEBPS/chapter-0.xhtml");
    const chapter = parseXhtml(text);
    const heading = chapter.querySelector("h2")!;
    expect([heading.id, heading.textContent]).toEqual(["setup", "Install"]);
    expect(chapter.querySelector("code")?.textContent).toBe("npm i");
    expect(chapter.querySelector('a[href="https://vuejs.org"]')).not.toBeNull();
    expect(
      [...chapter.querySelectorAll("li input")].map((input) => input.hasAttribute("checked")),
    ).toEqual([true, false]);
    expect(chapter.querySelector(".footnotes")?.textContent).toContain("The note.");
    expect(text).toContain('<tabs aria-label="Tabs"><tab>Text<br/>with <b>bold</b></tab></tabs>');
  });

  test("a link to a page of the book leads to its chapter, with its hash, and another link stays", async () => {
    const book = await bookOf(
      siteOf(
        {
          "index.md": "See the [guide](/guide#setup), [home](/) and [notes](./notes/).\n",
          "guide.md":
            "Back [home](/), to [setup](#setup), to [Vue](https://vuejs.org) or [away](/away).\n",
          "notes.md": "Notes.\n",
        },
        epubPlugin(),
      ),
    );
    const hrefs = (file: string) =>
      [...parseXhtml(book.text(file)).querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs("OEBPS/chapter-0.xhtml")).toEqual([
      "chapter-1.xhtml#setup",
      "chapter-0.xhtml",
      "chapter-2.xhtml",
    ]);
    expect(hrefs("OEBPS/chapter-1.xhtml")).toEqual([
      "chapter-0.xhtml",
      "#setup",
      "https://vuejs.org",
      "/away",
    ]);
    expect(book.names).toEqual(
      expect.arrayContaining([
        "OEBPS/chapter-0.xhtml",
        "OEBPS/chapter-1.xhtml",
        "OEBPS/chapter-2.xhtml",
      ]),
    );
  });

  test("the HTML of a page is read as a browser reads it, so its chapter is well-formed XHTML", async () => {
    const markdown = `Some <b>bold <i>both</b> italic</i> text.

<div hidden><p>One<p>Two</div>

<!-- a -- note -->
`;
    const book = await bookOf(siteOf({ "index.md": markdown }, epubPlugin()));
    const text = book.text("OEBPS/chapter-0.xhtml");
    const chapter = parseXhtml(text);
    expect(chapter.querySelector("b")?.textContent).toBe("bold both");
    expect(chapter.querySelectorAll("div p")).toHaveLength(2);
    expect(text).toContain('<div hidden="hidden">');
    expect(text).not.toContain("note");
  });

  test("the pages that the meta files leave out of the page tree follow its pages", async () => {
    const site = createSite({
      files: [
        { type: "meta", path: "meta.json", data: { pages: ["index"] } },
        { type: "page", path: "index.md", data: { title: "Home" } },
        { type: "page", path: "hidden.md", data: { title: "Hidden" } },
      ],
    })
      .plugins({ name: "text", getPageText: () => "Hi.\n" }, epubPlugin({ title: "Book" }))
      .config({});
    const book = await bookOf(site);
    const titles = [...book.text("OEBPS/toc.xhtml").matchAll(/\.xhtml">([^<]+)</g)];
    expect(titles.map(([, title]) => title)).toEqual(["Home", "Hidden"]);
  });

  test("a page with `noindex` is left out, as of every output, and `filter` narrows the others by their env", async () => {
    const envs: string[] = [];
    const site = createSite({
      files: [
        { type: "meta", path: "meta.json", data: { pages: ["index", "draft", "guide"] } },
        { type: "page", path: "index.md", data: { title: "Home" } },
        { type: "page", path: "draft.md", data: { title: "Draft", noindex: true } },
        { type: "page", path: "guide.md", data: { title: "Guide" } },
      ],
    })
      .plugins(
        { name: "text", getPageText: () => "Hi.\n" },
        epubPlugin({
          title: "Book",
          filter: ({ page, path, lang }) => {
            envs.push(`${lang} ${path}`);
            return page!.path !== "index.md";
          },
        }),
      )
      .config({});
    const book = await bookOf(site);
    const titles = [...book.text("OEBPS/toc.xhtml").matchAll(/\.xhtml">([^<]+)</g)];
    expect(titles.map(([, title]) => title)).toEqual(["Guide"]);
    expect(envs).toEqual(["en /", "en /draft", "en /guide"]);
  });

  test("`lang` makes the book of a language's pages, with its name and tag, and a language the site lacks fails", async () => {
    const pagesOf = (lang: "en" | "ja") => i18nSiteOf(epubPlugin({ lang, path: "/ja/docs.epub" }));

    const book = open(await buildBook(pagesOf("ja"), {}, "/ja/docs.epub"));
    const opf = book.text("OEBPS/content.opf");
    expect(opf).toContain("<dc:title>アクメ</dc:title>");
    expect(opf).toContain("<dc:language>ja-JP</dc:language>");
    const titles = [...book.text("OEBPS/toc.xhtml").matchAll(/\.xhtml">([^<]+)</g)];
    expect(titles.map(([, title]) => title)).toEqual(["index.ja", "guide.ja"]);
    expect(book.text("OEBPS/chapter-1.xhtml")).toContain("Text of guide.ja.md.");

    await expect(serveSite(pagesOf("fr" as "en")).build()).rejects.toThrow(
      '`lang` of `epubPlugin()` is "fr", which isn\'t a language of the site: use one of "en", "ja".',
    );
  });

  test("two books at one path fail the build, naming both plugins", async () => {
    await expect(
      serveSite(i18nSiteOf(epubPlugin({ lang: "en" }), epubPlugin({ lang: "ja" }))).build(),
    ).rejects.toThrow(
      'The plugin "epub:/docs.epub" emits "/docs.epub", which the plugin "epub:/docs.epub" emitted already. Emit it at another path.',
    );
  });

  test("the title is `title`, or else `site.name`, and a book without either fails with the fix", async () => {
    const titled = siteOf({ "index.md": "Hi.\n" }, epubPlugin({ title: "The Book" }));
    const opf = (await bookOf(titled)).text("OEBPS/content.opf");
    expect(opf).toContain("<dc:title>The Book</dc:title>");

    const untitled = createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).plugins({ name: "text", getPageText: () => "Hi.\n" }, epubPlugin());
    await expect(serveSite(untitled).build()).rejects.toThrow(
      "The book has no title: give `title` to `epubPlugin()`, or `site.name` to the config.",
    );
  });

  test("`path` names the file, so a site can have two books", async () => {
    const site = siteOf(
      { "index.md": "Hi.\n" },
      epubPlugin(),
      epubPlugin({ path: "/downloads/acme.epub", title: "Acme" }),
    );
    const { files } = await serveSite(site).build();
    expect(files.get("/docs.epub")).toBeInstanceOf(Uint8Array);
    const other = open(files.get("/downloads/acme.epub") as Uint8Array);
    expect(other.text("OEBPS/content.opf")).toContain("<dc:title>Acme</dc:title>");
  });

  test("two builds of a site give the same bytes, dated by the last change of the pages or by `SOURCE_DATE_EPOCH`", async () => {
    const dates: Record<string, Date> = {
      "index.md": new Date("2024-05-02T10:00:00.250Z"),
      "guide.md": new Date("2023-01-01T00:00:00Z"),
    };
    const site = siteOf(
      { "index.md": "Welcome.\n", "guide.md": "Read this.\n" },
      { name: "dates", getPageLastModified: (page) => dates[page.path] },
      epubPlugin(),
    );
    vi.stubEnv("SOURCE_DATE_EPOCH", undefined);
    onTestFinished(() => void vi.unstubAllEnvs());
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const first = await buildBook(site);
    vi.setSystemTime(new Date("2026-06-01T12:34:56Z"));
    expect(await buildBook(site)).toEqual(first);

    const opf = open(first).text("OEBPS/content.opf");
    expect(opf).toContain('<meta property="dcterms:modified">2024-05-02T10:00:00Z</meta>');
    expect(opf).toMatch(
      /<dc:identifier id="BookId">urn:uuid:[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}<\/dc:identifier>/,
    );

    vi.stubEnv("SOURCE_DATE_EPOCH", "1700000000");
    const epoch = open(await buildBook(site)).text("OEBPS/content.opf");
    expect(epoch).toContain('<meta property="dcterms:modified">2023-11-14T22:13:20Z</meta>');

    vi.stubEnv("SOURCE_DATE_EPOCH", "2023-11-14");
    await expect(serveSite(site).build()).rejects.toThrow(
      '`SOURCE_DATE_EPOCH` is "2023-11-14", which the book reads as the seconds since 1970, like "1700000000": fix it or unset it.',
    );
  });

  test("two books of a site have identifiers of their own", async () => {
    const site = siteOf(
      { "index.md": "Hi.\n" },
      epubPlugin(),
      epubPlugin({ path: "/downloads/acme.epub" }),
    );
    const { files } = await serveSite(site).build();
    const identifier = (at: string) =>
      /<dc:identifier id="BookId">([^<]+)</.exec(
        open(files.get(at) as Uint8Array).text("OEBPS/content.opf"),
      )?.[1];
    expect(identifier("/docs.epub")).toMatch(/^urn:uuid:/);
    expect(identifier("/docs.epub")).not.toBe(identifier("/downloads/acme.epub"));
  });

  test("the book is a file of the build, which a request of the site never makes", async () => {
    const get = serveSite(siteOf({ "index.md": "Hi.\n" }, epubPlugin()));
    expect((await get("/docs.epub")).status).toBe(404);
  });
});

describe("images", () => {
  async function remote(): Promise<string> {
    const server = createServer((request, response) => {
      if (request.url === "/remote.png") {
        response.writeHead(200, { "Content-Type": "image/png" }).end(PNG);
      } else if (request.url === "/internal.png") {
        response.writeHead(200, { "Content-Type": "application/json" }).end('{"secret":1}');
      } else response.writeHead(404).end();
    }).listen(0);
    onTestFinished(() => void server.close());
    await once(server, "listening");
    return `http://localhost:${(server.address() as AddressInfo).port}`;
  }

  test("a file of the build, a relative path, a data URL and another site, each once, and a missing one left out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    const origin = await remote();
    const markdown = `![Logo](/logo.svg)

![](./pic.svg) ![](/missing.png) <img src="/logo.svg">

![Dot](data:image/png;base64,${PNG.toString("base64")}) ![Remote](${origin}/remote.png)
`;
    const site = siteOf({ "index.md": "Hi.\n", "guide.md": markdown }, epubPlugin());
    const book = await bookOf(site, {
      "logo.svg": SVG,
      "pic.svg": SVG.replace('"1"', '"2"'),
    });
    const chapter = parseXhtml(book.text("OEBPS/chapter-1.xhtml"));
    expect(
      [...chapter.querySelectorAll("img")].map((img) => [
        img.getAttribute("src"),
        img.getAttribute("alt"),
      ]),
    ).toEqual([
      ["images/0.svg", "Logo"],
      ["images/1.svg", ""],
      ["images/0.svg", ""],
      ["images/2.png", "Dot"],
      ["images/3.png", "Remote"],
    ]);
    expect(book.text("OEBPS/images/0.svg")).toBe(SVG);
    expect(book.text("OEBPS/images/1.svg")).toContain('width="2"');
    expect(book.files["OEBPS/images/2.png"]).toEqual(new Uint8Array(PNG));
    expect(book.files["OEBPS/images/3.png"]).toEqual(new Uint8Array(PNG));
    expect(book.text("OEBPS/content.opf")).toContain(
      '<item id="image_3" href="images/3.png" media-type="image/png" />',
    );
    expect(warn).toHaveBeenCalledWith(
      '[@vuesho/epub] The image "/missing.png" of "/guide" is left out of the book: it is no file of the build.',
    );
  });

  test("an image of another site that can't be read, or a file of the disk, is left out too, with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    const origin = await remote();
    const dir = mkdtempSync(path.join(tmpdir(), "vuesho-epub-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(path.join(dir, "secret.png"), "secret");
    const file = pathToFileURL(path.join(dir, "secret.png")).href;
    const markdown = `![](${origin}/gone.png) <img src="${file}"> ![](http://localhost:1/down.png)\n`;
    const book = await bookOf(siteOf({ "index.md": markdown }, epubPlugin()));
    expect(book.text("OEBPS/chapter-0.xhtml")).not.toContain("<img");
    const reasons = warn.mock.calls.map(([message]) => String(message));
    expect(reasons).toHaveLength(3);
    expect(reasons[0]).toBe(
      `[@vuesho/epub] The image "${origin}/gone.png" of "/" is left out of the book: it answers 404.`,
    );
    expect(reasons[1]).toBe(
      `[@vuesho/epub] The image "${file}" of "/" is left out of the book: a book holds only the files of the site's build and the images of URLs of HTTP and of data.`,
    );
    expect(reasons[2]).toMatch(
      `The image "http://localhost:1/down.png" of "/" is left out of the book: it can't be read: `,
    );
  });

  test("a response of another site is an image only by its type, whatever the extension of its path", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    const origin = await remote();
    const book = await bookOf(
      siteOf({ "index.md": `![](${origin}/internal.png)\n` }, epubPlugin()),
    );
    expect(book.text("OEBPS/chapter-0.xhtml")).not.toContain("<img");
    expect(warn).toHaveBeenCalledWith(
      `[@vuesho/epub] The image "${origin}/internal.png" of "/" is left out of the book: it isn't an image.`,
    );
  });

  test("the cover is a file of the build, and a missing one fails the book", async () => {
    const site = siteOf({ "index.md": "Hi.\n" }, epubPlugin({ cover: "/cover.svg" }));
    const book = await bookOf(site, { "cover.svg": SVG });
    expect(book.text("OEBPS/cover.svg")).toBe(SVG);
    const opf = book.text("OEBPS/content.opf");
    expect(opf).toContain(
      '<item id="image_cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image" />',
    );
    expect(opf).toContain('<meta name="cover" content="image_cover" />');

    const missing = siteOf({ "index.md": "Hi.\n" }, epubPlugin({ cover: "/cover.png" }));
    await expect(serveSite(missing).build()).rejects.toThrow(
      'The cover "/cover.png" of the book can\'t be read: it is no file of the build.',
    );
  });

  test("the cover is a path of the project or a URL", async () => {
    const file = path.join(dir, "cover.png");
    writeFileSync(file, PNG);
    const origin = await remote();
    for (const cover of [path.relative(process.cwd(), file), `${origin}/remote.png`]) {
      const book = await bookOf(siteOf({ "index.md": "Hi.\n" }, epubPlugin({ cover })));
      expect(book.files["OEBPS/cover.png"], cover).toEqual(new Uint8Array(PNG));
    }
  });
});

describe("`outputPath`", () => {
  test("the build also writes the book there, and `path: false` writes it there only", async () => {
    const out = mkdtempSync(path.join(dir, "out-"));
    const both = path.join(out, "both/docs.epub");
    const site = siteOf({ "index.md": "Hi.\n" }, epubPlugin({ outputPath: both }));
    const { files } = await serveSite(site).build();
    expect(new Uint8Array(readFileSync(both))).toEqual(files.get("/docs.epub"));

    const only = path.join(out, "only/docs.epub");
    const own = siteOf({ "index.md": "Hi.\n" }, epubPlugin({ path: false, outputPath: only }));
    expect((await serveSite(own).build()).files.has("/docs.epub")).toBe(false);
    expect(open(new Uint8Array(readFileSync(only))).names).toContain("OEBPS/chapter-0.xhtml");
  });

  test("`path: false` without `outputPath` fails, since the book goes nowhere", () => {
    expect(() => epubPlugin({ path: false })).toThrow(
      '`epubPlugin()` has `path: false` and no `outputPath`, so it writes the book nowhere: give `outputPath`, like "docs.epub", or a `path`.',
    );
  });

  test("a static build has the book", async () => {
    const site = siteOf({ "index.md": "Hi.\n" }, epubPlugin());
    const { files } = await serveSite(site, { static: true }).build();
    expect(files.get("/docs.epub")).toBeInstanceOf(Uint8Array);
  });
});

describe("a site", () => {
  let root: string;
  beforeAll(async () => {
    root = await createProject(
      {
        "content/index.md":
          "---\ntitle: Home\n---\n\n![A picture](./pic.png)\n\n![The logo](/logo.png)\n",
        "content/guide.md": "---\ntitle: Guide\n---\n\nRead the [home](./index.md).\n",
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { epubPlugin } from "@vuesho/epub";

const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(epubPlugin({ outputPath: "book/docs.epub" }))
  .config({ site: { name: "Acme" } });
`,
        "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ base: "/docs/", build: { assetsInlineLimit: 0 }, plugins: [vuesho()] });
`,
      },
      ["@vuesho/epub"],
    );
    writeFileSync(path.join(root, "content/pic.png"), PNG);
    mkdirSync(path.join(root, "public"));
    writeFileSync(path.join(root, "public/logo.png"), Buffer.concat([PNG, Buffer.from([0])]));
    build(root);
  }, 120_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test("the build writes the book with the images of the pages, under the base path, and into `outputPath`", () => {
    const bytes = readFileSync(path.join(root, ".output/public/docs.epub"));
    const book = open(new Uint8Array(bytes));
    const chapter = parseXhtml(book.text("OEBPS/chapter-0.xhtml"));
    expect([...chapter.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([
      "images/0.png",
      "images/1.png",
    ]);
    expect(book.files["OEBPS/images/0.png"]).toEqual(new Uint8Array(PNG));
    expect(book.files["OEBPS/images/1.png"]).toHaveLength(PNG.length + 1);
    expect(book.text("OEBPS/chapter-1.xhtml")).toContain('<a href="chapter-0.xhtml">home</a>');
    expect(readFileSync(path.join(root, "book/docs.epub"))).toEqual(bytes);
  });

  test("the dev server has no book, which only a build writes", async () => {
    const origin = await listenDev(await startDev(root));
    expect((await fetch(`${origin}/docs.epub`)).status).toBe(404);
  });
});
