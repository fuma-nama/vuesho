import { expect, test } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { ChangelogIndexView } from "../src/ui";

test("the index view renders the Markdown of an entry's content without a `body` slot", async () => {
  const entry = {
    id: "v1",
    title: "v1",
    date: "2026-11-01T00:00:00.000Z",
    content: "Notes of **v1**.",
  };
  const html = await renderToString(
    createSSRApp(() => h(ChangelogIndexView, { entries: [entry] })),
  );
  expect(html).toContain("Notes of <strong>v1</strong>.");
});
