import { expect, test } from "vitest";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";

test("a dynamic code block has the code themes and the languages of `markdown.highlight`, on the server and in the browser", async () => {
  const root = await writeProject(
    {
      "vuesho.config.ts": `import dracula from "@pierre/highlights/themes/dracula";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).config({
  markdown: { highlight: { themes: { light: dracula, dark: dracula } } },
});
`,
      "content/index.md": '---\ntitle: Home\n---\n\n<Code lang="ts" code="const a = 1;" />\n',
      "src/components/content/Code.ts":
        'export { DynamicCodeBlock as default } from "vuesho/ui/components/dynamic-codeblock";\n',
      "src/theme.ts": `import { defineTheme } from "vuesho/theme";
import Page from "./Page.vue";

export default defineTheme({ layouts: { default: Page } });
`,
      "src/Page.vue": `<script setup>
defineProps(["page"]);
</script>

<template><main><component :is="page.Content" /></main></template>
`,
    },
    undefined,
    ["@pierre/highlights"],
  );
  const server = await startDev(root);
  const html = await (await fetch(`${await listenDev(server)}/`)).text();
  expect(html).toContain("#282a36");
  const browser = await server.environments.client.transformRequest(
    "virtual:vuesho/highlight-options",
  );
  expect(browser?.code).toContain('"name":"Dracula Theme"');
});

test("`markdown.highlight` takes code themes by name, highlights a language as the one `langAlias` names, and gives the browser `tokenizeMaxLineLength`", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).config({
  markdown: {
    highlight: {
      themes: { light: "dracula", dark: "nord" },
      langAlias: { acme: "ts" },
      tokenizeMaxLineLength: 500,
    },
  },
});
`,
    "content/index.md":
      "---\ntitle: Home\n---\n\n```acme\nconst a = 1;\n```\n\n```constructor\nplain\n```\n",
  });
  const server = await startDev(root);
  const html = await (await fetch(`${await listenDev(server)}/`)).text();
  expect(html).toContain("shiki-themes dracula nord");
  expect(html).toContain('<span style="--shiki-dark:#81a1c1;--shiki-light:#ff79c6">const </span>');
  expect(html).toContain("plain");
  const browser = await server.environments.client.transformRequest(
    "virtual:vuesho/highlight-options",
  );
  expect(browser?.code).toContain('"themes":{"light":"dracula","dark":"nord"}');
  expect(browser?.code).toContain('"langAlias":{"acme":"ts"}');
  expect(browser?.code).toContain('"tokenizeMaxLineLength":500');
});
