// @vitest-environment jsdom
import type { Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import { parseFragment } from "parse5";
import { expect, test, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import ObsidianBody from "../src/theme/ObsidianBody.vue";

// The callouts of a note render on the server and hydrate in the browser from the same tree, without a warning.

const tree = fromParse5(
  parseFragment(
    '<obsidian-callout type="warn"><obsidian-callout-title><p>Title</p></obsidian-callout-title><obsidian-callout-body><p>Body</p></obsidian-callout-body></obsidian-callout><obsidian-callout type="note">No icon</obsidian-callout>',
  ),
) as Root;

test("the body renders the callouts, which hydrate without a warning, with the classes of Fumadocs", async () => {
  const app = () => createSSRApp({ render: () => h("main", h(ObsidianBody, { tree })) });
  const html = await renderToString(app());
  const root = document.createElement("div");
  root.innerHTML = html;
  const before = root.innerHTML;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  app().mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML).toBe(before);
  const [warning, note] = root.querySelectorAll("main > div");
  // `warn` is a warning, with its icon. A type that Fumadocs has no icon for gets none, and the color of muted text.
  expect(warning!.getAttribute("style")).toBe(
    "--callout-color:var(--color-fd-warning, var(--color-fd-muted));",
  );
  expect(warning!.querySelector("svg")).not.toBeNull();
  expect(note!.querySelector("svg")).toBeNull();
  expect(warning!.className).toBe(
    "flex gap-2 my-4 rounded-xl border bg-fd-card p-3 ps-1 text-sm text-fd-card-foreground shadow-md",
  );
  expect(warning!.querySelector(".font-medium")!.innerHTML).toContain("<p>Title</p>");
});
