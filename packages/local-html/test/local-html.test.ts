import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test, vi } from "vitest";
import { createSite, llmsPlugin, type Plugin, type Source } from "vuesho/config";
import { createHighlights } from "vuesho/highlight";
import type { ElementContent, Root } from "hast";
import { writeFiles } from "@vuesho/testing/files";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { fetchContent, serve as serveSite } from "@vuesho/testing/serve";
import { createLocalHtml, localHtmlPlugin } from "../src";

type Options = Omit<Parameters<typeof createLocalHtml>[0], "dir">;

// HTML files that a site receives are pages adapted to the docs, as `@fumadocs/local-html` adapts them.

// The real path, since the folder the server runs in is one.
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-local-html-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP8z8DwnwEJMCJzACpoBAD/0j8HAAAAAElFTkSuQmCC",
    "base64",
  ),
);

let folders = 0;
function folder(files: Record<string, string | Uint8Array>) {
  const dir = path.join(root, String(folders++));
  writeFiles(dir, files);
  return dir;
}

/** The plugin of the pages and of the other files of every folder, with `plugins`. */
const serve = (source: Source, plugins: Plugin<any, any>[], base?: string) =>
  serveSite(createSite(source).plugins(localHtmlPlugin(), ...plugins), { base });

function siteOf(
  files: Record<string, string | Uint8Array>,
  options: Options = {},
  ...plugins: Plugin[]
) {
  const pages = createLocalHtml({ dir: folder(files), ...options });
  return serve(pages.source(), plugins);
}

/** An element of the tree of a page, with its tag, its properties and its children. */
type Node = string | Element;
type Element = { tag: string; props?: Record<string, unknown>; children?: Node[] };

const nodesOf = (nodes: readonly ElementContent[]): Node[] =>
  nodes.flatMap((node): Node[] => {
    if (node.type === "text") return [node.value];
    if (node.type !== "element") return [];
    const { tagName: tag, properties, children } = node;
    return [
      {
        tag,
        ...(Object.keys(properties).length > 0 && { props: properties }),
        ...(children.length > 0 && { children: nodesOf(children) }),
      },
    ];
  });

async function treeOf(get: ReturnType<typeof serve>, url: string): Promise<Node[]> {
  const body = (await fetchContent(get, url)).body as { type: string; props: { tree: Root } };
  expect(body.type).toBe("local-html");
  return nodesOf(body.props.tree.children as ElementContent[]);
}

/** The tree without the white space between its elements, which the browser parses as the server writes it. */
function trimmed(tree: readonly Node[]): Node[] {
  return tree.flatMap((node): Node[] => {
    if (typeof node === "string") return node.trim() ? [node] : [];
    return [node.children ? { ...node, children: trimmed(node.children) } : node];
  });
}

function find(tree: readonly Node[], tag: string): Element[] {
  return tree.flatMap((node) =>
    typeof node === "string"
      ? []
      : [...(node.tag === tag ? [node] : []), ...find(node.children ?? [], tag)],
  );
}

describe("the pages", () => {
  const get = siteOf({
    "deliverable.html": fixture("deliverable.html"),
    "fragment.html": fixture("fragment.html"),
    "guide/untitled.html":
      "<!doctype html><html><head><title>  </title></head><body><p>x</p></body></html>",
    "guide/chart.html": "<p>intro</p><svg><title>Chart label</title></svg>",
    "guide/meta.json": '{ "title": "The Guide", "pages": ["untitled", "chart"] }',
  });

  test("have the title, the description, the icon and every `<meta name>` of their documents, and their HTML on the server", async () => {
    expect((await fetchContent(get, "/deliverable")).data).toEqual({
      title: "Product Kickoff",
      description: "Kickoff deck for the product team.",
      metadata: { description: "Kickoff deck for the product team.", author: "Docs Team" },
    });
    // The metas of `@fumadocs/local-html` set them without a document.
    expect((await fetchContent(get, "/fragment")).data).toMatchObject({
      title: "A Fragment Page",
      description: "Content without a document.",
      icon: "FileText",
    });
    // A page without a title, or with only the title of an SVG image, has the name of its file.
    expect((await fetchContent(get, "/guide/untitled")).pageData.title).toBe("untitled");
    expect((await fetchContent(get, "/guide/chart")).pageData.title).toBe("chart");
  });

  test("a meta file of a folder sets its title and the order of its pages in the sidebar", async () => {
    const tree = (await get.context()).getPageTree();
    const guide = (tree.children as { type: string }[]).find((node) => node.type === "folder");
    expect(guide).toMatchObject({
      name: "The Guide",
      children: [{ url: "/guide/untitled" }, { url: "/guide/chart" }],
    });
  });
});

describe("a document", () => {
  const get = siteOf(
    { "deliverable.html": fixture("deliverable.html"), "chart.png": png },
    {},
    llmsPlugin(),
  );

  test("keeps its content, without its scripts, styles, chrome, classes and event handlers", async () => {
    const json = JSON.stringify(await treeOf(get, "/deliverable"));
    // The content is the `<main>`, so the chrome of the document is left out with its scripts and styles.
    expect(json).not.toContain("wordmark");
    expect(json).not.toContain("inline analytics");
    expect(json).not.toContain("font-family");
    expect(json).not.toContain("onclick");
    // Only the code block has a class and a style, those of its highlighter.
    for (const name of ["display", "lede", "evidence", "num", "text-align"])
      expect(json).not.toContain(name);
    expect(json).toContain('{"tag":"strong","children":["March"]}');
  });

  test("keeps its elements, with the URLs and the sizes that the Markdown elements take", async () => {
    const tree = trimmed(await treeOf(get, "/deliverable"));
    expect(find(tree, "h2")[0]).toEqual({ tag: "h2", props: { id: "goals" }, children: ["Goals"] });
    expect(find(tree, "a")[0]).toEqual({
      tag: "a",
      props: { href: "https://acme.dev/plan" },
      children: ["the plan"],
    });
    // An image of the folder comes from the route of its files, without a size that the image component can't take.
    expect(find(tree, "img")[0]).toEqual({
      tag: "img",
      props: { src: "/local-html-files/chart.png", alt: "The chart", width: 320 },
    });
    expect((await get("/local-html-files/chart.png")).headers.get("Content-Type")).toBe(
      "image/png",
    );
  });

  test("highlights its code blocks with the highlighter of the site, in the language of the `<pre>`", async () => {
    const [pre] = find(await treeOf(get, "/deliverable"), "pre");
    expect(pre).toMatchObject({ tag: "pre", props: { class: expect.stringContaining("shiki") } });
    const [code] = pre!.children as Element[];
    expect(code!.tag).toBe("code");
    expect(code!.props!.innerHTML).toContain("weeks");
    // The color of a keyword of JavaScript, which plain text doesn't have.
    expect(code!.props!.innerHTML).toMatch(/--shiki-light:#d73a49/i);
  });

  test("has its table of contents and its search records, by the ids of its headings", async () => {
    const content = await fetchContent(get, "/deliverable");
    expect(content.toc).toEqual([
      { title: "Product Kickoff", url: "#product-kickoff", depth: 1 },
      { title: "Goals", url: "#goals", depth: 2 },
      { title: ["The ", { type: "code", children: ["Roadmap"] }], url: "#the-roadmap", depth: 2 },
    ]);
    const ctx = await get.context();
    expect(
      (await ctx.getPageStructuredData(ctx.getPage("/deliverable")!))?.contents,
    ).toContainEqual({
      heading: "goals",
      content: "Validate demand",
    });
  });

  test("has its Markdown for LLMs", async () => {
    expect(await (await get("/deliverable.md")).text()).toBe(
      [
        "# Product Kickoff",
        "",
        "Kickoff deck for the product team.",
        "",
        "# Product Kickoff",
        "",
        "What we are building and why it matters.",
        "",
        "## Goals",
        "",
        "Ship the first slice by **March**, see [the plan](https://acme.dev/plan).",
        "",
        "- Validate demand",
        "- Deliver the aha-moment",
        "",
        "## The `Roadmap`",
        "",
        "| Phase | Weeks |",
        "| ----- | ----- |",
        "| Now   | 4     |",
        "",
        "![The chart](/local-html-files/chart.png)",
        "",
        "```js",
        "const weeks = 4;",
        "```",
        "",
      ].join("\n"),
    );
  });
});

describe("the content", () => {
  test("is the only `<main>` or `<article>` with content, or else the `<body>` without its chrome", async () => {
    const get = siteOf({
      "articles.html": "<article><p>one</p></article><article><p>two</p></article>",
      "empty-main.html": "<!doctype html><html><body><main></main><p>real</p></body></html>",
      "body.html":
        "<!doctype html><html><body><header>chrome</header><nav>links</nav><p>content</p><footer>end</footer></body></html>",
    });
    const text = async (url: string) => JSON.stringify(await treeOf(get, url));
    // Both articles stay, rather than the page being cut to the first.
    expect(await text("/articles")).toContain("two");
    expect(await text("/empty-main")).toContain("real");
    const body = await text("/body");
    expect(body).toContain("content");
    for (const chrome of ["chrome", "links", "end"]) expect(body).not.toContain(chrome);
  });

  test("has no embedded document, form, script URL or prop that Vue reads itself", async () => {
    const get = siteOf({
      "a.html":
        '<p ref="x" key="y"><a href="javascript:steal()">click</a></p><iframe src="https://evil.example"></iframe><object data="x"></object><embed src="y"><form action="https://evil.example"><input name="q"></form>',
    });
    // Without its script URL, the link is an anchor, which the link component doesn't render.
    expect(await treeOf(get, "/a")).toEqual([
      { tag: "p", children: [{ tag: "a", children: ["click"] }] },
    ]);
  });

  test("has no URL that runs code in a form a browser reads as one, on any element, the links that the link component doesn't render included", async () => {
    // A browser removes the controls and spaces around a URL and the tabs and newlines in it before it reads the scheme.
    const forms = [
      "jav&#x09;ascript:steal()",
      "java&#x0A;script:steal()",
      "javas&#x0D;cript:steal()",
      "&#x01;javascript:steal()",
      "&#x1F; &#x0C;JavaScript:steal()",
      "vb&#x09;script:steal()",
    ];
    // Each element with the attribute of its URL: a link of HTML, which the link component renders, and the links of an
    // image map, of SVG and of MathML, which render as they are, a button that submits a form, and the pings of a link.
    const elements = [
      (url: string) => `<p><a href="${url}">link</a></p>`,
      (url: string) => `<map name="m"><area href="${url}" alt="area"></map>`,
      (url: string) => `<svg><a href="${url}"><text>svg</text></a></svg>`,
      (url: string) => `<svg><a xlink:href="${url}"><text>xlink</text></a></svg>`,
      (url: string) => `<math><mtext href="${url}">math</mtext></math>`,
      (url: string) => `<button formaction="${url}">button</button>`,
      (url: string) => `<p><a href="/ok" ping="/count ${url}">ping</a></p>`,
    ];
    const get = siteOf({
      "a.html": forms.flatMap((url) => elements.map((element) => element(url))).join(""),
    });
    const tree = await treeOf(get, "/a");
    const props = (nodes: readonly Node[]): Record<string, unknown>[] =>
      nodes.flatMap((node) =>
        typeof node === "string" ? [] : [node.props ?? {}, ...props(node.children ?? [])],
      );
    const all = props(tree);
    expect(find(tree, "a")).toHaveLength(forms.length * 4);
    for (const tag of ["area", "mtext", "button"]) {
      expect(find(tree, tag), tag).toHaveLength(forms.length);
    }
    // The scheme of a URL as a browser reads it.
    const runs = (url: string) =>
      ["javascript:", "vbscript:"].includes(URL.parse(url, "https://localhost/")?.protocol ?? "");
    // A list of pings is split at its white space.
    const urls = all.flatMap((each) =>
      Object.values(each).flatMap((value) => String(value).split(/\s+/)),
    );
    expect(urls.filter(runs)).toEqual([]);
    for (const name of ["href", "xLinkHref", "formAction"]) {
      const kept = all.flatMap((each) => (each[name] === undefined ? [] : [each[name]]));
      expect(
        kept.filter((url) => url !== "/ok"),
        name,
      ).toEqual([]);
    }
  });

  test("has no animation of SVG that sets a link to a URL that runs code, while other animations keep their values", async () => {
    const get = siteOf({
      "a.html": [
        '<svg><a href="/ok">',
        '<set attributeName="href" to="javascript:steal()"/>',
        '<set attributeName=" xlink:href " to="jav&#x09;ascript:steal()"/>',
        '<animate attributeName="href" values="/a; &#x01;javascript:steal()" from="javascript:steal()" by="vbscript:steal()" dur="1s"/>',
        '<animate attributeName="xlink:href" values="/a;/b" from="/a" to="/b" dur="1s"/>',
        '<animate attributeName="fill" values="javascript:red;blue" dur="1s"/>',
        "<text>open</text></a></svg>",
      ].join(""),
    });
    const tree = await treeOf(get, "/a");
    const props = (tag: string) => find(tree, tag).map((node) => node.props);
    expect(props("set")).toEqual([{ attributeName: "href" }, { attributeName: " xlink:href " }]);
    expect(props("animate")).toEqual([
      { attributeName: "href", dur: "1s" },
      { attributeName: "xlink:href", values: "/a;/b", from: "/a", to: "/b", dur: "1s" },
      // Only the values of an animation of a link are URLs.
      { attributeName: "fill", values: "javascript:red;blue", dur: "1s" },
    ]);
  });

  test("keeps an anchor without `href`, which the body renders without the link component", async () => {
    const get = siteOf({ "a.html": '<p><a id="top"></a>Text, <a href="#top">to the top</a></p>' });
    expect(await treeOf(get, "/a")).toEqual([
      {
        tag: "p",
        children: [
          { tag: "a", props: { id: "top" } },
          "Text, ",
          { tag: "a", props: { href: "#top" }, children: ["to the top"] },
        ],
      },
    ]);
  });

  test("gives a heading an id that no element of its document has, from its text without the markup left out", async () => {
    const get = siteOf({
      "a.html":
        '<h2>Setup</h2><h2 id="setup">Other</h2><h3><svg><title>Rocket icon</title></svg>Getting   Started</h3>',
    });
    expect((await fetchContent(get, "/a")).toc).toEqual([
      { title: "Setup", url: "#setup-1", depth: 2 },
      { title: "Other", url: "#setup", depth: 2 },
      { title: "Getting Started", url: "#getting-started", depth: 3 },
    ]);
  });

  test("keeps an SVG image as it is", async () => {
    const get = siteOf({
      "a.html":
        '<svg viewBox="0 0 10 10"><a href="#x"><circle r="1" stroke-width="2"></circle></a></svg>',
    });
    expect(trimmed(await treeOf(get, "/a"))).toEqual([
      {
        tag: "svg",
        props: { viewBox: "0 0 10 10" },
        children: [
          {
            tag: "a",
            props: { href: "#x" },
            children: [{ tag: "circle", props: { r: "1", strokeWidth: "2" } }],
          },
        ],
      },
    ]);
  });

  test("follows `selectContent`, `exclude` and `adaptStyles`", async () => {
    const get = siteOf(
      { "a.html": '<div id="app"><p class="big">kept</p><aside>note</aside></div><p>outside</p>' },
      {
        selectContent: (tree) =>
          tree.children.find(
            (node) => node.type === "element" && node.properties.id === "app",
          ) as never,
        exclude: ["aside"],
        adaptStyles: false,
      },
    );
    expect(trimmed(await treeOf(get, "/a"))).toEqual([
      { tag: "p", props: { className: ["big"] }, children: ["kept"] },
    ]);
  });
});

describe("a code block", () => {
  const blockOf = async (html: string, options: Options = {}) => {
    const [pre] = find(await treeOf(siteOf({ "a.html": html }, options), "/a"), "pre");
    return pre!;
  };

  test("in an unknown language, or in none, is plain text", async () => {
    for (const html of [
      '<pre><code class="language-xyz">plain text</code></pre>',
      "<pre><code>plain text</code></pre>",
    ]) {
      const pre = await blockOf(html);
      expect(JSON.stringify(pre)).toContain("plain text");
      expect(pre.props?.class).toContain("shiki");
    }
  });

  test("that another tool highlighted is highlighted again from its text", async () => {
    const pre = await blockOf(
      '<pre><code class="language-js"><span class="hljs-keyword">const</span> a = 1;</code></pre>',
    );
    expect(JSON.stringify(pre)).not.toContain("hljs-keyword");
    expect(JSON.stringify(pre)).toContain("--shiki-light");
  });

  test("stays as it is with `highlighter: false`, and takes another highlighter", async () => {
    expect(
      await blockOf('<pre><code class="language-ts">const a = 1;</code></pre>', {
        highlighter: false,
      }),
    ).toEqual({
      tag: "pre",
      children: [
        { tag: "code", props: { className: ["language-ts"] }, children: ["const a = 1;"] },
      ],
    });
    const own = await blockOf('<pre><code class="language-ts">const a = 1;</code></pre>', {
      highlighter: createHighlights({
        transformers: [{ name: "own", pre: (pre) => void (pre.properties["data-own"] = "") }],
      }),
    });
    expect(own.props).toHaveProperty("data-own");
  });
});

describe("the files of the folder", () => {
  const dir = folder({
    "docs/report.html":
      '<p><img src="../images/a.png" srcset="../images/a.png 1x, ../images/b.png 2x"><a href="../files/data.csv">data</a> <a href="other.html">other</a> <img src="//cdn.example.com/x.png"></p>',
    "docs/other.html": "<p>other</p>",
    "images/a.png": png,
    "images/b.png": png,
    "files/data.csv": "a,b\n",
    "secret/draft.html": "<p>draft</p>",
    "secret/notes.json": "{}",
    ".hidden/a.png": png,
  });
  const pages = createLocalHtml({ dir, include: ["docs/**/*.html"] });
  const get = serve(pages.source(), [], "/base/");

  test("lead to the route of the files, which serves no page, meta file or hidden file", async () => {
    const tree = trimmed(await treeOf(get, "/docs/report"));
    const [img, cdn] = find(tree, "img");
    expect(img!.props).toEqual({
      src: "/base/local-html-files/images/a.png",
      srcSet: "/base/local-html-files/images/a.png 1x, /base/local-html-files/images/b.png 2x",
    });
    // A URL without a protocol gets HTTPS, which the image component takes.
    expect(cdn!.props).toEqual({ src: "https://cdn.example.com/x.png" });
    // The link component adds the base path, while a link to a page keeps its URL as it is written.
    expect(find(tree, "a").map((a) => a.props?.href)).toEqual([
      "/local-html-files/files/data.csv",
      "other.html",
    ]);
    expect(await (await get("/base/local-html-files/files/data.csv")).text()).toBe("a,b\n");
    for (const file of [
      "docs/other.html",
      "secret/draft.html",
      "secret/notes.json",
      ".hidden/a.png",
    ]) {
      expect((await get(`/base/local-html-files/${file}`)).status).toBe(404);
    }
  });
});

/** A folder with a page that shows an image of the same path as in another folder. */
const chartFolder = (text: string) =>
  folder({ "index.html": '<p><img src="chart.png" alt="A chart"></p>', "chart.png": text });

test("one plugin renders the pages of every folder, and serves the files of each at its route", async () => {
  const [reports, decks] = [chartFolder("reports"), chartFolder("decks")];
  const site = createSite({
    reports: createLocalHtml({ dir: reports, files: { path: "/reports-files" } }).source({
      baseDir: "reports",
    }),
    decks: createLocalHtml({ dir: decks, files: { path: "/decks-files" } }).source({
      baseDir: "decks",
    }),
  }).plugins(localHtmlPlugin());
  const get = serveSite(site);
  for (const name of ["reports", "decks"]) {
    expect(find(await treeOf(get, `/${name}`), "img")).toEqual([
      { tag: "img", props: { src: `/${name}-files/chart.png`, alt: "A chart" } },
    ]);
    expect(await (await get(`/${name}-files/chart.png`)).text()).toBe(name);
  }
  // A static build writes the pages and the files of both.
  const { files } = await serveSite(site, { static: true }).build();
  for (const name of ["reports", "decks"]) {
    expect(files.has(`/${name}-files/chart.png`)).toBe(true);
    expect(files.has(`/${name}/index.html`)).toBe(true);
  }
});

test("two folders at one route of their files fail the start, naming both", async () => {
  const [reports, decks] = [chartFolder("reports"), chartFolder("decks")];
  const site = createSite({
    reports: createLocalHtml({ dir: reports }).source({ baseDir: "reports" }),
    decks: createLocalHtml({ dir: decks }).source({ baseDir: "decks" }),
  }).plugins(localHtmlPlugin());
  await expect(serveSite(site)("/reports")).rejects.toThrow(
    `The folders ${reports} and ${decks} both serve their files at "/local-html-files": give one of them another \`files.path\`.`,
  );
});

test("a folder without a page has the route of its files, which serves a file once a read lists it", async () => {
  const dir = folder({});
  mkdirSync(dir, { recursive: true });
  const get = serve(createLocalHtml({ dir }).source(), []);
  const ctx = await get.context();
  writeFileSync(path.join(dir, "chart.png"), png);
  await ctx.revalidateLoader();
  expect((await get("/local-html-files/chart.png")).headers.get("Content-Type")).toBe("image/png");
});

test("in development, the plugin watches a folder without a page, whose first page then shows", async () => {
  const dir = folder({});
  mkdirSync(dir, { recursive: true });
  const project = await writeProject(
    {
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createLocalHtml, localHtmlPlugin } from "@vuesho/local-html";

const pages = createLocalHtml({ dir: ${JSON.stringify(dir)} });

export default createSite(pages.source()).plugins(localHtmlPlugin());
`,
    },
    undefined,
    ["@vuesho/local-html"],
  );
  const origin = await listenDev(await startDev(project));
  expect((await fetch(`${origin}/report`)).status).toBe(404);
  writeFileSync(path.join(dir, "report.html"), "<p>A report.</p>");
  await vi.waitFor(async () => expect((await fetch(`${origin}/report`)).status).toBe(200), {
    timeout: 10_000,
  });
});
