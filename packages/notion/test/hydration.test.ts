// @vitest-environment jsdom
// The renderer of Notion renders on the server and hydrates in the browser without a warning, with what the server sent
// for the page. `hydration/server-entry.ts` does the server half.
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { custom, entry } from "./hydration/entry";

setupHydration();

test("a page of Notion renders its blocks on the server and hydrates", async () => {
  const { container } = await hydrate("page", createContentSite(entry));
  const body = container.querySelector("[data-notion-renderer]")!;
  expect(body).not.toBeNull();

  // A heading has its anchor, the id of its block.
  const heading = body.querySelector("h2#aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")!;
  expect(heading.textContent).toContain("Overview");
  // The link to a page of the site is a link of the app, and the other one leads away.
  const links = [...body.querySelectorAll("p[data-notion-block=paragraph] a")];
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/guide/install",
    "https://vuejs.org",
  ]);
  expect(body.querySelector("strong a, a strong")?.textContent).toBe("Vue");
  // Consecutive list items are one list.
  expect(body.querySelectorAll("ul[data-notion-list=bulleted] > li")).toHaveLength(2);
  // The server highlights the code, which renders in the code block of the UI.
  const code = body.querySelector("figure[data-notion-block=code]")!;
  expect(code.querySelector("figcaption")?.textContent).toBe("answer.ts");
  expect(code.querySelector("code span.line")).not.toBeNull();
  // The attributes of the highlighted `<pre>` are on the `<code>` in the frame of the UI.
  expect(code.querySelector("pre > code.shiki")).not.toBeNull();
  // The site serves the image.
  expect(body.querySelector("figure[data-notion-block=image] img")?.getAttribute("src")).toBe(
    "/notion-files/22222222222242228222222222222222/66666666666646668666666666666666/image.png",
  );
  expect(body.querySelectorAll("table[data-notion-block=table] tr")).toHaveLength(2);
  expect(body.querySelector("[data-notion-block=callout]")?.textContent).toContain("Careful");
  // The table of contents block lists the headings.
  expect(
    [...body.querySelectorAll("nav[data-notion-block=table-of-contents] a")].map(
      (link) => link.textContent,
    ),
  ).toEqual(["Overview", "Details"]);
  // The link to a page of the site has the title of the page.
  expect(body.querySelector("[data-notion-link-kind=page]")?.textContent).toContain("Install");

  // The toggle opens in the browser.
  const toggle = body.querySelector("[data-notion-block=toggle]")!;
  expect(toggle.textContent).not.toContain("Hidden text");
  (toggle.querySelector("button") as HTMLButtonElement).click();
  await vi.waitFor(() => expect(toggle.textContent).toContain("Hidden text"));
  // Meeting notes show the dates of their event as the server formatted them in the language of the page.
  expect(body.querySelector("[data-notion-block=meeting-notes] time")?.textContent).toBe(
    new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date("2026-07-01T09:00:00.000Z"),
    ),
  );
  // The panel of a tab is in the HTML.
  expect(body.querySelector("[data-notion-block=tabs]")?.textContent).toContain("npm i vuesho");
});

test("a component of `components` of `NotionBody` replaces the component of its blocks", async () => {
  const { container } = await hydrate("custom", createContentSite(custom));
  const body = container.querySelector("[data-notion-renderer]")!;
  expect(body.querySelector("[data-notion-block=callout]")).toBeNull();
  expect([...body.querySelectorAll("aside.own-callout")].map((aside) => aside.textContent)).toEqual(
    ["Careful"],
  );
});
