import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { create, scaffold } from "../src/create";
import { detectPackageManager } from "../src/package-manager";
import { resolveTarget } from "../src/target";
import { clearGitEnv, createTempDir, writeFiles } from "@vuesho/testing/files";

const tempDir = () => createTempDir("create-vuesho-");

const read = (file: string) => readFileSync(file, "utf8");
const readJson = (file: string) => JSON.parse(read(file));

test("a new site has its pages, its config and the files of a project", async () => {
  const root = path.join(await tempDir(), "my-docs");
  expect(resolveTarget(root).kind).toBe("new");
  const { steps, notes } = await scaffold({ dir: root, packageManager: "pnpm" });

  const manifest = readJson(path.join(root, "package.json"));
  expect(manifest).toMatchObject({
    name: "my-docs",
    private: true,
    type: "module",
    scripts: {
      dev: "vuesho dev",
      build: "vuesho build",
      preview: "vuesho preview",
      "types:check": "vuesho prepare && vue-tsc --noEmit",
      postinstall: "vuesho prepare",
    },
  });
  expect(Object.keys(manifest.dependencies)).toEqual(["takumi-js", "vue", "vuesho"]);
  expect(Object.keys(manifest.devDependencies)).toEqual([
    "@types/node",
    "typescript",
    "vite",
    "vue-tsc",
  ]);
  // The packages of Vuesho are at their versions, and the others at the ranges the repository tests with.
  expect(manifest.dependencies.vuesho).toMatch(/^\^\d+\.\d+\.\d+/);
  expect(manifest.devDependencies.typescript).toMatch(/^\^6\./);

  expect(read(path.join(root, "vuesho.config.ts")))
    .toBe(`import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { ogImagePlugin } from "vuesho/og";

const docs = defineDocs();

// The docs are at /docs, beside the landing page of src/pages/index.vue.
export default createSite(docs.toSource(), { baseSlugs: ["docs"] })
  .plugins(recommendedPreset(), ogImagePlugin())
  .config({
    site: {
      name: "my-docs",
      // The URL of the deployed site, for the sitemap, the RSS feed and the
      // Open Graph images:
      // baseUrl: "https://example.com",
      // The repository, for the link to it and the edit link of each page:
      // git: { user: "acme", repo: "docs" },
    },
  });
`);
  expect(read(path.join(root, "content/index.md"))).toContain(
    "edit this page in `content/index.md`",
  );
  // A landing page at `/`, which links to the docs at `/docs`.
  expect(read(path.join(root, "src/pages/index.vue"))).toContain(
    '<Link :href="docsUrl" class="action primary">Get Started</Link>',
  );
  expect(read(path.join(root, "src/pages/index.vue"))).toContain('const docsUrl = "/docs";');
  for (const file of ["tsconfig.json", ".gitignore", "README.md", "AGENTS.md"]) {
    expect(existsSync(path.join(root, file)), file).toBe(true);
  }
  expect(read(path.join(root, "README.md"))).toContain("```sh\npnpm dev\n```");
  expect(read(path.join(root, "README.md"))).toContain("```sh\npnpm build\npnpm preview\n```");
  // The docs that an agent reads are the Markdown of the pages of the docs site.
  expect(read(path.join(root, "AGENTS.md"))).toContain("https://vuesho.dev/markdown.md");
  // Without a service, the site reads no variable of the environment.
  expect(existsSync(path.join(root, ".env.local"))).toBe(false);
  expect(steps).toEqual([`cd ${path.relative(process.cwd(), root)}`, "pnpm install", "pnpm dev"]);
  expect(notes.at(-1)).toBe("Docs: https://vuesho.dev");
});

test("a failed install leaves the site written, with the install in the next steps", async () => {
  // No package manager is found without a `PATH`.
  vi.stubEnv("PATH", "");
  onTestFinished(() => void vi.unstubAllEnvs());
  const root = path.join(await tempDir(), "site");
  const { steps, installError, dev } = await scaffold({
    dir: root,
    packageManager: "pnpm",
    install: true,
  });
  expect(installError?.message).toMatch(/^`pnpm install` failed/);
  expect(existsSync(path.join(root, "vuesho.config.ts"))).toBe(true);
  expect(steps.slice(1)).toEqual(["pnpm install", "pnpm dev"]);
  expect(dev).toEqual({ script: "dev", cwd: root });
  await expect(create({ dir: path.join(root, "again"), install: true, log() {} })).rejects.toThrow(
    "install` failed",
  );
});

test("each choice adds its packages, its plugin and the variables it reads", async () => {
  const root = await tempDir();
  await scaffold({
    dir: root,
    search: "algolia",
    aiChat: "openrouter",
    linter: "biome",
    i18n: true,
  });
  const manifest = readJson(path.join(root, "package.json"));
  expect(Object.keys(manifest.dependencies)).toEqual(
    expect.arrayContaining([
      "@vuesho/algolia",
      "algoliasearch",
      "@vuesho/ai",
      "ai",
      "@ai-sdk/vue",
      "zod",
      "@openrouter/ai-sdk-provider",
    ]),
  );
  expect(manifest.devDependencies["@biomejs/biome"]).toBeDefined();
  expect(manifest.scripts).toMatchObject({ lint: "biome check", format: "biome format --write" });

  const config = read(path.join(root, "vuesho.config.ts"));
  expect(config).toContain("recommendedPreset({ search: false }),");
  expect(config).toContain('    algoliaPlugin({\n      appId: "YOUR_APP_ID",');
  expect(config).toContain("chatPlugin({ model: openrouter.chat(model) }),");
  expect(config).toContain(
    'const model = process.env.OPENROUTER_MODEL ?? "anthropic/claude-sonnet-5.5";',
  );
  expect(config).toContain(
    'export default createSite(docs.toSource(), { i18n, baseSlugs: ["docs"] })',
  );
  // The landing page links to the docs in its language.
  expect(read(path.join(root, "src/pages/index.vue"))).toContain(
    'const docsUrl = computed(() => localizePath(lang.value, "/docs"));',
  );
  expect(config).toContain('cn: { label: "中文", lang: "zh-TW" },');
  expect(read(path.join(root, ".env.local"))).toBe("ALGOLIA_WRITE_API_KEY=\nOPENROUTER_API_KEY=\n");
  expect(existsSync(path.join(root, "biome.json"))).toBe(true);
  expect(read(path.join(root, "content/index.cn.md"))).toContain("你好");

  const other = await tempDir();
  await scaffold({ dir: other, search: "orama-cloud", aiChat: "llmgateway", linter: "oxlint" });
  const otherConfig = read(path.join(other, "vuesho.config.ts"));
  expect(otherConfig).toContain("oramaCloudPlugin({");
  expect(otherConfig).toContain("const llmgateway = createLLMGateway({");
  expect(otherConfig).toContain(
    'const model = process.env.LLM_GATEWAY_MODEL ?? "claude-sonnet-5-5";',
  );
  expect(readJson(path.join(other, "package.json")).scripts.lint).toBe("oxlint");
  expect(existsSync(path.join(other, ".oxlintrc.json"))).toBe(true);
});

test("Inkeep adds its provider, its tool, the theme that shows its sources and its key", async () => {
  const root = await tempDir();
  const { notes } = await scaffold({ dir: root, aiChat: "inkeep" });
  expect(Object.keys(readJson(path.join(root, "package.json")).dependencies)).toEqual(
    expect.arrayContaining(["@vuesho/ai", "ai", "@ai-sdk/vue", "zod", "@ai-sdk/openai-compatible"]),
  );
  const config = read(path.join(root, "vuesho.config.ts"));
  expect(config).toContain('baseURL: "https://api.inkeep.com/v1",');
  expect(config).toContain('chatPlugin({ model: inkeep("inkeep-qa-expert"), tools }),');
  expect(read(path.join(root, "src/theme.ts"))).toContain('part.type !== "tool-provideLinks"');
  expect(read(path.join(root, ".env.local"))).toBe("INKEEP_API_KEY=\n");
  expect(notes.some((note) => note.startsWith("Set the API key of Inkeep in"))).toBe(true);
});

test("each search service adds its package, its client, its plugin and its keys", async () => {
  const services = {
    meilisearch: [
      "@vuesho/meilisearch",
      "meilisearch",
      "meilisearchPlugin({",
      "MEILISEARCH_ADMIN_KEY=\n",
    ],
    typesense: [
      "@vuesho/typesense",
      "typesense",
      "typesensePlugin({",
      "TYPESENSE_ADMIN_API_KEY=\n",
    ],
    mixedbread: [
      "@vuesho/mixedbread",
      "@mixedbread/sdk",
      "mixedbreadPlugin({",
      "MXBAI_WRITE_API_KEY=\nMXBAI_API_KEY=\n",
    ],
  } as const;
  for (const [search, [plugin, client, call, env]] of Object.entries(services)) {
    const root = await tempDir();
    const { notes } = await scaffold({ dir: root, search: search as keyof typeof services });
    expect(Object.keys(readJson(path.join(root, "package.json")).dependencies)).toEqual(
      expect.arrayContaining([plugin, client]),
    );
    const config = read(path.join(root, "vuesho.config.ts"));
    expect(config).toContain("recommendedPreset({ search: false }),");
    expect(config).toContain(call);
    expect(read(path.join(root, ".env.local"))).toBe(env);
    expect(notes.some((note) => note.includes("set MXBAI_API_KEY on the platform"))).toBe(
      search === "mixedbread",
    );
  }
});

test("a project gets the site in docs, with its dependencies and scripts merged into package.json", async () => {
  const project = await tempDir();
  await writeFiles(project, {
    "package.json": JSON.stringify({
      name: "acme",
      scripts: { build: "tsc", "docs:dev": "echo mine" },
      dependencies: { vue: "^3.4.0" },
    }),
    ".gitignore": "node_modules",
    "pnpm-lock.yaml": "",
  });
  expect(resolveTarget(project).kind).toBe("existing");
  // The package manager of the steps is the one of the lockfile.
  const { steps, notes, dev } = await scaffold({ dir: project, aiChat: "openrouter" });

  const manifest = readJson(path.join(project, "package.json"));
  // What the project has stays: its scripts and the version of each package it lists.
  expect(manifest.scripts).toEqual({
    build: "tsc",
    "docs:dev": "echo mine",
    "docs:build": "vuesho build docs",
    "docs:preview": "vuesho preview docs",
  });
  expect(manifest.dependencies.vue).toBe("^3.4.0");
  expect(Object.keys(manifest.dependencies)).toEqual(
    expect.arrayContaining(["vuesho", "takumi-js", "@vuesho/ai"]),
  );
  // A project keeps its own tools, so the site adds none.
  expect(Object.keys(manifest.devDependencies)).toEqual(["vite"]);
  expect(manifest.type).toBeUndefined();
  expect(notes).toContain("Kept the script `docs:dev` of package.json, which exists.");

  expect(read(path.join(project, "docs/vuesho.config.ts"))).toContain('name: "acme",');
  expect(read(path.join(project, "docs/content/index.md"))).toContain("`docs/content/index.md`");
  expect(existsSync(path.join(project, "docs/.env.local"))).toBe(true);
  for (const file of ["docs/package.json", "docs/tsconfig.json", "README.md", "AGENTS.md"]) {
    expect(existsSync(path.join(project, file)), file).toBe(false);
  }
  expect(read(path.join(project, ".gitignore"))).toBe("node_modules\n.output\n.env.local\n");
  expect(steps.at(-1)).toBe("pnpm docs:dev");
  expect(dev).toEqual({ script: "docs:dev", cwd: project });
});

test("a project keeps the files of the site that exist, unless `force` is set", async () => {
  const project = await tempDir();
  await writeFiles(project, {
    "package.json": JSON.stringify({ name: "acme" }),
    "docs/content/index.md": "# Mine\n",
  });
  const { notes } = await scaffold({ dir: project });
  expect(read(path.join(project, "docs/content/index.md"))).toBe("# Mine\n");
  expect(notes.some((note) => note.includes("content/index.md, which exists"))).toBe(true);

  await scaffold({ dir: project, force: true });
  expect(read(path.join(project, "docs/content/index.md"))).toContain("Hello World");
});

test("the root of a workspace gets the site as a package of its own", async () => {
  const workspace = await tempDir();
  const rootManifest = JSON.stringify({
    name: "monorepo",
    private: true,
    workspaces: ["packages/*"],
  });
  await writeFiles(workspace, { "package.json": rootManifest });
  const listedNot = await scaffold({ dir: workspace });
  expect(resolveTarget(workspace)).toMatchObject({ kind: "package", listed: false });
  expect(read(path.join(workspace, "package.json"))).toBe(rootManifest);
  expect(readJson(path.join(workspace, "docs/package.json"))).toMatchObject({
    name: "docs",
    scripts: { dev: "vuesho dev" },
  });
  expect(read(path.join(workspace, "docs/vuesho.config.ts"))).toContain(
    `name: ${JSON.stringify(path.basename(workspace))},`,
  );
  expect(listedNot.notes).toContain(
    "List `docs` in the packages of your workspace, then install the dependencies.",
  );

  for (const config of [
    'packages:\n  - "packages/*"\n  - docs # the site\n',
    'packages: ["packages/*", "*"]\n',
    'packages: ["./docs/"]\n',
  ]) {
    const pnpm = await tempDir();
    await writeFiles(pnpm, {
      "package.json": JSON.stringify({ name: "monorepo" }),
      "pnpm-workspace.yaml": config,
    });
    expect(resolveTarget(pnpm)).toMatchObject({ kind: "package", listed: true });
  }
});

test("a new site fails in a folder with files, unless `force` is set", async () => {
  const root = await tempDir();
  await writeFile(path.join(root, "notes.txt"), "mine");
  await expect(scaffold({ dir: root })).rejects.toThrow("has files: pass `force`");
  await scaffold({ dir: root, force: true });
  expect(read(path.join(root, "notes.txt"))).toBe("mine");
  expect(existsSync(path.join(root, "vuesho.config.ts"))).toBe(true);
});

test("a new site is a git repository with a first commit, unless it is in one", async () => {
  clearGitEnv();
  for (const role of ["AUTHOR", "COMMITTER"]) {
    vi.stubEnv(`GIT_${role}_NAME`, "Test");
    vi.stubEnv(`GIT_${role}_EMAIL`, "test@example.com");
  }
  onTestFinished(() => void vi.unstubAllEnvs());

  const root = path.join(await tempDir(), "site");
  await scaffold({ dir: root, git: true });
  const log = spawnSync("git", ["log", "--format=%s"], { cwd: root, encoding: "utf8" });
  expect(log.stdout.trim()).toBe("Initial commit from create-vuesho");
  const status = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
  expect(status.stdout).toBe("");

  // Inside the repository, a second site adds no repository of its own.
  const nested = path.join(root, "nested");
  await scaffold({ dir: nested, git: true });
  expect(existsSync(path.join(nested, ".git"))).toBe(false);
});

test("the package manager is the one of the project, or the one that runs the command", async () => {
  const project = await tempDir();
  await writeFile(path.join(project, "package.json"), "{}");
  await writeFile(path.join(project, "yarn.lock"), "");
  expect(detectPackageManager(project)).toBe("yarn");
  // A new site in a folder of a project, like a package of its workspace, takes the lockfile of the project.
  expect(detectPackageManager(path.join(project, "packages/docs"))).toBe("yarn");
  vi.stubEnv("npm_config_user_agent", "bun/1.3.0 npm/? node/v24.0.0 darwin arm64");
  onTestFinished(() => void vi.unstubAllEnvs());
  expect(detectPackageManager(await tempDir())).toBe("bun");
});
