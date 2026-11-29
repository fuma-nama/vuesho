// @vitest-environment jsdom
// The pages of a blog render on the server in the home layout, with the theme of the plugin, and hydrate in the
// browser without a warning. `hydration/server-entry.ts` does the server half.
import { expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { entry } from "./hydration/entry";

setupHydration();

const linksOf = (container: Element) =>
  [...container.querySelectorAll("a")].map((link) => [
    link.getAttribute("href"),
    link.textContent?.trim(),
  ]);

test("a post has its header, its content, the newer post and a panel that shares it", async () => {
  const { container } = await hydrate("post", createContentSite(entry), "#nd-home-layout");
  expect(container.querySelector("h1")?.textContent).toBe("old");
  expect(container.querySelector("article")?.innerHTML).toContain("<p>Welcome.</p>");
  expect(container.querySelector("time")?.textContent).toBe("Thu Jan 01 2026");
  expect(linksOf(container)).toEqual(
    expect.arrayContaining([
      ["/blog", "Back to Home"],
      ["https://fuma-nama.dev", "Fuma NamaMaintainer"],
      ["/blog/tags/news", "News"],
      ["/blog/new", "Newer postnew"],
    ]),
  );
  // An author without a link shows by name.
  expect(container.textContent).toContain("guest");
  expect(container.textContent).not.toContain("Older post");

  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, share: undefined, clipboard: { writeText } });
  const share = [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Share"),
  )!;
  share.click();
  await vi.waitFor(() => expect(share.textContent).toContain("Copied"));
  expect(writeText).toHaveBeenCalledWith(location.href);

  const toc = [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Table of Contents"),
  )!;
  expect(toc.getAttribute("aria-expanded")).toBe("false");
  toc.click();
  await nextTick();
  expect(toc.getAttribute("aria-expanded")).toBe("true");
  // The title of the heading keeps its inline code.
  await vi.waitFor(() =>
    expect(linksOf(container)).toEqual(expect.arrayContaining([["#intro", "Intro v2"]])),
  );
  expect(container.querySelector('a[href="#intro"] code')?.textContent).toBe("v2");
  vi.unstubAllGlobals();
});

test("the index lists the posts as cards, with the link to the tags page", async () => {
  const { container } = await hydrate("index", createContentSite(entry), "#nd-home-layout");
  expect(container.querySelector("h1")?.textContent).toBe("Blog");
  expect(linksOf(container)).toEqual(
    expect.arrayContaining([
      ["/blog/tags", "All Tags"],
      ["/blog/new", "newSun Feb 01 2026"],
      ["/blog/old", "oldThu Jan 01 2026"],
    ]),
  );
  expect(container.querySelector('img[src="/cover.png"]')?.getAttribute("loading")).toBe("lazy");
});

test("the tags page counts the posts of each tag, and the page of a tag lists them", async () => {
  const tags = await hydrate("tags", createContentSite(entry), "#nd-home-layout");
  expect(tags.container.textContent).toContain("1 tags in total.");
  expect(linksOf(tags.container)).toEqual(expect.arrayContaining([["/blog/tags/news", "News2"]]));
  const tag = await hydrate("tag", createContentSite(entry), "#nd-home-layout");
  expect(tag.container.querySelector("h1")?.textContent?.trim()).toBe('Tag "News"');
  expect(tag.container.textContent).toContain("2 matching blog posts.");
});
