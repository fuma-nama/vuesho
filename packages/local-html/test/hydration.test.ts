// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { parseHtml, processHtml } from "../src/html";
import LocalHtmlBody from "../src/theme/LocalHtmlBody";
import { toTree } from "../src/tree";

// A page renders on the server and hydrates in the browser from the same tree, received as JSON, without a warning.

// The Markdown elements render their element with `data-component`, without the app that the real ones read.
vi.mock("vuesho/components", async () => {
  const { defineComponent, h } = await import("vue");
  const element = (tag: string) =>
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () =>
          h(tag, { ...attrs, "data-component": "" }, slots.default?.()),
    });
  const tags = ["a", "img", "pre", "table", "h1", "h2", "h3", "h4", "h5", "h6"];
  return Object.fromEntries(tags.map((tag) => [tag, element(tag)]));
});

test("a document hydrates in the browser without a warning", async () => {
  const html = readFileSync(
    path.join(import.meta.dirname, "fixtures/deliverable.html"),
    "utf8",
  ).replace(
    "</main>",
    `<p>before<script>track()</script>after</p>
<details open><summary>More</summary><p>Hidden</p></details>
<ul><li><input type="checkbox" checked disabled> Done</li></ul>
<svg viewBox="0 0 10 10"><a href="#goals"><circle r="1"></circle></a></svg>
<p><a id="top"></a><a href="#top">to the top</a></p>
</main>`,
  );
  const tree = await toTree(processHtml(parseHtml(html)).content, {
    file: () => undefined,
    withBase: (path) => path,
  });
  const app = (received: typeof tree) =>
    createSSRApp({ render: () => h("main", h(LocalHtmlBody, { tree: received })) });
  const root = document.createElement("div");
  root.innerHTML = await renderToString(app(tree));
  const before = root.innerHTML;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  app(JSON.parse(JSON.stringify(tree))).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML).toBe(before);
  expect(root.querySelector("input")!.checked).toBe(true);
  expect(root.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 10 10");
  expect(root.textContent).toContain("beforeafter");
  // The elements of HTML render with the Markdown elements, and an anchor without `href` stays an anchor.
  expect(root.querySelector("h2")!.hasAttribute("data-component")).toBe(true);
  expect(root.querySelector('a[href="#top"]')!.hasAttribute("data-component")).toBe(true);
  expect(root.querySelector("#top")!.attributes).toHaveLength(1);
});
