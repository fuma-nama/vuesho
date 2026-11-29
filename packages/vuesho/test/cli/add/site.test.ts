import { readFileSync, writeFileSync } from "node:fs";
import { mkdir, symlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createProjectBuilder, listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { add } from "../../../src/cli/add/add";
import { resolveProject } from "../../../src/cli/add/project";
import type { SlotUse } from "../../../src/cli/add/slot-use";

const vueshoModules = fileURLToPath(new URL("../../../node_modules", import.meta.url));

/**
 * A site that installs `vuesho`, and `install()`, which installs a package as `vuesho` has it. A copy of a layout
 * imports the types of its props from the package, which Vue's compiler resolves with the site's TypeScript.
 */
async function site(files: Record<string, string>) {
  const root = await writeProject(files, undefined, ["typescript"]);
  const install = async (name: string) => {
    const link = path.join(root, "node_modules", name);
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(path.join(vueshoModules, name), link);
  };
  return { root, install };
}

// A site builds with the copies of the CLI, which import the rest of the UI from the package.
test("a site builds with a copy of the theme and of the docs layout", async () => {
  const { root, install } = await site({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource());
`,
    "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
    "src/theme.ts":
      'import defaultTheme from "vuesho/theme/default";\n\nexport default { extends: defaultTheme };\n',
  });
  const project = resolveProject(root);
  const missing = {
    ...(await add(project, ["theme"])).missing,
    ...(await add(project, ["layouts/docs"])).missing,
  };
  // The site installs the packages that the CLI names.
  for (const name of Object.keys(missing)) if (name !== "vue") await install(name);

  const builder = await createProjectBuilder(root);
  const output = await builder.build(builder.environments.client!);
  const chunks = "output" in output ? output.output : [];
  const modules = chunks.flatMap((chunk) => (chunk.type === "chunk" ? chunk.moduleIds : []));
  // The browser loads the copies, and none of the files they replace.
  expect(modules).toEqual(
    expect.arrayContaining([
      path.join(root, "src/ui/theme/default.ts"),
      path.join(root, "src/ui/theme/layouts/Docs.ts"),
      path.join(root, "src/ui/layouts/docs/DocsLayout.vue"),
    ]),
  );
  const fromPackage = (folder: string) =>
    modules.filter((id) => id.startsWith(path.join(project.packageDir, "dist/ui", folder, "/")));
  expect(fromPackage("layouts/docs")).toEqual([]);
  // what wasn't copied comes from the package
  expect(fromPackage("layouts/shared")).not.toEqual([]);
});

// A copy imports Reka UI from the site, which installs it at the range of `vuesho`, so the package manager gives both one
// copy. The copy of the sidebar then reads the direction of an RTL site from the `ConfigProvider` of the UI.
test("a copy shares Reka UI with the UI, so its scroll area takes the direction of an RTL site", async () => {
  const { root, install } = await site({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).config({ site: { name: "Docs", lang: "ar" } });
`,
    "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
    "src/theme.ts":
      'import defaultTheme from "vuesho/theme/default";\n\nexport default { extends: defaultTheme };\n',
  });
  const { missing } = await add(resolveProject(root), [
    "theme",
    "layouts/docs",
    "components/sidebar/base",
  ]);
  expect(missing).toHaveProperty("reka-ui");
  for (const name of Object.keys(missing)) if (name !== "vue") await install(name);
  // The site changes its copy, which marks its scroll area.
  const viewport = path.join(root, "src/ui/components/sidebar/base/SidebarViewport.vue");
  const code = readFileSync(viewport, "utf8");
  writeFileSync(viewport, code.replace("<ScrollAreaRoot", "<ScrollAreaRoot data-copy"));

  const html = await (await fetch(await listenDev(await startDev(root)))).text();
  const copied = /<div[^>]* data-copy[ >][^>]*/.exec(html)?.[0];
  expect(copied).toContain('dir="rtl"');
});

// The CLI prints how the site uses a copy of a slot of one layout, like the header of the docs or the home layout,
// which fails in the other layouts. A site that follows it renders each copy in the pages of its layout only.
test("a site that follows the hints for copies of slots of one layout answers the pages of every layout", async () => {
  const { root, install } = await site({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource());
`,
    "content/index.md": "---\ntitle: Docs\n---\n\nDocs.\n",
    "content/landing.md": "---\ntitle: Landing\nlayout: home\n---\n\nLanding.\n",
  });
  const headers = ["layouts/docs/slots/header", "layouts/home/slots/header"];
  const { missing, unused } = await add(resolveProject(root), headers);
  for (const name of Object.keys(missing)) if (name !== "vue") await install(name);
  const [docsUse, homeUse] = headers.map((module) => unused[module] as SlotUse);
  expect(docsUse!.wrapper?.file).toBe(path.join(root, "src/DocsPage.vue"));
  expect(homeUse!.wrapper?.file).toBe(path.join(root, "src/HomePage.vue"));
  for (const { wrapper } of [docsUse!, homeUse!]) writeFileSync(wrapper!.file, wrapper!.code);
  writeFileSync(
    homeUse!.theme,
    `import defaultTheme from "vuesho/theme/default";
import DocsPage from "./DocsPage.vue";
import HomePage from "./HomePage.vue";

export default {
  extends: defaultTheme,
  layouts: { ${docsUse!.wrapper!.key}: DocsPage, ${homeUse!.wrapper!.key}: HomePage },
};
`,
  );
  // The site changes its copies, which mark their headers.
  for (const module of headers) {
    const header = path.join(root, "src/ui", module, "Header.vue");
    const mark = `data-${module.split("/")[1]}-copy`;
    writeFileSync(header, readFileSync(header, "utf8").replace("<header", `<header ${mark}`));
  }

  const url = await listenDev(await startDev(root));
  const [docs, landing] = await Promise.all(
    ["/", "/landing"].map((page) => fetch(new URL(page, url))),
  );
  expect([docs!.status, landing!.status]).toEqual([200, 200]);
  const marks = (html: string) => html.match(/data-\w+-copy/g);
  expect(marks(await docs!.text())).toEqual(["data-docs-copy"]);
  expect(marks(await landing!.text())).toEqual(["data-home-copy"]);
});
