import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ElementContent } from "hast";
import MarkdownIt, { type MarkdownIt as Parser } from "markdown-it";
import { afterAll, describe, expect, test, vi } from "vitest";
import { createSite, llmsPlugin, type Plugin, type Site, type Source } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import { createLocalContent, localContentPlugin } from "@vuesho/local-content";
import { writeFiles } from "@vuesho/testing/files";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { fetchContent, serve as serveSite, type Served } from "@vuesho/testing/serve";
import { createObsidian, obsidianPlugin } from "../src";
import { obsidianSyntax } from "../src/syntax";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-vault-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function vault(name: string, files: Record<string, string | Uint8Array>) {
  const dir = path.join(root, name);
  writeFiles(dir, files);
  return dir;
}

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP8z8DwnwEJMCJzACpoBAD/0j8HAAAAAElFTkSuQmCC",
    "base64",
  ),
);
const serve = (site: Site, base?: string) => serveSite(site, { base });

type Node = string | { tag: string; props?: Record<string, unknown>; children?: Node[] };

const nodesOfHtml = (nodes: ElementContent[]): Node[] =>
  nodes.flatMap((node): Node[] => {
    if (node.type === "text") return /^\s*\n\s*$/.test(node.value) ? [] : [node.value];
    if (node.type !== "element") return [];
    const { tagName: tag, properties, children } = node;
    return [
      {
        tag,
        ...(Object.keys(properties).length > 0 && { props: properties }),
        ...(children.length > 0 && { children: nodesOfHtml(children) }),
      },
    ];
  });

const treeOf = async (get: Served, url = "/") =>
  nodesOfHtml(
    ((await fetchContent(get, url)).body as { props: { tree: { children: ElementContent[] } } })
      .props.tree.children,
  );

const link = (href: string, text: string) => ({ tag: "a", props: { href }, children: [text] });

async function read<F>(source: Source, ...plugins: Plugin[]): Promise<F[]> {
  let files: F[] = [];
  const reading = source.files as () => Promise<F[]>;
  const site = createSite({ ...source, files: async () => (files = await reading()) } as Source);
  await serve(site.plugins(...plugins))("/");
  return files;
}

describe("the vault", () => {
  const dir = vault("names", {
    "Home.md": "---\naliases: Start\n---\n\n[[notes/Home]]\n",
    "notes/Home.md": "A deeper note.\n",
    "notes/Idea.md": "---\ntitle: 2024\naliases: [Thought]\n---\n",
    "notes/Links.md":
      "[[Home]] [[Home.png]] [[diagram]] [[Start]] [[Thought]] [[./Idea]] [[app]]\n",
    "Home.png": png,
    "attachments/diagram.png": png,
    ".obsidian/app.json": "{}",
  });
  const obsidian = createObsidian({ dir });

  test("names resolve as Obsidian resolves them: a note before an attachment, the shortest path, then aliases", async () => {
    const pages = await read<{ path: string; data: { title: string } }>(obsidian.source());
    expect(pages.map((page) => page.path)).toEqual([
      "Home.md",
      "notes/Home.md",
      "notes/Idea.md",
      "notes/Links.md",
    ]);
    expect(pages.map((page) => page.data.title)).toEqual(["Home", "Home", "2024", "Links"]);

    const get = serve(createSite(obsidian.source()).plugins(obsidianPlugin()));
    expect(await treeOf(get, "/notes/Links")).toEqual([
      {
        tag: "p",
        children: [
          link("/Home", "Home"),
          " ",
          link("/obsidian-files/Home.png", "Home.png"),
          " ",
          link("/obsidian-files/attachments/diagram.png", "diagram"),
          " ",
          link("/Home", "Start"),
          " ",
          link("/notes/Idea", "Thought"),
          " ",
          link("/notes/Idea", "./Idea"),
          " [[app]]",
        ],
      },
    ]);
    expect(await treeOf(get, "/Home")).toEqual([
      { tag: "p", children: [link("/notes/Home", "notes/Home")] },
    ]);
  });

  test("only `meta.json` and `meta.<lang>.json` are meta files, and another JSON file is data", async () => {
    const files = await read<{ type?: string; path: string; data: { title?: string } }>(
      createObsidian({
        dir: vault("meta", {
          "Home.md": "Hello\n",
          "meta.json": '{ "title": "Root" }',
          "guide/meta.zh.json": '{ "title": "指南" }',
          "data/people.json": '["Ada", "Linus"]',
        }),
      }).source(),
    );
    expect(files.filter((file) => file.type === "meta").map((file) => file.path)).toEqual([
      "guide/meta.zh.json",
      "meta.json",
    ]);
    expect(files.map((file) => file.path)).not.toContain("data/people.json");
  });

  test("a note has the frontmatter fields of the plugins, validated by their schemas", async () => {
    const own = vault("fields", { "Note.md": "---\n_meta: get\nother: kept\n---\n" });
    const upper: Plugin = {
      name: "test:meta",
      frontmatter: {
        _meta: {
          "~standard": {
            version: 1,
            vendor: "test",
            validate: (value) => ({ value: String(value).toUpperCase() }),
          },
        },
      },
    };
    const [note] = await read<{ data: Record<string, unknown> }>(
      createObsidian({ dir: own }).source(),
      upper,
    );
    expect(note!.data).toMatchObject({ _meta: "GET", other: "kept" });

    const full: Plugin = {
      name: "test:full",
      frontmatter: {
        full: {
          "~standard": { version: 1, vendor: "test", validate: () => ({ value: "plugin" }) },
        },
      },
    };
    const listed = vault("listed", { "Note.md": "---\nfull: true\n---\n" });
    const [kept] = await read<{ data: Record<string, unknown> }>(
      createObsidian({ dir: listed }).source(),
      full,
    );
    expect(kept!.data).toMatchObject({ full: true });
  });

  test("`schema` validates the frontmatter of the notes, and `metaSchema` the meta files", async () => {
    const schema: StandardSchemaV1<unknown, { title?: string; status: string }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => {
          const { title, status } = value as { title?: string; status?: unknown };
          return typeof status === "string"
            ? { value: { title, status } }
            : { issues: [{ message: "expected a status", path: ["status"] }] };
        },
      },
    };
    const metaSchema: StandardSchemaV1<unknown, { title: string }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => ({ value: { ...(value as object), title: "Checked" } }),
      },
    };
    const dir = vault("schemas", {
      "Note.md": "---\nstatus: done\nother: dropped\n---\n",
      "meta.json": '{ "title": "Root" }',
    });
    const files = await read<{ type: string; data: Record<string, unknown> }>(
      createObsidian({ dir, schema, metaSchema }).source(),
    );
    expect(files.map(({ type, data }) => [type, JSON.parse(JSON.stringify(data))])).toEqual([
      ["page", { title: "Note", status: "done" }],
      ["meta", { title: "Checked" }],
    ]);
    const bad = vault("schemas-bad", { "Note.md": "Text.\n" });
    await expect(read(createObsidian({ dir: bad, schema }).source())).rejects.toThrow(
      "status: expected a status",
    );
  });
});

describe("the syntax of Obsidian", () => {
  const dir = vault("syntax", {
    "index.md": `# Home

See [[Guide]], [[Guide#Install it|the install]], [[#Home]] and [[Missing]].

![[diagram.png]]

![[Guide#Install it]]

> [!warning] Be careful
> The body of the callout.

A block with an id ^intro

Visible %%hidden%% text.

%%
A comment of its own.
%%

<b>not a tag</b> {{ not.an.expression }}

\`\`\`dataview
LIST
\`\`\`

\`\`\`ts title="answer.ts"
const answer = 42;
\`\`\`
`,
    "Guide.md": "# Guide\n\nIntro.\n\n## Install it\n\nRun it.\n",
    "attachments/diagram.png": png,
  });
  const obsidian = createObsidian({ dir });
  const app = createSite(obsidian.source()).plugins(obsidianPlugin(), llmsPlugin());
  const get = serve(app);

  test("wikilinks lead to the pages of their notes, with their headings and aliases; an unknown name stays as written", async () => {
    expect(await treeOf(get)).toContainEqual({
      tag: "p",
      children: [
        "See ",
        link("/Guide", "Guide"),
        ", ",
        link("/Guide#install-it", "the install"),
        ", ",
        link("#home", "#Home"),
        " and [[Missing]].",
      ],
    });
  });

  test("Markdown links and images resolve in the vault, by path or by name, and a URL or an unknown name stays", async () => {
    const dir = vault("markdown-links", {
      "index.md":
        "[a](Guide.md#Install%20it) [b](notes/Deep%20Note.md) [c](Deep%20Note) [d](./Guide.md) [e](#Some%20Heading) [f](https://example.com/x) [g](/about) [h](Missing.md)\n\n![pic](diagram.png)\n",
      "Guide.md": "# Guide\n",
      "notes/Deep Note.md": "# Deep\n",
      "attachments/diagram.png": png,
    });
    const own = createObsidian({ dir });
    const tree = (await treeOf(serve(createSite(own.source()).plugins(obsidianPlugin())))) as {
      children: { props?: { href?: string; src?: string } }[];
    }[];
    const urls = tree.flatMap((node) =>
      node.children.flatMap((child) =>
        typeof child === "object" ? [child.props?.href ?? child.props?.src] : [],
      ),
    );
    expect(urls).toEqual([
      "/Guide#install-it",
      "/notes/Deep Note",
      "/notes/Deep Note",
      "/Guide",
      "#some-heading",
      "https://example.com/x",
      "/about",
      "Missing.md",
      "/obsidian-files/attachments/diagram.png",
    ]);
  });

  test("an embed of a medium is its image, from the route of the plugin, and an embed of a note its section", async () => {
    const tree = await treeOf(serve(app, "/base/"));
    expect(tree).toContainEqual({
      tag: "p",
      children: [
        {
          tag: "img",
          props: {
            alt: "diagram.png",
            src: "/base/obsidian-files/attachments/diagram.png",
            width: 2,
            height: 3,
          },
        },
      ],
    });
    expect(tree).toContainEqual({
      tag: "h2",
      props: { id: "install-it" },
      children: ["Install it"],
    });
    expect(tree).toContainEqual({ tag: "p", children: ["Run it."] });
  });

  test("a note has the body `obsidian`, where a callout is an `<obsidian-callout>` with its title and its body", async () => {
    expect((await fetchContent(get, "/")).body).toHaveProperty("type", "obsidian");
    expect(await treeOf(get)).toContainEqual({
      tag: "obsidian-callout",
      props: { type: "warning" },
      children: [
        { tag: "obsidian-callout-title", children: [{ tag: "p", children: ["Be careful"] }] },
        {
          tag: "obsidian-callout-body",
          children: [{ tag: "p", children: ["The body of the callout."] }],
        },
      ],
    });
  });

  test("a block anchor is a section with the id, comments are left out, and tags and `{{ }}` are text", async () => {
    const tree = await treeOf(get);
    expect(tree).toContainEqual({
      tag: "section",
      props: { id: "^intro" },
      children: [{ tag: "p", children: ["A block with an id"] }],
    });
    expect(tree).toContainEqual({ tag: "p", children: ["Visible  text."] });
    expect(JSON.stringify(tree)).not.toContain("comment of its own");
    expect(tree).toContainEqual({
      tag: "p",
      children: ["<b>not a tag</b> {{ not.an.expression }}"],
    });
  });

  test("its table of contents is of its headings, and its Markdown the text of its search data", async () => {
    expect((await fetchContent(get, "/")).toc).toEqual([
      { title: "Home", url: "#home", depth: 1 },
      { title: "Install it", url: "#install-it", depth: 2 },
    ]);
    const text = await (await get("/index.md")).text();
    expect(text).toContain("See Guide, the install, #Home and [[Missing]].");
    expect(text).not.toContain("hidden");
  });

  test("a code block is highlighted with the code themes of the site, with the meta of its info", async () => {
    const tree = (await treeOf(get)) as {
      tag: string;
      props?: { className?: string[]; title?: string };
    }[];
    const pre = tree.filter((node) => node.tag === "pre").at(-1)!;
    expect(pre.props?.className).toContain("shiki");
    expect(pre.props?.title).toBe("answer.ts");
    expect(JSON.stringify(pre)).toContain("answer");
    expect(JSON.stringify(pre)).toContain("--shiki-light");
  });

  test("a code block of a language the highlighter doesn't have is text", async () => {
    const tree = (await treeOf(get)) as { tag: string }[];
    expect(JSON.stringify(tree.find((node) => node.tag === "pre"))).toContain(
      '"children":["LIST"]',
    );
  });
});

describe("the syntax of Obsidian, as Obsidian writes it", () => {
  const dir = vault("obsidian-cases", {
    "index.md": `## R&D

> [!note]
> Only a body.

> [!Custom-Question-Type] Asked
> Why?

The ratio is 10^-3

A block with a long id ^my-block

[a](#R%26D) [b](Other.md#R%26D) [[my note]] [c](notes/MY%20NOTE.md)

[[100%]] [d](C%23.md#C%23%20API) [e](100%25.md) ![[50% off.png]]
`,
    "Other.md": "## R&D\n",
    "notes/My Note.md": "# Mine\n",
    "100%.md": "# Percent\n",
    "C#.md": "## C# API\n",
    "50% off.png": png,
  });
  const get = serve(createSite(createObsidian({ dir }).source()).plugins(obsidianPlugin()));

  test("a callout without a title has its body, and an empty title", async () => {
    expect(await treeOf(get)).toContainEqual({
      tag: "obsidian-callout",
      props: { type: "note" },
      children: [
        { tag: "obsidian-callout-title" },
        { tag: "obsidian-callout-body", children: [{ tag: "p", children: ["Only a body."] }] },
      ],
    });
  });

  test("a callout type can have hyphens", async () => {
    expect(await treeOf(get)).toContainEqual({
      tag: "obsidian-callout",
      props: { type: "custom-question-type" },
      children: [
        { tag: "obsidian-callout-title", children: [{ tag: "p", children: ["Asked"] }] },
        { tag: "obsidian-callout-body", children: [{ tag: "p", children: ["Why?"] }] },
      ],
    });
  });

  test("a block id follows a space, so a caret inside text is text", async () => {
    const tree = await treeOf(get);
    expect(tree).toContainEqual({ tag: "p", children: ["The ratio is 10^-3"] });
    expect(tree).toContainEqual({
      tag: "section",
      props: { id: "^my-block" },
      children: [{ tag: "p", children: ["A block with a long id"] }],
    });
  });

  test("a link reaches a note or a file whose name has `%` or `#`, and a heading with `#`", async () => {
    expect(await treeOf(get)).toContainEqual({
      tag: "p",
      children: [
        link("/100%25", "100%"),
        " ",
        link("/C%23#c-api", "d"),
        " ",
        link("/100%25", "e"),
        " ",
        {
          tag: "img",
          props: {
            alt: "50% off.png",
            src: "/obsidian-files/50%25%20off.png",
            width: 2,
            height: 3,
          },
        },
      ],
    });
    expect((await get("/obsidian-files/50%25%20off.png")).status).toBe(200);
  });

  test("a link reaches a heading with encoded reserved characters, and a note regardless of case", async () => {
    expect(await treeOf(get)).toContainEqual({
      tag: "p",
      children: [
        link("#rd", "a"),
        " ",
        link("/Other#rd", "b"),
        " ",
        link("/notes/My Note", "my note"),
        " ",
        link("/notes/My Note", "c"),
      ],
    });
  });
});

test("a note is parsed with the syntax of Obsidian, then `markdownItPlugins`, and not the Markdown of the site", async () => {
  const dir = vault("options", { "index.md": "See [[index]].\n" });
  const word = (name: string) => (md: Parser) =>
    md.core.ruler.push(`word_${name}`, (state) => {
      for (const token of state.tokens) {
        const last = token.children?.at(-1);
        if (last?.type === "text") last.content += ` ${name}`;
      }
    });
  const textOf = (obsidian: ReturnType<typeof createObsidian>) =>
    treeOf(
      serve(
        createSite(obsidian.source())
          .plugins(obsidianPlugin())
          .config({ markdown: { markdownItPlugins: [word("site")] } }),
      ),
    );
  const tree = (end: string) => [{ tag: "p", children: ["See ", link("/", "index"), end] }];
  expect(await textOf(createObsidian({ dir }))).toEqual(tree("."));
  expect(await textOf(createObsidian({ dir, markdownItPlugins: [word("vault")] }))).toEqual(
    tree(". vault"),
  );
});

function nodesOf(tree: unknown[]): unknown[] {
  return tree.flatMap((node) =>
    typeof node === "object" && node !== null
      ? [node, ...nodesOf((node as { children?: unknown[] }).children ?? [])]
      : [],
  );
}

describe("embeds of notes", () => {
  const dir = vault("embeds", {
    "index.md":
      "# Home\n\n![[Guide#^intro]]\n\n![[Outer]]\n\n- An item ^item\n- Another\n\n![[Guide#^listed]]\n\n![[_x_/*y*]]\n",
    "Guide.md":
      "# Guide\n\nA block with an id ^intro\n\nAfter.\n\n- First\n- A listed block ^listed\n- Last\n",
    "Outer.md": "Outer text, see ![[Inner]] here.\n\n![[Inner]]\n",
    "Inner.md": "Inner text.\n",
    "_x_/*y*.md": "Starred text.\n",
    "Cycle.md": "Cycle text.\n\n![[Again]]\n",
    "Again.md": "Again text.\n\n![[Cycle]]\n",
    "Setup.md":
      "## Setup [!toc]\n\n## Usage\n\nThe page's own.\n\n![[Shared]]\n\n![[Shared#Usage]]\n",
    "Shared.md": "# Shared\n\n## Usage [#use]\n\nShared usage.\n\n## Usage\n\nAgain.\n",
  });
  const obsidian = createObsidian({ dir });
  const get = serve(createSite(obsidian.source()).plugins(obsidianPlugin()));
  const tree = () => treeOf(get);

  test("an embed of a block of a note is the block, which its note marks as a section", async () => {
    const all = nodesOf(await tree());
    expect(all).toContainEqual({ tag: "p", children: ["A block with an id"] });
    expect(JSON.stringify(all)).not.toContain("After.");
    expect(all).toContainEqual({
      tag: "section",
      props: { id: "^item" },
      children: [{ tag: "p", children: ["An item"] }],
    });
  });

  test("an embed of the block of a list item is the block", async () => {
    const all = nodesOf(await tree());
    expect(all).toContainEqual({ tag: "p", children: ["A listed block"] });
    expect(JSON.stringify(all)).not.toMatch(/First|Last/);
  });

  test("an embedded note has its own embeds, on a line of their own and in text", async () => {
    const all = nodesOf(await tree());
    expect(all).toContainEqual({
      tag: "p",
      children: ["Outer text, see ", link("/Inner", "Inner"), " here."],
    });
    expect(all).toContainEqual({ tag: "p", children: ["Inner text."] });
  });

  test("an embed of a note whose path has `_` and `*` includes it", async () => {
    expect(nodesOf(await tree())).toContainEqual({ tag: "p", children: ["Starred text."] });
  });

  test("the headings of the embedded notes take their ids with those of the note, from one slugger", async () => {
    const headings = nodesOf(await treeOf(get, "/Setup")) as {
      tag: string;
      props?: { id?: string };
    }[];
    const ids = headings.filter((node) => /^h\d$/.test(node.tag)).map((node) => node.props?.id);
    expect(ids).toEqual(["setup", "usage", "shared", "use", "usage-1", "usage-2"]);
    expect((await fetchContent(get, "/Setup")).toc.map((item) => item.url)).toEqual([
      "#usage",
      "#shared",
      "#use",
      "#usage-1",
      "#usage-2",
    ]);
  });

  test("an embed of a note that embeds the note where it is renders nothing", async () => {
    expect(await treeOf(get, "/Cycle")).toEqual([
      { tag: "p", children: ["Cycle text."] },
      { tag: "p", children: ["Again text."] },
    ]);
  });
});

describe("the files of the vault", () => {
  const dir = vault("files", {
    "index.md": "![[diagram.png]] ![](./diagram.png) [[report.zip]]\n",
    "diagram.png": png,
    "report.zip": "zip",
    "draft.mdx": "A draft.\n",
    "data/people.json": '["Ada"]',
    "data/people.yaml": "- Ada\n",
  });

  const noteTree = (src: string, files = "/obsidian-files") => [
    {
      tag: "p",
      children: [
        { tag: "img", props: { alt: "diagram.png", src, width: 2, height: 3 } },
        " ",
        { tag: "img", props: { alt: "", src, width: 2, height: 3 } },
        " ",
        link(`${files}/report.zip`, "report.zip"),
      ],
    },
  ];

  async function tree(app: Site) {
    const get = serve(app);
    return { get, tree: await treeOf(get) };
  }

  test("any file of the vault that isn't a note, `.md` or `.mdx`, is served from the route, with its type", async () => {
    const obsidian = createObsidian({ dir });
    const { get, tree: out } = await tree(createSite(obsidian.source()).plugins(obsidianPlugin()));
    expect(out).toEqual(noteTree("/obsidian-files/diagram.png"));
    const zip = await get("/obsidian-files/report.zip");
    expect(zip.headers.get("Content-Type")).toBe("application/zip");
    expect(await zip.text()).toBe("zip");
    for (const file of ["index.md", "draft.mdx", "data/people.json", "data/people.yaml"]) {
      expect((await get(`/obsidian-files/${file}`)).status, file).toBe(404);
    }
    expect((await fetchContent(get, "/draft")).body).toHaveProperty("type", "obsidian");
  });

  test("`files: { path }` serves the files under another path", async () => {
    const obsidian = createObsidian({ dir, files: { path: "/media" } });
    const { get, tree: out } = await tree(createSite(obsidian.source()).plugins(obsidianPlugin()));
    expect(out).toEqual(noteTree("/media/diagram.png", "/media"));
    expect(await (await get("/media/report.zip")).text()).toBe("zip");
    expect((await get("/obsidian-files/report.zip")).status).toBe(404);
  });

  test("`url` gives the URL of a file hosted elsewhere, the route serving the others", async () => {
    const obsidian = createObsidian({
      dir,
      url: (file) => (file.endsWith(".png") ? `/vault/${file}` : undefined),
    });
    const { get, tree: out } = await tree(createSite(obsidian.source()).plugins(obsidianPlugin()));
    expect(out).toEqual(noteTree("/vault/diagram.png"));
    expect(await (await get("/obsidian-files/report.zip")).text()).toBe("zip");
  });

  test("the route serves no file outside `include`, a note or a medium", async () => {
    const narrowed = vault("narrowed", {
      "public/index.md": "![](./diagram.png)\n",
      "public/diagram.png": png,
      "private/secret.md": "A secret.\n",
      "private/photo.png": png,
    });
    const obsidian = createObsidian({ dir: narrowed, include: ["public/**"] });
    const app = createSite(obsidian.source()).plugins(obsidianPlugin());
    const get = serve(app);
    expect((await get("/obsidian-files/public/diagram.png")).status).toBe(200);
    for (const file of ["private/secret.md", "private/photo.png"]) {
      expect((await get(`/obsidian-files/${file}`)).status, file).toBe(404);
    }
  });
});

const mediaVault = (name: string) =>
  vault(name, {
    "index.md": "![[diagram.png]] [[report.txt]]\n",
    "diagram.png": png,
    "report.txt": name,
  });

test("one plugin renders the notes of every vault, and serves the media of each at its route", async () => {
  const [work, personal] = [mediaVault("work"), mediaVault("personal")];
  const site = createSite({
    work: createObsidian({ dir: work, files: { path: "/work-files" } }).source({ baseDir: "work" }),
    personal: createObsidian({ dir: personal, files: { path: "/personal-files" } }).source({
      baseDir: "personal",
    }),
  }).plugins(obsidianPlugin());
  const noteOf = (files: string) => [
    {
      tag: "p",
      children: [
        {
          tag: "img",
          props: { alt: "diagram.png", src: `${files}/diagram.png`, width: 2, height: 3 },
        },
        " ",
        link(`${files}/report.txt`, "report.txt"),
      ],
    },
  ];
  const get = serve(site);
  expect(await treeOf(get, "/work")).toEqual(noteOf("/work-files"));
  expect(await treeOf(get, "/personal")).toEqual(noteOf("/personal-files"));
  expect(await (await get("/work-files/report.txt")).text()).toBe("work");
  expect(await (await get("/personal-files/report.txt")).text()).toBe("personal");
  const { files } = await serveSite(site, { static: true }).build();
  for (const route of ["/work-files", "/personal-files"]) {
    expect(files.has(`${route}/diagram.png`)).toBe(true);
    expect(files.has(`${route}/report.txt`)).toBe(true);
  }
  expect(files.has("/work/index.html")).toBe(true);
  expect(files.has("/personal/index.html")).toBe(true);
});

test("two vaults at one route of their media fail the start, naming both", async () => {
  const [work, personal] = [mediaVault("work-twice"), mediaVault("personal-twice")];
  const site = createSite({
    work: createObsidian({ dir: work }).source({ baseDir: "work" }),
    personal: createObsidian({ dir: personal }).source({ baseDir: "personal" }),
  }).plugins(obsidianPlugin());
  await expect(serve(site)("/work")).rejects.toThrow(
    `The folders ${work} and ${personal} both serve their files at "/obsidian-files": give one of them another \`files.path\`.`,
  );
});

test("a vault without a note has the route of its media, which serves a medium once a read lists it", async () => {
  const dir = vault("empty", {});
  mkdirSync(dir, { recursive: true });
  const get = serve(createSite(createObsidian({ dir }).source()).plugins(obsidianPlugin()));
  const ctx = await get.context();
  writeFileSync(path.join(dir, "diagram.png"), png);
  await ctx.revalidateLoader();
  expect((await get("/obsidian-files/diagram.png")).headers.get("Content-Type")).toBe("image/png");
});

test("in development, the plugin watches a vault without a note, whose first note then shows", async () => {
  const dir = vault("watched", {});
  mkdirSync(dir, { recursive: true });
  const project = await writeProject(
    {
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createObsidian, obsidianPlugin } from "@vuesho/obsidian";

const vault = createObsidian({ dir: ${JSON.stringify(dir)} });

export default createSite(vault.source()).plugins(obsidianPlugin());
`,
    },
    undefined,
    ["@vuesho/obsidian"],
  );
  const origin = await listenDev(await startDev(project));
  expect((await fetch(`${origin}/note`)).status).toBe(404);
  writeFileSync(path.join(dir, "note.md"), "A note.\n");
  await vi.waitFor(async () => expect((await fetch(`${origin}/note`)).status).toBe(200), {
    timeout: 10_000,
  });
});

test("`localContentPlugin()` beside the plugin serves the folders of `createLocalContent()`, and leaves the vaults to it", async () => {
  const notes = vault("beside", { "index.md": "![[diagram.png]]\n", "diagram.png": png });
  const folder = vault("folder", { "page.md": "A page.", "chart.png": png });
  const content = createLocalContent(async () => ({ type: "page", data: { title: "Page" } }), {
    dir: folder,
    include: ["*.md"],
    files: { path: "/files", serve: (_file, entry) => entry === undefined },
  });
  const site = createSite({
    notes: createObsidian({ dir: notes }).source({ baseDir: "notes" }),
    pages: content.source({ baseDir: "pages" }),
  }).plugins(obsidianPlugin(), localContentPlugin());
  const get = serve(site);
  expect((await get("/obsidian-files/diagram.png")).status).toBe(200);
  expect((await get(content.src("./chart.png", path.join(folder, "page.md"))!)).status).toBe(200);
});

test("a block anchor ends its paragraph where markdown-it ends it, and is trimmed as it trims", () => {
  const parse = (source: string) => {
    const md = new MarkdownIt().use(obsidianSyntax);
    return md
      .parse(source, { file: path.join(root, "note.md") })
      .map((token) => (token.type === "inline" ? token.content : token.type));
  };
  expect(parse("foo\n2. bar ^id")).toEqual([
    "obsidian_section_open",
    "paragraph_open",
    "foo\n2. bar",
    "paragraph_close",
    "obsidian_section_close",
  ]);
  expect(parse("foo ^id ")).toEqual(["paragraph_open", "foo ^id ", "paragraph_close"]);
});
