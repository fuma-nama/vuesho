// @vitest-environment jsdom
import path from "node:path";
import { describe, expect, test } from "vitest";
import { buildPage, type PageCase } from "@vuesho/testing/pages";

// The outputs of a page match what it renders, for any template: the table of contents and the search data list the
// headings of the HTML with their ids and texts, and the Markdown has their texts, whatever gives them their values.

const components = path.join(import.meta.dirname, "../fixtures/outputs-components.ts");

interface Rendered {
  html: string;
  /** The HTML of the page that the browser renders, without the server. */
  browserHtml: string;
  toc: { title: unknown; url: string; depth: number }[];
  structuredData: { headings: { id: string; content: string }[]; contents: { content: string }[] };
  markdown: string;
}

/** The text of a title of the table of contents: a string, or nodes whose texts are joined. */
const titleText = (title: unknown): string =>
  typeof title === "string"
    ? title
    : Array.isArray(title)
      ? title.map(titleText).join("")
      : titleText((title as { children: unknown }).children);

/** The headings of the HTML, by id and text, in order. */
const headingsOf = (html: string) =>
  [...html.matchAll(/<h([1-6]) id="([^"]*)"[^>]*>([\s\S]*?)<\/h\1>/g)].map(
    ([, depth, id, inner]) => ({
      depth: Number(depth),
      id: id!,
      text: inner!.replace(/<[^>]+>/g, ""),
    }),
  );

/** Builds a page, and checks that each value of its props has outputs that match its HTML. */
async function consistent(page: PageCase): Promise<Rendered[]> {
  const result = await buildPage({ components, browser: true, ...page });
  expect(result).toHaveProperty("pages");
  const pages = (result as { pages: Rendered[] }).pages;
  for (const rendered of pages) {
    const headings = headingsOf(rendered.html);
    expect(headingsOf(rendered.browserHtml)).toEqual(headings);
    const ids = headings.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      rendered.toc.map(({ url, depth, title }) => ({
        id: url.slice(1),
        depth,
        text: titleText(title),
      })),
    ).toEqual(headings);
    expect(rendered.structuredData.headings).toEqual(
      headings.map(({ id, text }) => ({ id, content: text })),
    );
    for (const { depth, text } of headings)
      expect(rendered.markdown).toContain(`${"#".repeat(depth)} ${text}`);
    expect(rendered.markdown).not.toContain("{{");
    for (const { content } of rendered.structuredData.contents) expect(content).not.toContain("{{");
  }
  return pages;
}

const headingTexts = (rendered: Rendered) => headingsOf(rendered.html).map(({ text }) => text);

describe("the outputs of a page match what it renders", () => {
  test("a heading inside `v-for`", async () => {
    const [page] = await consistent({
      source:
        "<template v-for=\"m in ['get', 'post', 'get']\">\n\n## {{ m }}\n\nAbout {{ m }}.\n\n</template>\n\n## get\n",
    });
    expect(headingTexts(page!)).toEqual(["get", "post", "get", "get"]);
    expect(page!.markdown).toContain("About post.");
  });

  test("a heading with a value of `<script setup>`", async () => {
    const [page] = await consistent({
      source:
        '<script setup>\nimport { computed, ref } from "vue";\nconst name = ref("Vuesho");\nconst node = 24;\nconst upper = computed(() => name.value.toUpperCase());\n</script>\n\n## Install {{ name }} on Node {{ node }}\n\nThe name is {{ upper }}.\n',
    });
    expect(headingTexts(page!)).toEqual(["Install Vuesho on Node 24"]);
    expect(page!.markdown).toContain("The name is VUESHO.");
  });

  test("a heading inside a slot that reads its slot props", async () => {
    const [page] = await consistent({
      source:
        "<List :items=\"['a', 'b']\" v-slot=\"{ item }\">\n\n## Item {{ item }}\n\nText of {{ item }}.\n\n</List>\n",
    });
    expect(headingTexts(page!)).toEqual(["Item a", "Item b"]);
    expect(page!.markdown).toContain("Text of b.");
  });

  test("an include whose heading reads its props", async () => {
    const [page] = await consistent({
      source:
        '<script setup>\nconst other = "Svelte";\n</script>\n\n<include framework="Vue">./_part.md</include>\n\n<include :framework="other">./_part.md</include>\n',
      files: {
        "_part.md":
          "<script setup>\ndefineProps(['framework']);\n</script>\n\n## Use {{ framework }}\n\nWith {{ framework }}.\n",
      },
    });
    expect(headingTexts(page!)).toEqual(["Use Vue", "Use Svelte"]);
    expect(page!.markdown).toContain("With Svelte.");
  });

  test("a `v-if` branch on a param", async () => {
    const pages = await consistent({
      source:
        "<template v-if=\"framework === 'vue'\">\n\n## Vue setup\n\n</template>\n<template v-else>\n\n## Setup for {{ framework }}\n\n</template>\n\n## Next\n",
      params: ["framework"],
      props: [{ framework: "vue" }, { framework: "react" }],
    });
    expect(pages.map(headingTexts)).toEqual([
      ["Vue setup", "Next"],
      ["Setup for react", "Next"],
    ]);
  });

  test("a form receives the props the component receives, like `true` for a bare attribute of a `Boolean` prop", async () => {
    const result = await buildPage({
      components,
      source: "<Flag open label />\n\n<Flag open>\n\nText.\n\n</Flag>\n\n<Flag />\n",
    });
    expect((result as { pages: Rendered[] }).pages[0]!.markdown).toBe(
      'open=true label=""\n\nopen=true label=undefined\n\nopen=undefined label=undefined\n',
    );
  });

  test("a component without slots or a form is its tag with the props the page gives it, as Fumadocs writes a component without a form", async () => {
    const source = [
      "<script setup>",
      'import { ref } from "vue";',
      'const name = ref("Vuesho");',
      'const big = "a".repeat(1100);',
      "const go = () => {};",
      "</script>",
      "",
      '<Card :title="name" :items="[1, 2]" open :data="big" @click="go" />',
      "",
    ].join("\n");
    const result = await buildPage({ components, source });
    const [page] = (result as { pages: Rendered[] }).pages;
    // The value of a ref, as the page renders it, and data as JSON, while a handler and a value longer than 1,024
    // characters are left out, as `jsx()` of Fumadocs leaves them out.
    expect(page!.markdown).toBe("<Card title=\"Vuesho\" :items='[1,2]' open />\n");
    // Search has the texts of its props, cut at 100 characters, as `toHtmlTag()` of Fumadocs writes them.
    expect(page!.structuredData.contents).toEqual([
      { content: `<Card title="Vuesho" open data="${"a".repeat(100)}…" />` },
    ]);
  });

  test("identical headings in sibling components that render once their data arrives, in `v-for`", async () => {
    // On the server, the second box renders first, since its data arrives first, while the browser renders both at once.
    const [page] = await consistent({
      source:
        '<template v-for="d in [30, 1]">\n<Deferred :delay="d">\n\n### Same\n\nAfter {{ d }}.\n\n</Deferred>\n</template>\n\n### Same\n',
    });
    expect(headingTexts(page!)).toEqual(["Same", "Same", "Same"]);
  });
});
