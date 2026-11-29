import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { cli, listen } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("../..", import.meta.url));

// In development, `invalidateLoader()` reloads the page in the browser, as when a plugin sees a change of the files of
// a dynamic source. The server sends an event through `import.meta.hot` of the module runner it runs in, and the Vite
// plugin answers with a reload. The page renders the HTML of its file.
test(
  "invalidating the loader reloads the browser, which then shows the new content",
  { timeout: 120_000 },
  async () => {
    expect(existsSync(path.join(pkg, "dist/cli.js")), "build the package first: pnpm build").toBe(
      true,
    );
    const root = await writeProject({
      "docs/index.html": "<p>First.</p>\n",
      "vuesho.config.ts": `import { readFileSync, readdirSync, watch } from "node:fs";
import { createSite } from "vuesho/config";

// the files of \`docs\`, read on the server: a dynamic source, whose pages carry their HTML
const source = {
  files: () =>
    readdirSync("docs").map((file) => ({
      type: "page",
      path: file,
      data: { title: file, html: readFileSync(\`docs/\${file}\`, "utf8") },
    })),
};

export default createSite({ docs: source }).plugins(
  { name: "html", getPageBody: (page) => ({ html: page.data.html }) },
  {
    name: "watch",
    configure() {
      watch("docs", { signal: this.signal }, () => this.invalidateLoader());
    },
  },
);
`,
    });
    // The package is a link outside the project, so the dev server must be allowed to read it and its dependencies.
    const allow = JSON.stringify([root, path.resolve(pkg, "../..")]);
    writeFileSync(
      path.join(root, "vite.config.mjs"),
      `import vuesho from "vuesho/vite";\n\nexport default { plugins: [vuesho()], server: { fs: { allow: ${allow} } } };\n`,
    );
    const url = await listen([cli, "dev", root]);

    const page = async () => {
      const response = await fetch(new URL("/_vuesho/pages/index.json", url));
      return JSON.stringify(await response.json());
    };
    expect(await page()).toContain("First.");
    const document = await (await fetch(url)).text();
    expect(document).toContain("<p>First.</p>");

    const socket = new WebSocket(new URL("/", url.href.replace(/^http/, "ws")), "vite-hmr");
    let reloads = 0;
    socket.addEventListener("message", (event) => {
      if (JSON.parse(String(event.data)).type === "full-reload") reloads++;
    });
    await new Promise((resolve) => socket.addEventListener("open", resolve));

    writeFileSync(path.join(root, "docs/index.html"), "<p>Second.</p>\n");
    await vi.waitFor(() => expect(reloads).toBeGreaterThan(0), { timeout: 10_000 });
    socket.close();
    expect(await page()).toContain("Second.");
  },
);
