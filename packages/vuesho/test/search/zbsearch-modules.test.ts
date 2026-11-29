import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { build, listen, listFiles, runVuesho } from "@vuesho/testing/cli";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import zbsearch from "../../src/search/zbsearch/engine";
import { setDatabaseModules } from "./zbsearch-database";

// The modules that the options of `zbsearchPlugin()` name, which its Vite plugin gives the server and the browser.

const config = (options: string) => `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { zbsearchPlugin } from "vuesho/search/zbsearch";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  recommendedPreset({ search: false }),
  zbsearchPlugin(${options}),
);
`;

const tokenizerCode =
  '{ stemming: true, stemmer: (word) => (word === "deploying" ? "ship" : word) }';
const tokenizer = {
  stemming: true,
  stemmer: (word: string) => (word === "deploying" ? "ship" : word),
};

const files = {
  "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
  "content/deploy.md": "---\ntitle: Deploy\n---\n\nDeploying the output to a host.\n",
  // A stemmer of its own, a function, which JSON can't take to the browser. It gives a word another one, so only a
  // database made with it finds the page by either.
  "src/search-tokenizer.ts": `export default ${tokenizerCode};\n`,
};

afterEach(() => setDatabaseModules(undefined));

const pagesOf = (results: { type: string; url: string }[]) =>
  results.filter((result) => result.type === "page").map((result) => result.url);

test(
  "a static index: the server indexes with the tokenizer of the module, and the browser searches with it",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...files,
      "vuesho.config.ts": config('{ tokenizer: "/src/search-tokenizer.ts" }'),
    });
    const server = await startDev(root);
    const origin = await listenDev(server);

    // The index has the word the stemmer gave, which a database with the same tokenizer finds by either word.
    const index = await (await fetch(`${origin}/_vuesho/search/en.json`)).json();
    setDatabaseModules({ tokenizer });
    expect(pagesOf(await zbsearch(index)("ship", {}))).toEqual(["/deploy"]);
    expect(pagesOf(await zbsearch(index)("deploying", {}))).toEqual(["/deploy"]);

    // The browser's database imports the same module.
    const { client } = server.environments;
    const file = createRequire(import.meta.url).resolve("#vuesho/zbsearch-database");
    const loaded = await client.pluginContainer.load(file);
    expect(String(typeof loaded === "object" ? loaded?.code : loaded)).toContain(
      path.join(root, "src/search-tokenizer.ts"),
    );
  },
);

test(
  "a build: the browser's bundle has the module, and the built server searches with it",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...files,
      "vuesho.config.ts": config('{ tokenizer: "/src/search-tokenizer.ts", render: "dynamic" }'),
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
      "vuesho.config.ts": config('{ tokenizer: "/src/missing.ts" }'),
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status).not.toBe(0);
    expect(log).toContain('`tokenizer` of `zbsearchPlugin()` names "/src/missing.ts"');
  },
);
