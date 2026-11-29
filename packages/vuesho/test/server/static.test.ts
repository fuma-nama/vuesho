import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { runVuesho } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";

test(
  "the `github-pages` preset writes `.nojekyll`, a page as `guide.html`, as on every static preset, and a redirect rule of a path as a page",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "content/guide.md": "---\ntitle: Guide\n---\n\nGuide.\n",
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: {
    preset: "github-pages",
    routeRules: {
      "/old": { redirect: "/guide" },
      "/legacy/**": { redirect: "/guide/**" },
      "/**": { headers: { "x-frame-options": "DENY" } },
    },
  },
});
`,
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status, log).toBe(0);
    const out = path.join(root, ".output/public");
    const old = readFileSync(path.join(out, "old.html"), "utf8");
    expect(old).toContain('<meta http-equiv="refresh" content="0; url=/guide">');
    // GitHub Pages reads none of Nitro's rules, so the build says which it can't keep.
    expect(log).toMatch(
      /so no file keeps the .?redirect.? of "\/legacy\/\*\*", the .?headers.? of "\/\*\*"/,
    );
    expect(readFileSync(path.join(out, ".nojekyll"), "utf8")).toBe("");
    expect(readFileSync(path.join(out, "guide.html"), "utf8")).toContain("<title>Guide</title>");
    expect(existsSync(path.join(out, "guide/index.html"))).toBe(false);
    expect(existsSync(path.join(out, "index.html"))).toBe(true);
  },
);

test(
  "a static preset fails the build on what needs a server, naming each route",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "content/private.md": "---\ntitle: Private\n---\n\nPrivate.\n",
      "src/pages/greet/[name].vue": "<template><p>Hello</p></template>\n",
      // The site has no plugin, like the recommended preset, whose routes would render on demand too.
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource());
`,
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { preset: "static", routeRules: { "/private": { prerender: false } } },
});
`,
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status, log).toBe(1);
    // The site data lists the excluded page, so it renders on demand too, while the page data follows each page.
    expect(log)
      .toContain(`[Vuesho] The output is static, so no server renders on demand, and the site needs one:
- The custom page "src/pages/greet/[name].vue" renders on demand at "/greet/[name]": give it \`render: "static"\`, with \`staticParams\` for its params.
- The route rules exclude the page "/private" from prerendering: remove its \`prerender: false\` rule.
- The data route "/_vuesho/site/en.json" of the plugin "core:pages" renders on demand, since a page it lists does.
Or give the site a server: remove \`static: true\` or the static preset from \`nitro\` in \`vite.config.ts\`.`);
  },
);
