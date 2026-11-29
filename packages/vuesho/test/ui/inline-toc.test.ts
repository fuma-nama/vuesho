import { expect, test } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import type { PageContent } from "../../src/site/types";
import InlineTOC from "../../src/markdown/inline-toc";
import components from "@vuesho/testing/components";
import { createTestState } from "@vuesho/testing/state";

const guide: PageContent = {
  url: "/guide",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "Guide" },
  toc: [
    { title: "Install", url: "#install", depth: 2 },
    { title: ["Use ", { type: "code", children: ["vuesho"] }], url: "#use", depth: 3 },
    {
      title: [
        "New ",
        { type: "component", name: "Badge", props: { color: "green" }, children: ["beta"] },
        { type: "component", name: "Unknown", props: {}, children: [" soon"] },
      ],
      url: "#new",
      depth: 2,
    },
  ],
  body: {
    module: "/assets/guide.js",
    file: "content/guide.md",
    load: async () => ({ default: () => null, tocComponents: components }),
  },
};

/** The links the inline table of contents renders on the page `/guide`, each with its indent and its title. */
async function links(props: Record<string, unknown>) {
  const { provide } = await createTestState({
    url: "/guide",
    pages: [guide],
  });
  const app = createSSRApp({ render: () => h(InlineTOC, { defaultOpen: true, ...props }) });
  provide(app);
  const html = (await renderToString(app)).replace(/<!--[[\]]?-->/g, "");
  return [...html.matchAll(/<a href="([^"]*)" class="[^"]*" style="([^"]*)">(.*?)<\/a>/g)].map(
    ([, href, style, title]) => ({ href, style, title }),
  );
}

test("the table of contents of the page, a title with inline formatting and components included", async () => {
  expect(await links({})).toEqual([
    { href: "#install", style: "padding-inline-start:12px;", title: "Install" },
    { href: "#use", style: "padding-inline-start:24px;", title: "Use <code>vuesho</code>" },
    // A component comes from the module of the page's content, and one it doesn't export renders its content.
    {
      href: "#new",
      style: "padding-inline-start:12px;",
      title: 'New <span class="badge-green">beta</span> soon',
    },
  ]);
});

test("`items` replaces the table of contents of the page", async () => {
  expect(await links({ items: [{ title: "Other", url: "#other", depth: 2 }] })).toEqual([
    { href: "#other", style: "padding-inline-start:12px;", title: "Other" },
  ]);
});
