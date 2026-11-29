import { expect, test } from "vitest";
import { renderToString } from "vue/server-renderer";
import { createContentApp } from "@vuesho/testing/app";
import { content, entry } from "./hydration/entry";

test("the server renders the frame of the graph without the graph, which the browser loads", async () => {
  const { app } = await createContentApp(entry, content);
  expect(await renderToString(app)).toContain(
    '<div class="relative border h-[600px] [&amp;_canvas]:size-full rounded-xl overflow-hidden bg-fd-background [--node-color:var(--color-purple-300)]"><!----></div>',
  );
});

test("a site without `graphViewPlugin()` fails to render the graph, and names the plugin to add", async () => {
  const { app } = await createContentApp(
    { ...entry, theme: { bodies: entry.theme.bodies } },
    content,
  );
  await expect(renderToString(app)).rejects.toThrow(
    "add `graphViewPlugin()` of `@vuesho/graph-view` to `.plugins()` of the site",
  );
});
