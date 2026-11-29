import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createSite } from "vuesho/config";
import { baseTheme } from "vuesho/theme";
import Docs from "vuesho/layouts/docs";
import { serve } from "@vuesho/testing/serve";
import { createMintlify } from "../src";
import theme from "../src/theme";

const root = fileURLToPath(new URL("./fixtures", import.meta.url));

/** Renders the pages of a site with the theme of the plugin, as the app of a site does. */
function render(path: string, base?: string) {
  const app = createSite({
    files: [
      { type: "page", path: "index.md", data: { title: "Home" } },
      { type: "page", path: "quickstart.md", data: { title: "Quickstart" } },
    ],
  }).plugins(createMintlify({ root, path }).plugin());
  return serve(app, {
    app: {
      theme: { extends: baseTheme, layouts: { default: Docs as never } },
      plugins: [{ plugin: "mintlify", module: "@vuesho/mintlify/theme", theme }],
    },
    base,
  });
}

test("every page has the banner above it and the footer below it", async () => {
  const html = (await (await render("docs.json")("/")).text()).replace(/<!--[^>]*-->/g, "");
  // The banner can be closed, and its content is inline Markdown.
  const banner =
    /<div id="mintlify-banner-[a-z0-9]+"[^>]*class="[^"]*mintlify-banner[^"]*"[^>]*>(.*?)<\/div>/.exec(
      html,
    );
  expect(banner?.[1]).toContain(
    '<span>Check the <a href="https://example.com/changelog" rel="noreferrer noopener" target="_blank">changelog</a> or the ',
  );
  expect(html).toMatch(
    /<footer [^>]*>.*<nav aria-label="Resources">.*Blog.*<a href="https:\/\/x.com\/example" aria-label="x"/s,
  );
});

test("the not found page shows the title and description of `errors.404`, with a link home", async () => {
  const response = await render("docs.json")("/missing");
  expect(response.status).toBe(404);
  const html = await response.text();
  expect(html).toContain("Not found</h1>");
  expect(html).toContain("Try <b>searching</b>.");
  expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Back to Home<\/a>/);
});

test("a link of the site in the banner and the footer has the base path", async () => {
  const html = await (await render("docs.json", "/docs/")("/docs/")).text();
  expect(html).toMatch(/<a href="\/docs\/quickstart"[^>]*>quickstart<\/a>/);
  expect(html).toMatch(/<a [^>]*href="\/docs\/quickstart"[^>]*>Quickstart<\/a>/);
});
