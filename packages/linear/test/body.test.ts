// @vitest-environment jsdom
import type { Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import { parseFragment } from "parse5";
import { expect, test, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import LinearBody from "../src/theme/LinearBody.vue";

const tree = fromParse5(
  parseFragment(
    '<linear-accordions><linear-accordion title="Advanced setup"><p>Collapsed text</p></linear-accordion></linear-accordions>',
  ),
) as Root;

test("the body renders the sections as accordions, which hydrate without a warning", async () => {
  const app = () => createSSRApp({ render: () => h("main", h(LinearBody, { tree })) });
  const html = await renderToString(app());
  const root = document.createElement("div");
  root.innerHTML = html;
  const before = root.innerHTML;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  app().mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML).toBe(before);
  expect(root.querySelector("button")!.textContent).toContain("Advanced setup");
  expect(root.querySelector("[data-accordion-value]")).not.toBeNull();
});
