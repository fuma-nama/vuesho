import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { build, listen, listFiles, runVuesho } from "@vuesho/testing/cli";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import minisearch from "../../src/search/minisearch/engine";
import { setIndexModules } from "./minisearch-modules";

// The stemmer that `stemmer` of `minisearchPlugin()` names, which its Vite plugin gives the server and the browser.

const config = (options: string) => `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(recommendedPreset({ search: ${options} }));
`;

// A stemmer of its own, which gives a word another one, so only an index made with it finds the page by either.
const stemmerCode = '(word) => (word === "deploying" ? "ship" : word)';
const stemmer = (word: string) => (word === "deploying" ? "ship" : word);

const files = {
  "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
  "content/deploy.md": "---\ntitle: Deploy\n---\n\nDeploying the output to a host.\n",
  "src/search-stemmer.ts": `export default ${stemmerCode};\n`,
};

afterEach(() => setIndexModules(undefined));

const pagesOf = (results: { type: string; url: string }[]) =>
  results.filter((result) => result.type === "page").map((result) => result.url);

test(
  "a static index: the server indexes with the stemmer of the module, and the browser searches with it",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...files,
      "vuesho.config.ts": config('{ stemmer: "/src/search-stemmer.ts" }'),
    });
    const server = await startDev(root);
    const origin = await listenDev(server);

    // The index has the word the stemmer gave, which an index with the same stemmer finds by either word.
    const index = await (await fetch(`${origin}/_vuesho/search/en.json`)).json();
    setIndexModules({ stemmer });
    expect(pagesOf(await minisearch(index)("ship", {}))).toEqual(["/deploy"]);
    expect(pagesOf(await minisearch(index)("deploying", {}))).toEqual(["/deploy"]);

    // The browser's index imports the same module.
    const { client } = server.environments;
    const file = createRequire(import.meta.url).resolve("#vuesho/minisearch-modules");
    const loaded = await client.pluginContainer.load(file);
    expect(String(typeof loaded === "object" ? loaded?.code : loaded)).toContain(
      path.join(root, "src/search-stemmer.ts"),
    );
  },
);

test(
  "a build: the browser's bundle has the module, and the built server searches with it",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...files,
      "vuesho.config.ts": config('{ stemmer: "/src/search-stemmer.ts", render: "dynamic" }'),
    });
    build(root);

    const scripts = listFiles(path.join(root, ".output/public")).filter((file) =>
      file.endsWith(".js"),
    );
    // The stemmer, as the minifier writes it.
    expect(
      scripts.some((file) => /deploying.{1,3}\?.{1,3}ship/.test(readFileSync(file, "utf8"))),
    ).toBe(true);

    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const response = await fetch(new URL("/_vuesho/search/en?query=ship", url));
    expect(pagesOf(await response.json())).toEqual(["/deploy"]);
  },
);

test(
  "a module that can't be found fails the build, naming the option",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...files,
      "vuesho.config.ts": config('{ stemmer: "/src/missing.ts" }'),
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status).not.toBe(0);
    expect(log).toContain('`stemmer` of `minisearchPlugin()` names "/src/missing.ts"');
  },
);
