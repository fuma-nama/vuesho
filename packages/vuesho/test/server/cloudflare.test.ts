import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { build, listFiles } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("../..", import.meta.url));

// A site installs Vuesho, not its dependencies. pnpm installs `@pierre/highlights` next to the package, so the site
// reaches it only through Vuesho.
test(
  "a site builds for Cloudflare Workers, with the dependencies of Vuesho bundled by Nitro for the preset",
  { timeout: 120_000 },
  async () => {
    expect(existsSync(path.join(pkg, "node_modules/@pierre/highlights"))).toBe(true);
    // The site installs `unenv`, as the docs of deploying to Cloudflare say: Nitro takes the polyfills of Node.js of a
    // Worker from it, and installs it on demand only outside CI.
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { highlightCode } from "vuesho/highlight";

const docs = defineDocs();
const highlight = () => highlightCode("const answer = 42;", { lang: "ts" });

export default createSite(docs.toSource()).plugins({
  name: "site:highlight",
  routes({ createApi }) {
    createApi({ path: "/api/highlight", GET: async () => Response.json(await highlight()) });
  },
  async build({ emitFile }) {
    await emitFile("highlighted.html", (await highlight()).html);
  },
});
`,
      },
      undefined,
      ["unenv"],
    );
    const log = build(root, { NITRO_PRESET: "cloudflare-module" });
    expect(log).not.toContain("MISSING_EXPORT");

    // The Worker imports the WebAssembly of `@pierre/highlights` as a `WebAssembly.Module`.
    const server = path.join(root, ".output/server");
    const files = listFiles(server).map((file) => path.relative(server, file));
    const isWasm = /^wasm\/highlights-\w+\.wasm$/;
    expect(files).toContainEqual(expect.stringMatching(isWasm));
    const wasm = files.find((file) => isWasm.test(file));
    const code = files
      .filter((file) => file.endsWith(".mjs"))
      .map((file) => readFileSync(path.join(server, file), "utf8"))
      .join("\n");
    expect(code).toContain(`/${wasm}")`);
    // Workers refuse to compile WebAssembly from bytes, so the build for Node, which holds its WebAssembly as base64 to
    // compile it, is left out: `AGFzbQ` is the base64 of the header of a WebAssembly module.
    expect(code).not.toContain('"AGFzbQ');

    expect(readFileSync(path.join(root, ".output/public/highlighted.html"), "utf8")).toContain(
      "--shiki-light:",
    );
  },
);
