// @vitest-environment jsdom
// The renderer of Sanity renders on the server and hydrates in the browser without a warning, with what the server sent
// for the page. `hydration/server-entry.ts` does the server half.
import { expect, test } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { custom, entry } from "./hydration/entry";

setupHydration();

test("a page of Sanity renders its Portable Text on the server and hydrates", async () => {
  const { container } = await hydrate("page", createContentSite(entry));
  const main = container.querySelector("main")!;
  expect(main.querySelector("h2#h-overview")?.textContent).toContain("Overview");
  // The reference to a document of the site and the link of the text are links, and a reference to no page is text.
  expect([...main.querySelectorAll("p a")].map((link) => link.getAttribute("href"))).toEqual([
    "/install",
    "https://vuejs.org",
  ]);
  expect(main.querySelector("p")?.textContent).toContain("the install guide, a draft, Vue");
  expect(main.querySelectorAll("ul > li")).toHaveLength(2);
  expect(main.querySelector("figure code span.line")).not.toBeNull();
  expect(main.querySelector("img")?.getAttribute("src")).toBe(
    "https://cdn.sanity.io/images/abc123/production/Tb9Ew8CXIwaY6R1kjMvI0uRR-800x600.png",
  );
  expect(main.textContent).toContain("Careful");
  expect(main.textContent).toContain("theme.ts");
  // The tabs of the UI render with the first one selected.
  const tabs = [...main.querySelectorAll("[role=tab]")];
  expect(tabs.map((tab) => tab.textContent)).toEqual(["npm", "pnpm"]);
  expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
  expect(main.textContent).toContain("npm i vuesho");
});

test("a component of `components` of `SanityBody` replaces the component of its type", async () => {
  const { container } = await hydrate("custom", createContentSite(custom));
  expect(container.textContent).not.toContain("It is hot.");
  expect(
    [...container.querySelectorAll("aside.own-callout")].map((aside) => aside.outerHTML),
  ).toEqual(['<aside class="own-callout" data-key="callout-1">Own callout</aside>']);
});
