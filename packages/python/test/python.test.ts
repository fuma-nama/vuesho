import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import type { Element, Root } from "hast";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createSite, llmsPlugin, type Site } from "vuesho/config";
import { createHighlights } from "vuesho/highlight";
import { createPython, pythonPlugin } from "../src";
import { createPythonComponents } from "../src/ui/components";
import { getPythonPage } from "../src/source";
import type { PyModule } from "../src/pages";
import { escapeDocstring } from "../src/escape";
import { build } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";
import { serve as serveSite } from "@vuesho/testing/serve";

const demo = fileURLToPath(new URL("./fixtures/demo.json", import.meta.url));
const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-python-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function writePackage(name: string, mod: PyModule): string {
  const file = path.join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify(mod));
  return file;
}

const moduleOf = (dotted: string, rest: Partial<PyModule> = {}): PyModule => ({
  name: dotted.split(".").at(-1)!,
  path: dotted,
  description: null,
  docstring: null,
  modules: {},
  attributes: [],
  classes: {},
  functions: {},
  ...rest,
});

async function serve(site: Site) {
  const get = serveSite(site);
  return Object.assign(get, { ctx: await get.context() });
}

async function namesOf(get: Awaited<ReturnType<typeof serve>>): Promise<string> {
  const names: string[] = [];
  const visit = async (nodes: readonly { name?: unknown; children?: unknown }[]) => {
    for (const node of nodes) {
      names.push(await renderToString(h(() => node.name as never)));
      await visit((node.children ?? []) as never);
    }
  };
  await visit(get.ctx.getPageTree().children as never);
  return names.join("\n");
}

async function pagesOf(python: ReturnType<typeof createPython>) {
  const files = await python.staticSource().files();
  return files.map((file) => ({
    path: file.path,
    markdown: getPythonPage(file)!.markdown(),
  }));
}

describe("the pages", () => {
  test("a page per module and class, a class before its module, with the Markdown of each", async () => {
    const files = await pagesOf(createPython({ file: demo }));
    expect(files.map((file) => file.path)).toEqual([
      "demo/GitInfo.md",
      "demo/logger/Logger.md",
      "demo/logger/index.md",
      "demo/utils.md",
      "demo/index.md",
    ]);
    const content = (file: string) => files.find((each) => each.path === file)!.markdown;
    await expect(content("demo/index.md")).toMatchFileSnapshot("__snapshots__/demo-index.snap");
    await expect(content("demo/GitInfo.md")).toMatchFileSnapshot("__snapshots__/demo-GitInfo.snap");
  });

  test("a class that inherits its constructor shows the parameters of it", async () => {
    const mod: PyModule = JSON.parse(readFileSync(demo, "utf8"));
    delete mod.classes.GitInfo!.functions.__init__;
    const files = await pagesOf(createPython({ file: writePackage("inherited", mod) }));
    expect(files.find((file) => file.path === "demo/GitInfo.md")!.markdown).toContain(
      '## Parameters\n\n<div>\n\n<PyParameter name="repository" type="Path">',
    );
  });

  test("a function shows each return value that its docstring documents", async () => {
    const mod: PyModule = JSON.parse(readFileSync(demo, "utf8"));
    mod.functions.sys_path!.returns.items = [
      { annotation: "str", description: "The resolved path." },
      { annotation: "int", description: "The number of bytes." },
    ];
    const files = await pagesOf(createPython({ file: writePackage("returns", mod) }));
    expect(files.find((file) => file.path === "demo/index.md")!.markdown).toMatch(
      /<PyFunctionReturn type="str">\s+The resolved path\.\s+<\/PyFunctionReturn>\s+<PyFunctionReturn type="int">\s+The number of bytes\.\s+<\/PyFunctionReturn>/,
    );
  });

  test("`groupBy: none` puts the pages at the root, where the package is the index", async () => {
    const files = await pagesOf(createPython({ file: demo, groupBy: "none" }));
    expect(files.map((file) => file.path)).toEqual([
      "GitInfo.md",
      "logger/Logger.md",
      "logger/index.md",
      "utils.md",
      "index.md",
    ]);
  });

  test("a private module is a folder starting with `-`, since collections leave out `_` names", async () => {
    const file = writePackage(
      "private",
      moduleOf("pkg", {
        modules: {
          _impl: moduleOf("pkg._impl", {
            classes: {
              Thing: {
                name: "Thing",
                path: "pkg._impl.Thing",
                description: null,
                docstring: null,
                parameters: [],
                attributes: [],
                functions: {},
              },
            },
          }),
          __main__: moduleOf("pkg.__main__"),
        },
      }),
    );
    const files = await pagesOf(createPython({ file }));
    expect(files.map((each) => each.path)).toEqual([
      "pkg/-_impl/Thing.md",
      "pkg/-_impl/index.md",
      "pkg/-__main__.md",
      "pkg/index.md",
    ]);
    expect(files.at(-1)!.markdown).toContain(
      '<Tab value="Modules">\n\n<Cards>\n\n<Card title="_impl" href="./-_impl/index.md">\n</Card>\n\n<Card title="__main__" href="./-__main__.md">\n</Card>',
    );
    expect(files[1]!.markdown).toContain('<Card title="Thing" href="./Thing.md">');
  });
});

describe("docstrings", () => {
  test("their HTML is text, while their code and links stay as written", () => {
    expect(
      escapeDocstring(
        "Formats `<name>` with <b>html</b> and {{ jinja }}, see <https://vuejs.org>.\n\n```py\n<p>{{ x }}</p>\n```\n\n- an item\n\n      <code>\n",
      ),
    ).toBe(
      "Formats `<name>` with \\<b>html\\</b> and {{ jinja }}, see <https://vuejs.org>.\n\n```py\n<p>{{ x }}</p>\n```\n\n- an item\n\n      <code>\n",
    );
  });

  test("a code span closes with a run of its length, and a run without one is text", () => {
    expect(escapeDocstring("``a ` <b>`` and ` <c>")).toBe("``a ` <b>`` and ` \\<c>");
  });
});

describe("the source", () => {
  test("renders the pages with the body `python`, with links to the pages of the source", async () => {
    const python = createPython({ file: demo });
    const get = await serve(
      createSite(await python.staticSource({ baseDir: "api" })).plugins(pythonPlugin()),
    );
    await get("/api/demo");
    const content = JSON.parse(JSON.stringify(await get.ctx.getContent("/api/demo"))) as {
      body: { type: string; props: { tree: unknown; highlighted: Record<string, unknown> } };
    };
    expect(content.body.type).toBe("python");
    const tree = JSON.stringify(content.body.props.tree);
    expect(tree).toContain(
      '"tagName":"card","properties":{"title":"GitInfo","href":"/api/demo/GitInfo"}',
    );
    expect(tree).toContain('"href":"/api/demo/logger"');
    expect(tree).toContain('"tagName":"callout","properties":{"title":"Example","type":"example"}');
    expect(tree).toContain('"tagName":"pysourcecode"');
    expect(tree).toContain(
      '"tagName":"tabs","properties":{"items":"[\\"Class\\",\\"Functions\\",\\"Modules\\"]"}',
    );
    expect(Object.keys(content.body.props.highlighted)).toEqual(
      expect.arrayContaining([
        "python\nfloat",
        "python\n= 5.0",
        "python\n(error, objpath) -> str",
        "python\nSequence[str | Path] | None",
        "python\ntyping.Any",
      ]),
    );
    expect(tree).toContain("{braces}");
    expect(tree).toContain("<angles>");
  });

  test("the body `python` renders the components of the generated Markdown", async () => {
    const python = createPython({ file: demo });
    const get = await serve(createSite(await python.staticSource()).plugins(pythonPlugin()));
    const content = (await get.ctx.getContent("/demo/GitInfo")) as {
      body: { props: { tree: Root; highlighted: Record<string, Root> } };
    };
    const { default: theme } = await import("../src/theme");
    const { default: PythonBody } = await theme.bodies.python();
    const html = await renderToString(createSSRApp(PythonBody, content.body.props));
    expect(html).toContain("Source Code");
    expect(html).toContain(
      '<code class="text-xs font-medium border p-1 rounded-lg not-prose bg-fdpy-func/10 text-fdpy-func border-fdpy-func/50">constructor</code>',
    );
    expect(html).toMatch(
      /<span class="not-prose text-xs text-fd-muted-foreground shiki shiki-themes github-light github-dark" style="[^"]*" tabindex="0"><code>/,
    );
    expect(html).not.toMatch(/<(pyfunction|pyparameter|pysourcecode|accordion)/);
  });

  test("the components of `createPythonComponents()` load Python into the highlighter they're given", async () => {
    const { PyFunctionReturn } = createPythonComponents({ highlighter: createHighlights() });
    const html = await renderToString(
      createSSRApp({ render: () => h(PyFunctionReturn, { type: "list[int]" }) }),
    );
    expect(html).toMatch(/<span class="[^"]*shiki[^"]*"[^>]*><code>.*list.*int.*<\/code><\/span>/s);
    expect(html).toMatch(/<span style="[^"]*--shiki-light/);
  });

  test("adds a badge after the name of a page in the page tree, and keeps a folder plain", async () => {
    const python = createPython({ file: demo });
    const get = await serve(createSite(await python.staticSource()).plugins(pythonPlugin()));
    const site = await namesOf(get);
    expect(site).toContain(
      'GitInfo <span class="text-xs font-medium border p-1 rounded-lg not-prose bg-fdpy-class/10 text-fdpy-class border-fdpy-class/50 ms-auto py-0 text-nowrap">class</span>',
    );
    expect(site).toContain(">module</span>");
    expect(site).not.toContain("logger <span");
  });

  test("the stylesheet of the plugin gives the colors of the badges", () => {
    const stylesheet = readFileSync(new URL("../src/css/python.css", import.meta.url), "utf8");
    for (const kind of ["func", "class", "attribute", "module"]) {
      expect(stylesheet).toContain(`--color-fdpy-${kind}:`);
    }
  });

  test("a page has its Markdown, with its title and the text of the docstrings", async () => {
    const python = createPython({ file: demo });
    const get = await serve(
      createSite(await python.staticSource()).plugins(pythonPlugin(), llmsPlugin()),
    );
    const markdown = await (await get("/demo/GitInfo.md")).text();
    expect(markdown).toMatch(/^# GitInfo\n\nInformation about a Git repository\./);
    expect(markdown).toContain(
      '<PyFunction name="from_package" type="(package) -> GitInfo | None">',
    );
  });

  test("a value of many lines stays one attribute of its component, which the page highlights", async () => {
    const value = '{\n    "a": 1,\n}';
    const file = writePackage(
      "values",
      moduleOf("pkg", {
        attributes: [
          {
            name: "MAP",
            annotation: null,
            description: [{ kind: "text", value: "A map." }],
            value,
          },
        ],
      }),
    );
    const python = createPython({ file });
    const get = await serve(createSite(await python.staticSource()).plugins(pythonPlugin()));
    const content = JSON.parse(JSON.stringify(await get.ctx.getContent("/pkg"))) as {
      body: { props: { tree: Root; highlighted: Record<string, unknown> } };
    };
    const attributes = content.body.props.tree.children.find(
      (node) => node.type === "element" && node.tagName === "pyattributes",
    ) as Element;
    expect(JSON.stringify(attributes)).toContain(
      `"tagName":"pyattribute","properties":{"name":"MAP","value":${JSON.stringify(value)}},"children":[{"type":"text","value":"\\n"},{"type":"element","tagName":"p","properties":{},"children":[{"type":"text","value":"A map."}]}`,
    );
    expect(Object.keys(content.body.props.highlighted)).toEqual([`python\n= ${value}`]);
  });

  test("a dynamic source reads the file again once it is stale, and keeps the pages of an unchanged file", async () => {
    const file = writePackage("dynamic", moduleOf("pkg", { description: "First." }));
    const source = createPython({ file }).dynamicSource();
    const [first] = await source.files();
    expect((await source.files())[0]).toBe(first);
    writePackage("dynamic", moduleOf("pkg", { description: "Second." }));
    expect((await source.files())[0]).not.toBe(first);
  });
});

describe("a site", () => {
  test("compiles the pages of the source, with their links and the text of the docstrings", async () => {
    const root = await writeProject(
      {
        "demo.json": readFileSync(demo, "utf8"),
        "vuesho.config.ts": `import { createSite, recommendedPreset } from "vuesho/config";
import { createPython, pythonPlugin } from "@vuesho/python";

const python = createPython({ file: "demo.json" });

export default createSite(await python.staticSource()).plugins(recommendedPreset(), pythonPlugin());
`,
      },
      undefined,
      ["@vuesho/python"],
    );
    build(root);
    const html = readFileSync(path.join(root, ".output/public/demo/index.html"), "utf8");
    expect(html).toContain('href="/demo/GitInfo"');
    expect(html).toContain("{braces}");
    expect(html).toContain("&lt;angles&gt;");
    const markdown = readFileSync(path.join(root, ".output/public/demo.md"), "utf8");
    expect(markdown).toContain('<Card title="GitInfo" href="./GitInfo.md">');
  }, 120_000);
});
