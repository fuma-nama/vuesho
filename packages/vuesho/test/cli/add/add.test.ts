import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "vite";
import { afterEach, expect, test } from "vitest";
import { writeFiles } from "@vuesho/testing/files";
import { add } from "../../../src/cli/add/add";
import { listModules, type Project } from "../../../src/cli/add/project";
import type { SlotUse } from "../../../src/cli/add/slot-use";
import type { SourceList } from "../../../src/cli/add/sources";

const packages = fileURLToPath(new URL("../../../../", import.meta.url));
const vueshoDir = path.join(packages, "vuesho");
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const read = (file: string) => readFileSync(file, "utf8");
const toPosix = (file: string) => file.split(path.sep).join("/");

/** A project in the temporary folder that copies from a package of the workspace, `vuesho` by default. */
function project(packageName = "vuesho", packageDir = vueshoDir): Project {
  const root = mkdtempSync(path.join(tmpdir(), "vuesho-"));
  dirs.push(root);
  return { root, packageName, packageDir, uiDir: path.join(root, "src/ui") };
}

/** The list of the sources of a package that its build writes, `dist/ui-sources.json`. */
const sourceList = (files: SourceList["files"], exports: SourceList["exports"] = {}) =>
  JSON.stringify({ files, exports });

/** A package in the temporary folder. Node resolves a package to its real path, so its folder is a real path too. */
function fakePackage(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-package-")));
  dirs.push(dir);
  writeFiles(dir, files);
  mkdirSync(path.join(dir, "src/ui"), { recursive: true });
  return dir;
}

test("lists the theme and the modules of the UI, public or private, a module with the folders inside it but the slots of a layout", async () => {
  const modules = [...listModules(project()).keys()];
  expect(modules[0]).toBe("theme");
  expect(modules).toEqual(
    expect.arrayContaining(["layouts/docs", "components/card", "provider/base", "utils/urls"]),
  );
  // A script is a module too, and the scripts inside a folder come with it, like those of `search`.
  expect(modules).toContain("search");
  expect(modules).toContain("hast");
  expect(modules).not.toContain("search/fetch");
  expect(modules).not.toContain("icons/create-icon");
  // The page of a layout comes with it, each of its slots is a module, and a hidden folder is internal.
  const slots = globSync("layouts/**/slots/*/index.ts", { cwd: path.join(vueshoDir, "src/ui") });
  expect(modules.filter((module) => /^layouts\/[^/]+\//.test(module))).toEqual(
    slots.map((file) => toPosix(path.dirname(file))).sort(),
  );
  expect(modules).toContain("layouts/notebook/slots/sidebar");
  expect(modules).not.toContain(".translations");

  // A package built on vuesho has no theme, and offers its UI whole too, as `ui`, when it has an `index.ts`.
  const openapi = [
    ...listModules(project("@vuesho/openapi", path.join(packages, "openapi"))).keys(),
  ];
  expect(openapi).toEqual(expect.arrayContaining(["ui", "operation", "playground/client"]));
  expect(openapi.some((module) => module === "theme" || !/^\w/.test(module))).toBe(false);
  const apiDocs = listModules(project("@vuesho/api-docs", path.join(packages, "api-docs")));
  expect(apiDocs.has("components/schema")).toBe(true);
  expect(apiDocs.has("components/schema/client")).toBe(false);
});

test("a package that exports its whole UI as one module has the module `ui`, which copies to the folder of its name", async () => {
  const target = project(
    "@acme/chat",
    fakePackage({
      "package.json": JSON.stringify({
        name: "@acme/chat",
        exports: { "./ui": "./src/ui/index.ts" },
      }),
      "src/ui/index.ts": 'export * from "./conversation";\n',
      "src/ui/conversation/index.ts": 'export { ArrowIcon } from "../icons";\n',
      "src/ui/icons/index.ts": "export const ArrowIcon = {};\n",
      "dist/ui-sources.json": sourceList(
        {
          "ui/index.ts": { "./conversation": "ui/conversation/index.ts" },
          "ui/conversation/index.ts": { "../icons": "ui/icons/index.ts" },
          "ui/icons/index.ts": {},
        },
        { "./ui": "ui/index.ts" },
      ),
    }),
  );
  // Its folders are modules too, which the package exports or not.
  expect([...listModules(target).keys()]).toEqual(["ui", "conversation", "icons"]);
  writeFiles(target.root, { "src/theme.ts": 'import { ArrowIcon } from "@acme/chat/ui";\n' });

  const { written, relinked, unused } = await add(target, ["ui"]);
  const dir = path.join(target.uiDir, "@acme/chat");
  expect(written.map((file) => toPosix(path.relative(dir, file)))).toEqual([
    "conversation/index.ts",
    "icons/index.ts",
    "index.ts",
  ]);
  // The imports between its folders stay as they are, and the project imports the copy.
  expect(read(path.join(dir, "conversation/index.ts"))).toBe(
    'export { ArrowIcon } from "../icons";\n',
  );
  expect(relinked).toEqual([path.join(target.root, "src/theme.ts")]);
  expect(read(path.join(target.root, "src/theme.ts"))).toBe(
    'import { ArrowIcon } from "./ui/@acme/chat";\n',
  );
  expect(unused).toEqual({});
});

test(
  "every module of the packages of the repository copies, and a slot of a layout names the slots of the theme it fills",
  { timeout: 60_000 },
  async () => {
    const failed: string[] = [];
    for (const folder of readdirSync(packages)) {
      const dir = path.join(packages, folder);
      const manifest = path.join(dir, "package.json");
      if (!existsSync(manifest)) continue;
      const { name } = JSON.parse(read(manifest));
      for (const module of listModules(project(name, dir)).keys()) {
        try {
          const { written, unused } = await add(project(name, dir), [module]);
          expect(written.length).toBeGreaterThan(0);
          if (!module.includes("/slots/")) continue;
          // Every component of a slot fills a slot of the theme, except the providers of its state.
          const index = path.join(dir, "src/ui", module, "index.ts");
          const components: string[] = [];
          for (const { entries } of parseSync(index, read(index)).module.staticExports) {
            for (const { importName, exportName } of entries) {
              const name = exportName.name;
              if (importName.name === "default" && name && !name.endsWith("Provider")) {
                components.push(name);
              }
            }
          }
          expect(Object.values((unused[module] as SlotUse).slots).sort()).toEqual(
            components.sort(),
          );
        } catch (error) {
          failed.push(`${name} ${module}: ${(error as Error).message}`);
        }
      }
    }
    expect(failed).toEqual([]);
  },
);

test("a copied slot imports its public siblings from the package, and brings only the private modules it imports", async () => {
  const target = project();
  const { written, along } = await add(target, ["layouts/docs/slots/sidebar"]);
  const sidebar = path.join(target.uiDir, "layouts/docs/slots/sidebar");
  // The other slots and the context of the layout are public, so the copy imports them by name.
  for (const sibling of [
    "layouts/docs/slots/header",
    "layouts/docs/slots/container",
    "layouts/shared/slots/search-trigger",
    "layouts/docs/client",
  ]) {
    expect([...along]).not.toContain(sibling);
  }
  expect(read(path.join(sidebar, "Sidebar.vue"))).toContain('from "vuesho/ui/layouts/docs/client"');
  // What else it writes belongs to the private modules that came with it.
  const others = written.filter((file) => !file.startsWith(sidebar + path.sep));
  expect(
    others.every((file) =>
      [...along].some((module) => file.startsWith(path.join(target.uiDir, module))),
    ),
  ).toBe(true);
});

test("a copy imports the rest of the UI from its package, and the files of its folder as they are", async () => {
  const target = project();
  await add(target, ["layouts/docs"]);
  const body = read(path.join(target.uiDir, "layouts/docs/client/LayoutBody.vue"));
  expect(body).toContain('from "vuesho/ui/contexts/tree"');
  expect(body).toContain('from "vuesho/ui/layouts/shared/client"');
  expect(body).toContain('from "../slots/container"');

  // A module of another package goes to the folder of its name, with the module nested in its folder, and a private
  // module it imports comes with it, at its own path.
  const docs = project("@vuesho/api-docs", path.join(packages, "api-docs"));
  const { written, along } = await add(docs, ["components/schema"]);
  const dir = path.join(docs.uiDir, "@vuesho/api-docs/components/schema");
  expect(written).toContain(path.join(dir, "client/index.ts"));
  expect(read(path.join(dir, "Schema.vue"))).toContain('from "./client"');
  expect([...along]).toContain("components/collapsible");
  expect(written).toContain(
    path.join(docs.uiDir, "@vuesho/api-docs/components/collapsible/index.ts"),
  );
  expect(read(path.join(dir, "client/RootProperty.vue"))).toContain('from "../../collapsible"');
  expect(read(path.join(dir, "client/RootProperty.vue"))).toContain(
    'from "@vuesho/api-docs/json-schema"',
  );
});

test("a copy imports a script of the package by the subpath of its exports, and brings a private module", async () => {
  // A package whose list of sources says what each import resolves to, as its build writes it.
  const withTheme = (theme: Record<string, string>, imports: SourceList["files"]): Project => ({
    ...project(),
    packageDir: fakePackage({
      "package.json": JSON.stringify({ name: "vuesho" }),
      "src/ui/card/index.ts": "",
      "src/ui/card/inner.ts": "",
      ...theme,
      "dist/ui-sources.json": sourceList(
        { "ui/card/index.ts": {}, "ui/card/inner.ts": {}, ...imports },
        { "./theme/default": "theme/default.ts", "./ui/card": "ui/card/index.ts" },
      ),
    }),
  });

  const target = withTheme(
    { "src/theme/default.ts": 'import "../ui/card";\nimport "../ui/card/inner.ts";\n' },
    {
      "theme/default.ts": {
        "../ui/card": "ui/card/index.ts",
        "../ui/card/inner.ts": "ui/card/inner.ts",
      },
    },
  );
  // A public script is imported by its subpath, and a script that no subpath names comes with the copy, with its
  // module: here the script, a module of its own.
  const { along } = await add(target, ["theme"]);
  expect([...along]).toEqual(["card/inner"]);
  expect(read(path.join(target.uiDir, "theme/default.ts"))).toBe(
    'import "vuesho/ui/card";\nimport "../card/inner.ts";\n',
  );
  expect(existsSync(path.join(target.uiDir, "card/inner.ts"))).toBe(true);

  // A file in no module of the UI can't come with a copy, and an import that the list doesn't name means the list is
  // older than the source. Either leaves the project as it was, though a file before the one that fails could be.
  const outside = withTheme(
    {
      "src/theme/default.ts": 'import "./base";\n',
      "src/theme/base.ts": 'import "../../lib/x.ts";\n',
    },
    {
      "theme/default.ts": { "./base": "theme/base.ts" },
      "theme/base.ts": { "../../lib/x.ts": "../lib/x.ts" },
    },
  );
  await expect(add(outside, ["theme"])).rejects.toThrow(
    'src/theme/base.ts imports "../../lib/x.ts", which is no source file of a module of the UI of vuesho, so a copy can\'t bring it.',
  );
  expect(existsSync(path.join(outside.root, "src"))).toBe(false);

  const stale = withTheme(
    { "src/theme/default.ts": 'import "./new";\n' },
    { "theme/default.ts": {} },
  );
  await expect(add(stale, ["theme"])).rejects.toThrow(
    'src/theme/default.ts imports "./new", which `dist/ui-sources.json` of vuesho doesn\'t list: build vuesho again.',
  );
});

test("every file of the project that imports a file of the theme imports its copy, the theme module where the Vite plugin names it too", async () => {
  const target = project();
  // `own.ts` is a file of the site's theme, `DocsPage.vue` a layout built on the notebook layout, `releases.vue` a
  // custom page in the home layout, and `app/theme.ts` the theme module that the `theme` option of the Vite plugin
  // names. A specifier that no export reaches stays as it is.
  writeFiles(target.root, {
    "src/theme/own.ts":
      'import NotebookLayout from "vuesho/layouts/notebook";\nimport Nope from "vuesho/layouts/nope";\n',
    "src/DocsPage.vue":
      '<script setup>\nimport NotebookLayout from "vuesho/layouts/notebook";\n</script>\n',
    "src/pages/releases.vue":
      '<script setup>\nimport HomeLayout from "vuesho/layouts/home";\n</script>\n',
    "app/theme.ts":
      'import { defineTheme } from "vuesho/theme";\nimport defaultTheme from "vuesho/theme/default";\n',
  });
  const { relinked, unused } = await add(target, ["theme"]);
  expect(relinked.map((file) => toPosix(path.relative(target.root, file))).sort()).toEqual([
    "app/theme.ts",
    "src/DocsPage.vue",
    "src/pages/releases.vue",
    "src/theme/own.ts",
  ]);
  expect(unused).toEqual({});
  expect(read(path.join(target.root, "src/DocsPage.vue"))).toContain(
    'from "./ui/theme/layouts/Notebook"',
  );
  expect(read(path.join(target.root, "src/pages/releases.vue"))).toContain(
    'from "../ui/theme/layouts/Home.vue"',
  );
  expect(read(path.join(target.root, "src/theme/own.ts"))).toBe(
    'import NotebookLayout from "../ui/theme/layouts/Notebook";\nimport Nope from "vuesho/layouts/nope";\n',
  );
  expect(read(path.join(target.root, "app/theme.ts"))).toBe(
    'import { defineTheme } from "../src/ui/theme";\nimport defaultTheme from "../src/ui/theme/default";\n',
  );
});

test("`add theme` copies the default theme like a module, and the theme of the site, kept with its options, extends the copy", async () => {
  const target = project();
  const own = path.join(target.root, "src/theme.ts");
  const theme = [
    'import { defineTheme } from "vuesho/theme";',
    'import defaultTheme from "vuesho/theme/default";',
    'import Banner from "./Banner.vue";',
    "",
    'export default defineTheme({ extends: defaultTheme, slots: { "layout-top": Banner } });',
    "",
  ].join("\n");
  writeFiles(target.root, { "src/theme.ts": theme });
  const copied = theme
    .replace('"vuesho/theme"', '"./ui/theme"')
    .replace('"vuesho/theme/default"', '"./ui/theme/default"');
  // Every file of the folder of the default theme goes to the folder of the module.
  const source = path.join(vueshoDir, "src/theme");
  const files = globSync("**/*", { cwd: source, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.join(
        target.uiDir,
        "theme",
        path.relative(source, path.join(entry.parentPath, entry.name)),
      ),
    )
    .sort();

  const first = await add(target, ["theme"]);
  // A private module of the UI that the theme imports would come with it.
  const theirs = first.written.filter(
    (file) => !file.startsWith(path.join(target.uiDir, "theme") + path.sep),
  );
  expect(
    theirs.every((file) =>
      [...first.along].some((module) => file.startsWith(path.join(target.uiDir, module))),
    ),
  ).toBe(true);
  expect(first.written.filter((file) => !theirs.includes(file)).sort()).toEqual(files);
  expect(first.relinked).toEqual([own]);
  expect(first.unused).toEqual({});
  expect(read(own)).toBe(copied);
  // Run again, the copies and the theme of the site are kept as they are.
  const again = await add(target, ["theme"]);
  expect(again.written).toEqual([]);
  // The copies of the theme exist, so the modules that came with them aren't looked for again.
  expect([...again.skipped].sort()).toEqual(files);
  expect(again.relinked).toEqual([]);
  expect(again.unused).toEqual({});
  expect(read(own)).toBe(copied);
});

test("a file of the project that imports a module with a copy imports the copy, and the site uses the copy then", async () => {
  const target = project();
  const card = path.join(target.root, "src/Card.vue");
  writeFiles(target.root, {
    "src/Card.vue":
      '<script setup>\nimport { Card } from "vuesho/ui/components/card";\n</script>\n',
  });
  const copied = await add(target, ["components/card"]);
  expect(copied.relinked).toEqual([card]);
  expect(copied.unused).toEqual({});
  expect(read(card)).toContain('from "./ui/components/card"');
  // The copy of the theme holds no components of the pages, which come from the package or the site's folder.
  expect((await add(target, ["components/card", "theme"])).unused).toEqual({
    theme: { importedBy: [], markdownComponents: false },
  });
  expect(existsSync(path.join(target.uiDir, "theme/components.ts"))).toBe(false);
});

test("a script module is copied as one file, which the files of the project then import", async () => {
  const target = project();
  const page = path.join(target.root, "src/Page.vue");
  writeFiles(target.root, {
    "src/Page.vue":
      '<script setup>\nimport { useFooterItems } from "vuesho/ui/utils/use-footer-items";\n</script>\n',
  });
  const copied = await add(target, ["utils/use-footer-items"]);
  expect(copied.written).toEqual([path.join(target.uiDir, "utils/use-footer-items.ts")]);
  expect(copied.relinked).toEqual([page]);
  expect(copied.unused).toEqual({});
  expect(read(page)).toContain('from "./ui/utils/use-footer-items"');
});

test("the files of the project leave out its dependencies, its hidden folders and its own theme", async () => {
  const target = project();
  const card = path.join(target.uiDir, "components/card");
  for (const dir of ["node_modules/x", ".cache", "src/.drafts"]) {
    const from = path.join(target.root, dir);
    writeFiles(from, {
      "home.vue": `<script setup>\nimport { Card } from "${toPosix(path.relative(from, card))}";\n</script>\n`,
    });
  }
  // The theme of the project is not a copy of the default one, so it keeps importing the package.
  const root = '<script setup>\nimport { Root } from "vuesho/theme";\n</script>\n';
  writeFiles(target.root, { "src/theme/Root.vue": root, "src/theme.ts": "export default {};\n" });

  const { relinked, unused } = await add(target, ["components/card"]);
  expect(relinked).toEqual([]);
  expect(unused).toEqual({ "components/card": { importedBy: [], markdownComponents: true } });
  expect(read(path.join(target.root, "src/theme/Root.vue"))).toBe(root);
});

test("copies use each other: the files copied before import a new copy", async () => {
  const target = project();
  await add(target, ["theme"]);
  const layout = path.join(target.uiDir, "theme/layouts/Docs.ts");
  expect(read(layout)).toContain('from "vuesho/ui/layouts/docs"');

  expect((await add(target, ["layouts/docs"])).relinked).toContain(layout);
  expect(read(layout)).toContain('from "../../layouts/docs"');
  expect(read(layout)).toContain('from "../../layouts/docs/page"');
  // A module the project has no copy of is still imported from the package.
  expect(read(path.join(target.uiDir, "theme/NotFound.vue"))).toContain(
    'from "vuesho/ui/layouts/home/not-found"',
  );
});

test("in a Markdown page, only the imports of its `<script>` blocks count, not those of its code fences", async () => {
  const target = project();
  const page = path.join(target.root, "content/card.md");
  const example = [
    "```ts",
    'import { Card } from "vuesho/ui/components/card";',
    "```",
    "",
    "~~~~vue",
    "<script setup>",
    'import { Card } from "../src/ui/components/card";',
    "</script>",
    "~~~~",
    "",
  ].join("\n");
  writeFiles(target.root, { "content/card.md": example });
  // Neither fence uses the copy, so nothing imports it.
  const copied = await add(target, ["components/card"]);
  expect(copied.relinked).toEqual([]);
  expect(copied.unused).toEqual({
    "components/card": { importedBy: [], markdownComponents: true },
  });
  expect(read(page)).toBe(example);

  const script = '<script setup>\nimport { Card } from "vuesho/ui/components/card";\n</script>\n\n';
  writeFileSync(page, script + example);
  const { relinked, unused } = await add(target, ["components/card"]);
  expect(relinked).toEqual([page]);
  expect(unused).toEqual({});
  expect(read(page)).toBe(script.replace("vuesho/ui", "../src/ui") + example);
});

test("names the modules of the package whose copy would import a copy nothing imports", async () => {
  const target = project();
  // The accordions of the package import the primitive.
  expect((await add(target, ["components/ui/accordion"])).unused).toEqual({
    "components/ui/accordion": { importedBy: ["components/accordion"], markdownComponents: false },
  });
  // A copy of the accordions imports the copy of the primitive, and nothing imports it until a file of the project
  // does, like a file of its folder of components, since pages use the accordions by name.
  expect((await add(target, ["components/accordion"])).unused).toEqual({
    "components/accordion": { importedBy: [], markdownComponents: true },
  });
  expect(read(path.join(target.uiDir, "components/accordion/Accordions.vue"))).toContain(
    'from "../ui/accordion"',
  );

  // The slots of a layout come with its copy, so they don't count, while the theme, which has every layout, does.
  expect((await add(project(), ["layouts/docs"])).unused).toEqual({
    "layouts/docs": { importedBy: ["theme"], markdownComponents: false },
  });
  expect((await add(project(), ["layouts/notebook"])).unused).toEqual({
    "layouts/notebook": { importedBy: ["theme"], markdownComponents: false },
  });
});

test("names the packages the copies import that the project lacks", async () => {
  const target = project();
  writeFiles(target.root, {
    "package.json": JSON.stringify({ dependencies: { vue: "^3.5.0", "@lucide/vue": "^1.0.0" } }),
  });
  const { missing } = await add(target, ["components/ui/button", "components/ui/collapsible"]);
  // The range is the one the package declares, and what the project has is left out. The copy of the collapsible
  // imports Reka UI, which the project then installs at the range of `vuesho`, so the two resolve to one copy.
  const { dependencies, devDependencies } = JSON.parse(read(path.join(vueshoDir, "package.json")));
  expect(missing).toEqual({
    "class-variance-authority": { ...devDependencies, ...dependencies }["class-variance-authority"],
    cn: dependencies.cn,
    "reka-ui": dependencies["reka-ui"],
  });
});

test("refuses a name that is not a module, naming the command that lists them", async () => {
  await expect(add(project(), ["layouts/nope"])).rejects.toThrow(
    '"layouts/nope" is not a module of the UI of vuesho. Run `npx vuesho add` to see them.',
  );
  // A hidden folder is internal.
  await expect(add(project(), [".translations"])).rejects.toThrow(
    '".translations" is not a module',
  );
  await expect(
    add(project("@vuesho/api-docs", path.join(packages, "api-docs")), ["theme"]),
  ).rejects.toThrow(
    '"theme" is not a module of the UI of @vuesho/api-docs. Run `npx vuesho add --from @vuesho/api-docs` to see them.',
  );
});

test("copies the modules of a package built on vuesho to the folder of its name, which the project then imports", async () => {
  const target = project("@vuesho/openapi", path.join(packages, "openapi"));
  const page = path.join(target.root, "src/api-page.ts");
  writeFiles(target.root, {
    "package.json": JSON.stringify({
      dependencies: { vue: "^3.5.0", vuesho: "*", "@vuesho/openapi": "*" },
    }),
    "src/api-page.ts":
      'import { Operation } from "@vuesho/openapi/ui/operation";\nexport { Operation };\n',
  });
  const result = await add(target, ["operation"]);
  const dir = path.join(target.uiDir, "@vuesho/openapi/operation");
  // The private modules it imports come with it, beside it in the folder of the package.
  expect([...result.along]).toContain("components/endpoint");
  expect(
    result.written.every((file) =>
      file.startsWith(path.join(target.uiDir, "@vuesho/openapi") + path.sep),
    ),
  ).toBe(true);
  expect(read(path.join(dir, "OperationContent.vue"))).toContain('from "../components/endpoint"');
  expect(result.relinked).toEqual([page]);
  expect(read(page)).toContain('from "./ui/@vuesho/openapi/operation"');
  expect(result.unused).toEqual({});
  // The package depends on `@vuesho/api-docs`, the shared UI of API docs, and the project doesn't.
  expect(Object.keys(result.missing)).toContain("@vuesho/api-docs");
  expect(result.missing).not.toHaveProperty("@vuesho/openapi");

  // A copy made later is imported by the earlier copies.
  const later = await add(target, ["playground/client"]);
  expect(later.relinked.length).toBeGreaterThan(0);
  expect(
    later.relinked.every((file) =>
      file.startsWith(path.join(target.uiDir, "@vuesho/openapi") + path.sep),
    ),
  ).toBe(true);

  // A module of vuesho with the same path goes elsewhere.
  await add(target, ["components/codeblock"]);
  await add({ ...target, packageName: "vuesho", packageDir: vueshoDir }, ["components/codeblock"]);
  expect(read(path.join(target.uiDir, "@vuesho/openapi/components/codeblock/index.ts"))).not.toBe(
    read(path.join(target.uiDir, "components/codeblock/index.ts")),
  );
});

test("a copy imports the project's copies of the other packages built on vuesho, nested modules too", async () => {
  const docs = project("@vuesho/api-docs", path.join(packages, "api-docs"));
  const openapi = {
    ...docs,
    packageName: "@vuesho/openapi",
    packageDir: path.join(packages, "openapi"),
  };
  await add(docs, ["components/schema"]);
  // A file the project writes afterwards imports the module nested in the copy from the package.
  const schema = path.join(docs.root, "src/schema.ts");
  writeFiles(docs.root, {
    "src/schema.ts": 'export { SchemaUI } from "@vuesho/api-docs/ui/components/schema/client";\n',
  });

  const result = await add(openapi, ["components/schema"]);
  expect(read(path.join(docs.uiDir, "@vuesho/openapi/components/schema/SchemaUI.vue"))).toContain(
    'from "../../../api-docs/components/schema"',
  );
  expect(result.relinked).toEqual([schema]);
  expect(read(schema)).toContain('from "./ui/@vuesho/api-docs/components/schema/client"');
});
