import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { writeProject } from "@vuesho/testing/project";
import { run as runCommand } from "../../../src/cli/run";

// `vuesho add` in a project, run as the binary of `vuesho` runs it: its output on the console, its exit code in
// `process.exitCode`, and an error printed with exit code 1. The package manager it runs to install packages is a
// stand-in, which records the command and succeeds.
const spawnSync = vi.hoisted(() =>
  vi.fn<(command: string, options: { cwd: string }) => { status: number }>(() => ({ status: 0 })),
);
vi.mock("node:child_process", async (original) => ({ ...(await original<object>()), spawnSync }));

const packages = fileURLToPath(new URL("../../../../", import.meta.url));
/** The range of Vue that the UI is written for. */
const vueRange: string = JSON.parse(
  readFileSync(path.join(packages, "vuesho/package.json"), "utf8"),
).peerDependencies.vue;

/** A project that installs `vuesho`, and the packages of the workspace of `installed`. */
const project = (installed: string[] = []) =>
  writeProject({ "package.json": JSON.stringify({ name: "site" }) }, undefined, installed);

/** Runs the command in the project at `cwd`, the folder it reads as the project. */
async function runIn(cwd: string, ...args: string[]) {
  vi.spyOn(process, "cwd").mockReturnValue(cwd);
  return run(...args);
}

async function run(...args: string[]) {
  const out: string[] = [];
  const errors: string[] = [];
  vi.spyOn(console, "log").mockImplementation((message: string) => void out.push(message));
  vi.spyOn(console, "error").mockImplementation((message: string) => void errors.push(message));
  try {
    await runCommand(["add", ...args]);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
  try {
    return { code: process.exitCode, out: out.join("\n"), errors: errors.join("\n") };
  } finally {
    process.exitCode = undefined;
    vi.restoreAllMocks();
  }
}

test("help is the answer to `--help`", async () => {
  const help = await run("--help");
  expect(help.code).toBe(0);
  expect(help.out).toMatch(/^Copies the UI of vuesho into your project, to change it\.\n\nUsage\n/);
});

// The test runner sets `NODE_PATH` to the packages of the workspace, where `vuesho` resolves from any folder, so the
// package that isn't installed is one that doesn't exist.
test("a project without the package, or a name that isn't a module, fails with exit code 1", async () => {
  const root = await project();
  expect(await runIn(root, "--from", "@vuesho/nope")).toEqual({
    code: 1,
    out: "",
    errors: `@vuesho/nope is not installed in ${root}.`,
  });
  const { code, out, errors } = await runIn(root, "nope");
  expect({ code, out }).toEqual({ code: 1, out: "" });
  expect(errors).toMatch(/^"nope" is not a module/);
});

test("without a module, it prints the modules of the package, or of the package of `--from`, and fails for a package without a UI", async () => {
  const root = await project(["@vuesho/openapi", "@vuesho/ai", "@vuesho/epub"]);
  const own = await runIn(root);
  expect(own.code).toBe(0);
  const modules = own.out.split("\n");
  expect(modules[0]).toBe("theme");
  expect(modules).toEqual(expect.arrayContaining(["layouts/docs", "components/card"]));
  const openapi = (await runIn(root, "--from", "@vuesho/openapi")).out.split("\n");
  expect(openapi).toContain("operation");
  expect(openapi).not.toContain("theme");
  // The UI of `@vuesho/ai` is a module whole, `ui`, beside its folders.
  const ai = await runIn(root, "--from", "@vuesho/ai");
  expect(ai.code).toBe(0);
  expect(ai.out.split("\n")).toEqual(expect.arrayContaining(["ui", "markdown"]));
  expect(await runIn(root, "--from", "@vuesho/epub")).toEqual({
    code: 1,
    out: "",
    errors: "@vuesho/epub has no UI to copy: it has no module in `src/ui`.",
  });
});

test("`add` copies to `--dir`, and prints what it wrote, what it kept and what nothing imports", async () => {
  const root = await project();
  const add = (...args: string[]) => runIn(root, "components/card", "--dir", "app/ui", ...args);
  const first = await add();
  expect(first.code).toBe(0);
  expect(existsSync(path.join(root, "app/ui/components/card/index.ts"))).toBe(true);
  expect(first.out).toContain("+ app/ui/components/card/index.ts\n");
  // The components module of the theme imports the cards.
  expect(first.out).toMatch(
    /\n\nNothing in your project imports your copy of components\/card yet, so your site doesn't use it\. A page uses a component of your copy by name once a file of `src\/components\/content\/`, named after the component, re-exports it as its default export\. See "Custom Components" in the docs of Markdown\.$/,
  );
  expect((await add()).out).toContain(
    "  app/ui/components/card/index.ts exists, kept (--overwrite replaces it)\n",
  );
  expect((await add("--overwrite")).out.split("\n\n")[0]).toBe(first.out.split("\n\n")[0]);
});

test("`add theme` copies the theme like a module, which the theme of the site then imports, and installs the packages it lacks", async () => {
  const root = await project();
  mkdirSync(path.join(root, "src"));
  writeFileSync(
    path.join(root, "src/theme.ts"),
    'import defaultTheme from "vuesho/theme/default";\n\nexport default { extends: defaultTheme };\n',
  );
  const { code, out } = await runIn(root, "theme");
  expect(code).toBe(0);
  const lines = out.split("\n");
  expect(lines).toContain("+ src/ui/theme/default.ts");
  expect(lines).toContain("+ src/ui/theme/layouts/Docs.ts");
  expect(lines).toContain("~ src/theme.ts (now imports your copy)");
  // The range has spaces and `||`, which the shell would read, and the command runs in the project as it is printed.
  const [intro, command] = out.split("\n\n").at(-1)!.split("\n  ");
  expect(intro).toBe(
    "Your copies import packages your project doesn't depend on yet. Installing them:",
  );
  expect(command).toMatch(/^npm install /);
  expect(command).toContain(`"vue@${vueRange}"`);
  expect(spawnSync).toHaveBeenCalledWith(command, { cwd: root, shell: true, stdio: "inherit" });
});

test("a failed install exits with code 1 and prints the command to run again", async () => {
  const root = await project();
  spawnSync.mockReturnValueOnce({ status: 1 });
  const { code, errors } = await runIn(root, "components/ui/button");
  expect(code).toBe(1);
  expect(errors).toMatch(
    /^\nThe install failed\. Run it again once its error is fixed:\n {2}npm install "class-variance-authority@[^"]+"$/,
  );
  // The copy stays.
  expect(existsSync(path.join(root, "src/ui/components/ui/button.ts"))).toBe(true);
});

test("the packages are installed with the package manager of the lockfile, which can be at the root of a workspace", async () => {
  const root = await project();
  const app = path.join(root, "apps/docs");
  mkdirSync(app, { recursive: true });
  writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "docs" }));
  const command = async () => {
    spawnSync.mockClear();
    await runIn(app, "components/ui/button", "--overwrite");
    const [command, options] = spawnSync.mock.calls[0]!;
    // It runs in the project, where the package manager adds the packages to the project's `package.json`.
    expect(options.cwd).toBe(app);
    return command;
  };
  expect(await command()).toMatch(/^npm install "class-variance-authority@/);
  writeFileSync(path.join(root, "pnpm-lock.yaml"), "");
  expect(await command()).toMatch(/^pnpm add /);
  writeFileSync(path.join(app, "yarn.lock"), "");
  expect(await command()).toMatch(/^yarn add /);
});

test("a copy of a slot that every layout shares tells how the theme fills the slot with it", async () => {
  const root = await project();
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src/theme.ts"), "export default {};\n");
  const { code, out } = await runIn(root, "layouts/shared/slots/search-trigger");
  expect(code).toBe(0);
  expect(out).toContain("+ src/ui/layouts/shared/slots/search-trigger/SearchTrigger.vue");
  expect(out).toContain(
    'Your copy of layouts/shared/slots/search-trigger replaces its part of the layout once your theme fills the slot with it, in src/theme.ts:\n  import { SearchTrigger, FullSearchTrigger } from "./ui/layouts/shared/slots/search-trigger";\n  slots: { "search-trigger-sm": SearchTrigger, "search-trigger-full": FullSearchTrigger }',
  );
});

// The slots of the theme reach every layout, where the part of another layout fails, like the header of the home
// layout outside it.
test("a copy of a slot of one layout tells how a wrapper of the layout fills the slot with it", async () => {
  const root = await project();
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src/theme.ts"), "export default {};\n");
  const { code, out } = await runIn(root, "layouts/home/slots/header");
  expect(code).toBe(0);
  expect(out.split("\n")).toContain("+ src/ui/layouts/home/slots/header/Header.vue");
  // The rest of the layout stays in the package.
  expect(out).not.toContain("+ src/ui/layouts/home/HomeLayout.vue");
  expect(out).toContain(
    `Your copy of layouts/home/slots/header replaces its part of the home layout once a wrapper of the layout fills the slot with it, like src/HomePage.vue:
  <script setup lang="ts">
  import type { ContentPage } from "vuesho/client";
  import HomeLayout from "vuesho/layouts/home";
  import { Header } from "./ui/layouts/home/slots/header";

  defineProps<{ page: ContentPage }>();
  </script>

  <template>
    <HomeLayout :page="page">
      <template #header="props"><Header v-bind="props" /></template>
    </HomeLayout>
  </template>
and your theme renders the pages of the layout with the wrapper, in src/theme.ts:
  import HomePage from "./HomePage.vue";
  layouts: { home: HomePage }
The slots of your theme would put the copy in every layout that has this part, not only in the home layout. See "Using Layout Wrappers" in the docs of the theme.`,
  );

  // A layout of the docs family takes the parts of its page too, and a container replaces the container of the page, or
  // of the layout.
  const sidebar = await runIn(root, "layouts/notebook/slots/sidebar");
  expect(sidebar.out).toContain(
    '<template #sidebar-trigger="props"><SidebarTrigger v-bind="props" /></template>',
  );
  expect(sidebar.out).toContain("layouts: { default: NotebookPage }");
  const page = await runIn(root, "layouts/docs/page/slots/container");
  expect(page.out).toContain(
    '<template #page-container="props"><Container v-bind="props" /></template>',
  );
  expect(page.out).toContain("layouts: { default: DocsPage }");

  // With a copy of the theme, the wrapper renders the copy of the layout.
  await runIn(root, "theme");
  const copied = await runIn(root, "layouts/home/slots/header", "--overwrite");
  expect(copied.out).toContain('  import HomeLayout from "./ui/theme/layouts/Home.vue";\n');
});
