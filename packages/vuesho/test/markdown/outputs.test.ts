// @vitest-environment jsdom
import path from "node:path";
import { describe, expect, test } from "vitest";
import { buildPage, type PageCase } from "@vuesho/testing/pages";

const components = path.join(import.meta.dirname, "../fixtures/outputs-components.ts");

interface Rendered {
  html: string;
  browserHtml: string;
  toc: { title: unknown; url: string; depth: number }[];
  structuredData: { headings: { id: string; content: string }[]; contents: { content: string }[] };
  markdown: string;
}

const titleText = (title: unknown): string =>
  typeof title === "string"
    ? title
    : Array.isArray(title)
      ? title.map(titleText).join("")
      : titleText((title as { children: unknown }).children);

const headingsOf = (html: string) =>
  [...html.matchAll(/<h([1-6]) id="([^"]*)"[^>]*>([\s\S]*?)<\/h\1>/g)].map(
    ([, depth, id, inner]) => ({
      depth: Number(depth),
      id: id!,
      text: inner!.replace(/<[^>]+>/g, ""),
    }),
  );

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
    for (const { depth, text } of headings) {
      expect(rendered.markdown).toContain(`${"#".repeat(depth)} ${text}`);
    }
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

  test("a component whose `markdown` isn't a function fails the page, naming the component", async () => {
    const dynamic = `<script setup>\nimport { Valued } from ${JSON.stringify(components)};\n</script>\n\n<component :is="Valued" />\n`;
    for (const source of ["<Valued />\n", dynamic]) {
      await expect(buildPage({ components, source })).rejects.toThrow(
        "The component <Valued> has a `markdown` option that isn't a function",
      );
    }
  });

  test("a `<component>` whose `is` is no component renders nothing, with or without content", async () => {
    const [page] = await consistent({
      source: [
        "<script setup>",
        "const none = null;",
        "</script>",
        "",
        '<component :is="none" />',
        "",
        '<component :is="missing">',
        "",
        "## Hidden",
        "",
        "</component>",
        "",
        '<component :is="none">',
        "",
        "Hidden text.",
        "",
        "</component>",
        "",
        'Text <component :is="none">hidden</component>here.',
        "",
        '<Callout>A <component :is="none" />b</Callout>',
        "",
      ].join("\n"),
    });
    expect(page!.html).not.toContain("idden");
    expect(page!.markdown).not.toContain("idden");
    expect(page!.markdown).toContain("Text here.");
    expect(page!.structuredData.contents.map(({ content }) => content)).toContain(
      "<Callout>A b</Callout>",
    );
  });

  test('`<component :is>` without a value is Vue\'s shorthand for `:is="is"`', async () => {
    const [page] = await consistent({
      source: `<script setup>\nimport { Flag as is } from ${JSON.stringify(components)};\n</script>\n\n<component :is open />\n`,
    });
    expect(page!.markdown).toBe("open=true label=undefined\n");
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
    expect(page!.markdown).toBe("<Card title=\"Vuesho\" :items='[1,2]' open />\n");
    expect(page!.structuredData.contents).toEqual([
      { content: `<Card title="Vuesho" open data="${"a".repeat(100)}…" />` },
    ]);
  });

  test("identical headings in sibling components that render once their data arrives, in `v-for`", async () => {
    const [page] = await consistent({
      source:
        '<template v-for="d in [30, 1]">\n<Deferred :delay="d">\n\n### Same\n\nAfter {{ d }}.\n\n</Deferred>\n</template>\n\n### Same\n',
    });
    expect(headingTexts(page!)).toEqual(["Same", "Same", "Same"]);
  });
});
