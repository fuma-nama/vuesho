// @vitest-environment jsdom
// The page of a changelog renders on the server in the home layout, with the content of its entries, and hydrates in
// the browser without a warning. `hydration/server-entry.ts` does the server half.
import { expect, onTestFinished, test, vi } from "vitest";
import { nextTick } from "vue";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { entry, releasesSite } from "./hydration/entry";

setupHydration();

const notes = (container: Element) =>
  [...container.querySelectorAll(".notes")].map((note) => note.textContent);
const buttonOf = (container: Element, text: string) =>
  [...container.querySelectorAll("button")].find((button) => button.textContent?.trim() === text)!;

test("the changelog shows the content of its newest entries, filters them, and loads more", async () => {
  // The date range picker opens on the month of today.
  vi.setSystemTime(new Date("2026-08-15T00:00:00.000Z"));
  onTestFinished(() => void vi.useRealTimers());
  const { container } = await hydrate("changelog", createContentSite(entry), "#nd-home-layout");
  expect(container.querySelector("h1")?.textContent?.trim()).toBe("Changelog");
  // The first page of the timeline, newest first, grouped by month.
  expect(notes(container)).toEqual(Array.from({ length: 10 }, (_, i) => `Notes of v${11 - i}.`));
  expect(container.querySelector("section h2")?.textContent?.trim()).toBe("August 2026");

  buttonOf(container, "Load more").click();
  await vi.waitFor(() => expect(notes(container)).toHaveLength(12));

  buttonOf(container, "@vuesho/blog").click();
  await nextTick();
  expect(notes(container)).toEqual([
    "Notes of v11.",
    "Notes of v9.",
    "Notes of v7.",
    "Notes of v5.",
    "Notes of v3.",
    "Notes of v1.",
  ]);
  // The entries shown again load their content anew, and the list keeps the entries that "Load more" added.
  buttonOf(container, "Clear Filters").click();
  await vi.waitFor(() => expect(notes(container)).toHaveLength(12));

  // The date range picker filters the entries by the days between the two days picked.
  buttonOf(container, "All time").click();
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"] h2')).not.toBeNull());
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.querySelector("h2")?.textContent).toBe("August 2026");
  expect(dialog.getAttribute("aria-labelledby")).toBe(dialog.querySelector("h2")!.id);
  buttonOf(dialog, "9").click();
  await vi.waitFor(() => expect(notes(container)).toEqual(["Notes of v11."]));
  expect(dialog.querySelector("p")?.textContent?.trim()).toBe("Select end date");
  dialog.querySelector<HTMLElement>('[aria-label="Previous month"]')!.click();
  await nextTick();
  buttonOf(dialog, "20").click();
  await vi.waitFor(() => expect(notes(container)).toEqual(["Notes of v11.", "Notes of v10."]));
  expect(buttonOf(container, "Jul 20, 2026 – Aug 9, 2026")).toBeDefined();
});

test("the timeline of Fumadocs groups releases by month, with their versions and the links to other pages", async () => {
  const { container } = await hydrate("releases", releasesSite);
  expect([...container.querySelectorAll("section h2")].map((h2) => h2.textContent?.trim())).toEqual(
    ["November 2026", "October 2026"],
  );
  expect([...container.querySelectorAll("li .prose p")].map((p) => p.textContent)).toEqual([
    "Notes of 1.1.0",
    "",
    "Notes of 1.0.0",
  ]);
  // An image of the notes is a plain `img`, as the source renders it, not the image of the components module.
  expect(container.querySelector("#vuesho\\@1\\.1\\.0 .prose")?.innerHTML).toContain(
    '<img src="https://user-images.example.com/screenshot.png" alt="Screenshot">',
  );
  // A version that is the title of its release isn't repeated.
  expect(container.querySelector("#vuesho\\@1\\.1\\.0 span.font-mono")).toBeNull();
  expect(container.querySelector("#v1 span.font-mono")?.textContent?.trim()).toBe("vuesho@1.0.0");
  expect(container.querySelector("#vuesho\\@1\\.1\\.0 h3 a")?.getAttribute("href")).toBe(
    "https://github.com/acme/repo/releases/tag/vuesho@1.1.0",
  );
  expect(
    [...container.querySelectorAll("nav a")].map((link) => [
      link.getAttribute("href"),
      link.textContent?.trim(),
    ]),
  ).toEqual([
    ["/changelog", "Newer"],
    ["/changelog/3", "Older"],
  ]);
});
