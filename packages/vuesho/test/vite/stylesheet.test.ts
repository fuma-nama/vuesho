import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { expect, test, vi } from "vitest";
import { build, listFiles } from "@vuesho/testing/cli";
import { startDev, writeProject } from "@vuesho/testing/project";

/** A plugin whose stylesheet repeats `flex`, a class of the layouts, and adds one of its own. */
const files = {
  "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
  "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins({ name: "site:extra", stylesheet: "/src/extra.css" });
`,
  "src/extra.css": '@source inline("flex text-[#123456]");\n',
};

/** The stylesheet of a site without one, the `neutral` color preset, which imports the stylesheet of the UI. */
const DEFAULT_STYLE = path.resolve(import.meta.dirname, "../../dist/style/neutral.css");

/** Where each rule of `selector` starts in `css`. */
const at = (css: string, selector: string) =>
  [...css.matchAll(new RegExp(`${selector.replace(/[\\[\]#.:]/g, "\\$&")}\\s*\\{`, "g"))].map(
    (match) => match.index,
  );

/**
 * Expects the CSS of one compile of the UI and of the plugins: the class of the plugin once, and `.flex` once, before
 * `.md\:hidden`, which hides the header of the docs layout on wide screens.
 */
function expectOneCompile(css: string) {
  expect(at(css, ".text-\\[\\#123456\\]")).toHaveLength(1);
  const [flex, ...more] = at(css, ".flex");
  expect(more).toEqual([]);
  expect(flex).toBeLessThan(at(css, ".md\\:hidden")[0]!);
}

test("the stylesheet of the UI and of the plugins is one compile, where a class of a plugin keeps the order of the layouts", async () => {
  const root = await writeProject(files);
  const server = await startDev(root);
  const css = (await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`))!.code;
  expectOneCompile(css);
});

test("in development, a change of the plugins or of their stylesheets compiles the stylesheet again, with the JSON Schemas, before the hook of the change ends", async () => {
  const root = await writeProject({ ...files, "blog/hello.md": "---\ntitle: Hello\n---\n" });
  const server = await startDev(root);
  const ui = path.join(root, "node_modules/.vuesho/style/ui.css");
  // The stylesheet is written once a stylesheet imports it.
  await server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`);
  // Vite awaits `watchChange` before it updates the modules, so the files are written when the hook ends.
  const change = async (name: string, content: string) => {
    writeFileSync(path.join(root, name), content);
    await server.environments.client.pluginContainer.watchChange(path.join(root, name), {
      event: "update",
    });
  };
  await change("src/extra.css", '@source inline("text-[#abcdef]");\n');
  expect(readFileSync(ui, "utf8")).toContain(".text-\\[\\#abcdef\\]");
  writeFileSync(path.join(root, "src/more.css"), '@source inline("text-[#fedcba]");\n');
  await change(
    "vuesho.config.ts",
    files["vuesho.config.ts"]
      .replace("})", '}, { name: "site:more", stylesheet: "/src/more.css" })')
      .replace(
        "const docs",
        'const blog = defineCollections({ type: "doc", dir: "blog" });\nconst docs',
      )
      .replace("{ defineDocs }", "{ defineCollections, defineDocs }"),
  );
  expect(readFileSync(ui, "utf8")).toContain(".text-\\[\\#fedcba\\]");
  expect(readdirSync(path.join(root, "node_modules/.vuesho/json-schema")).sort()).toEqual([
    "blog.json",
    "content.docs.json",
    "content.meta.json",
  ]);
  // Removing the config restarts the server, which `vuesho dev` does from `hotUpdate`, so the stylesheet doesn't
  // evaluate a config that is gone.
  const errors = vi.spyOn(server.config.logger, "error");
  rmSync(path.join(root, "vuesho.config.ts"));
  await server.environments.client.pluginContainer.watchChange(
    path.join(root, "vuesho.config.ts"),
    { event: "delete" },
  );
  expect(errors).not.toHaveBeenCalled();
});

test(
  "a build writes the stylesheet of the UI and of the plugins as one compile",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(files);
    build(root);
    const css = listFiles(path.join(root, ".output/public/assets"))
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expectOneCompile(css);
  },
);

test("a site with Tailwind CSS compiles the stylesheets of its plugins in its own", async () => {
  const root = await writeProject(
    {
      ...files,
      "src/theme.css":
        '@import "tailwindcss";\n@import "vuesho/css/neutral.css";\n@import "vuesho/css/preset.css";\n',
    },
    undefined,
    ["tailwindcss"],
  );
  const server = await startDev(root, undefined, { plugins: [tailwindcss()] });
  const css = (await server.environments.client.transformRequest(
    `${path.join(root, "src/theme.css")}?direct`,
  ))!.code;
  expectOneCompile(css);
  // The classes of the glass layout, like the grid area of its sidebar.
  expect(css).toContain("grid-area: left");
});

test("a site with Tailwind CSS that imports the shared classes and those of its layouts leaves out the other layouts", async () => {
  const root = await writeProject(
    {
      ...files,
      "src/theme.css":
        '@import "tailwindcss";\n@import "vuesho/css/neutral.css";\n@import "vuesho/css/shared.css";\n@import "vuesho/css/layouts/notebook.css";\n',
    },
    undefined,
    ["tailwindcss"],
  );
  const server = await startDev(root, undefined, { plugins: [tailwindcss()] });
  const css = (await server.environments.client.transformRequest(
    `${path.join(root, "src/theme.css")}?direct`,
  ))!.code;
  expectOneCompile(css);
  expect(css).not.toContain("grid-area: left");
});

test("a stylesheet that can't be found fails the stylesheet of the site, naming its plugin", async () => {
  const root = await writeProject({
    ...files,
    "vuesho.config.ts": files["vuesho.config.ts"].replace("/src/extra.css", "acme/missing.css"),
  });
  const server = await startDev(root);
  await expect(
    server.environments.client.transformRequest(`${DEFAULT_STYLE}?direct`),
  ).rejects.toThrow(
    'The plugin "site:extra" has its styles in "acme/missing.css", which can\'t be found from the root of the project',
  );
});
