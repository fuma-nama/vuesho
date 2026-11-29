import { expect, test } from "vitest";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";

test("a dynamic code block has the code themes of `markdown.highlight`, on the server and in the browser", async () => {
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
      // A layout of the site's own, so the dev server compiles the page and the block, not the whole UI.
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
  // Dracula's background, which GitHub's code themes don't have.
  expect(html).toContain("#282a36");
  const browser = await server.environments.client.transformRequest("virtual:vuesho/code-themes");
  expect(browser?.code).toContain('"name":"Dracula Theme"');
});
