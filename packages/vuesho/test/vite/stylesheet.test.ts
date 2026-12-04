import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { build, listFiles } from "@vuesho/testing/cli";
import { startDev, writeProject } from "@vuesho/testing/project";

const files = {
  "content/index.md":
    '---\ntitle: Home\n---\n\nHello, <span class="text-[#654321]">world</span>.\n',
  "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins({ name: "site:extra", stylesheet: "/src/extra.css" });
`,
  "src/extra.css": '@source inline("flex text-[#123456]");\n',
};

const DEFAULT_STYLE = path.resolve(import.meta.dirname, "../../src/style/neutral.css");

const at = (css: string, selector: string) =>
  [...css.matchAll(new RegExp(`${selector.replace(/[\\[\]#.:]/g, "\\$&")}\\s*\\{`, "g"))].map(
    (match) => match.index,
  );

// The class of the plugin once, and `.flex` once, before `.md:hidden` of the docs layout.
function expectOneCompile(css: string) {
  expect(at(css, ".text-\\[\\#123456\\]")).toHaveLength(1);
  const [flex, ...more] = at(css, ".flex");
  expect(more).toEqual([]);
  expect(flex).toBeLessThan(at(css, ".md\\:hidden")[0]!);
  expect(at(css, ".text-\\[\\#654321\\]")).toHaveLength(1);
}

const readBuiltCss = (root: string) =>
  listFiles(path.join(root, ".output/public/assets"))
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");

test("in development, one compile has the classes of the UI, of the plugins and of the site's files, with every layout", async () => {
  const root = await writeProject(files);
  const server = await startDev(root);
  const css = (await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`))!.code;
  expectOneCompile(css);
  // A class of the glass layout, which the default theme doesn't render.
  expect(css).toContain("grid-area: left");
});

test("the site's stylesheet customizes the theme of Tailwind CSS that its classes use", async () => {
  const root = await writeProject({
    ...files,
    "src/theme.css":
      '@import "vuesho/style/ocean.css";\n\n@theme {\n  --color-brand: #0a0b0c;\n}\n',
    "content/index.md": '---\ntitle: Home\n---\n\n<span class="bg-brand">Hello</span>\n',
  });
  const server = await startDev(root);
  const css = (await server.environments.client.transformRequest(
    `${path.join(root, "src/theme.css")}?direct`,
  ))!.code;
  expect(css).toContain("--color-brand: #0a0b0c");
  expect(at(css, ".bg-brand")).toHaveLength(1);
});

test("a site that imports Tailwind CSS itself passes its options, with the colors of a preset and the stylesheet of the UI", async () => {
  const root = await writeProject({
    ...files,
    "src/theme.css":
      '@import "tailwindcss" important;\n@import "vuesho/css/ocean.css";\n@import "vuesho/style/ui.css";\n',
  });
  const server = await startDev(root);
  const css = (await server.environments.client.transformRequest(
    `${path.join(root, "src/theme.css")}?direct`,
  ))!.code;
  expectOneCompile(css);
  expect(css).toContain("--color-fd-primary: hsl(210, 80%, 20.2%)");
  expect(css).toMatch(/\.text-\\\[\\#654321\\\]\s*\{\s*color: #654321 !important;/);
});

test("in development, a change of the plugins writes the JSON Schemas before the hook of the change ends, and the stylesheet as it compiles again", async () => {
  const root = await writeProject({ ...files, "blog/hello.md": "---\ntitle: Hello\n---\n" });
  const server = await startDev(root);
  const ui = path.join(root, "node_modules/.vuesho/style/ui.css");
  await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`);
  writeFileSync(path.join(root, "src/more.css"), '@source inline("text-[#fedcba]");\n');
  writeFileSync(
    path.join(root, "vuesho.config.ts"),
    files["vuesho.config.ts"]
      .replace("})", '}, { name: "site:more", stylesheet: "/src/more.css" })')
      .replace(
        "const docs",
        'const blog = defineCollections({ type: "doc", dir: "blog" });\nconst docs',
      )
      .replace("{ defineDocs }", "{ defineCollections, defineDocs }"),
  );
  await server.environments.client.pluginContainer.watchChange(
    path.join(root, "vuesho.config.ts"),
    { event: "update" },
  );
  expect(readdirSync(path.join(root, "node_modules/.vuesho/json-schema")).sort()).toEqual([
    "blog.json",
    "content.docs.json",
    "content.meta.json",
  ]);
  // The server of the test watches no file.
  server.environments.client.moduleGraph.invalidateAll();
  const css = (await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`))!.code;
  expect(readFileSync(ui, "utf8")).toContain(`@import "${path.join(root, "src/more.css")}";`);
  expect(at(css, ".text-\\[\\#fedcba\\]")).toHaveLength(1);
  // Removing the config restarts the server, which `vuesho dev` does from `hotUpdate`.
  const errors = vi.spyOn(server.config.logger, "error");
  rmSync(path.join(root, "vuesho.config.ts"));
  await server.environments.client.pluginContainer.watchChange(
    path.join(root, "vuesho.config.ts"),
    { event: "delete" },
  );
  expect(errors).not.toHaveBeenCalled();
});

test(
  "a build compiles the classes of the files that the stylesheet of a plugin names, and of none of its last output",
  { timeout: 120_000 },
  async () => {
    const acme = {
      name: "acme-ui",
      version: "1.0.0",
      type: "module",
      peerDependencies: { vuesho: "*" },
    };
    const root = await writeProject({
      ...files,
      ".gitignore": ".output\n",
      "vuesho.config.ts": files["vuesho.config.ts"].replace(
        "})",
        '}, { name: "acme", stylesheet: "acme-ui/css/acme.css" })',
      ),
      "package.json": JSON.stringify({ dependencies: { "acme-ui": "1.0.0", "other-ui": "1.0.0" } }),
      "node_modules/acme-ui/package.json": JSON.stringify({
        ...acme,
        exports: { "./css/*": "./css/*" },
      }),
      "node_modules/acme-ui/css/acme.css": '@source "../dist";\n',
      "node_modules/acme-ui/dist/index.js": 'globalThis.acme = "text-[#111aaa]";\n',
      "node_modules/other-ui/package.json": JSON.stringify({
        ...acme,
        name: "other-ui",
        exports: "./index.js",
      }),
      "node_modules/other-ui/index.js": 'globalThis.other = "text-[#222bbb]";\n',
    });
    build(root);
    const css = readBuiltCss(root);
    expectOneCompile(css);
    expect(css).toContain("grid-area:left");
    expect(at(css, ".text-\\[\\#111aaa\\]")).toHaveLength(1);
    expect(css).not.toContain("#222bbb");

    build(root);
    expect(readBuiltCss(root)).toBe(css);
  },
);

test("a stylesheet that can't be found fails the stylesheet of the site, naming it, until it is installed", async () => {
  const root = await writeProject({
    ...files,
    "vuesho.config.ts": files["vuesho.config.ts"].replace("/src/extra.css", "acme/missing.css"),
  });
  const server = await startDev(root);
  await expect(
    server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`),
  ).rejects.toThrow("acme/missing.css");

  mkdirSync(path.join(root, "node_modules/acme"));
  writeFileSync(
    path.join(root, "node_modules/acme/package.json"),
    JSON.stringify({ name: "acme", exports: { "./missing.css": "./missing.css" } }),
  );
  writeFileSync(
    path.join(root, "node_modules/acme/missing.css"),
    '@source inline("text-[#0f0f0f]");\n',
  );
  const css = (await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`))!.code;
  expect(at(css, ".text-\\[\\#0f0f0f\\]")).toHaveLength(1);
});
