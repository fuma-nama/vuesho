// @vitest-environment jsdom
// The chat in each layout that docks it: its button renders on the server and hydrates without a warning, and the
// panel loads on the first open. The server half is `hydration/server-entry.ts`.
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { customSite, entry, layouts } from "./hydration/entry";

setupHydration();

test.each(Object.keys(layouts))(
  "in the %s layout, the button renders on the server, and `Ctrl + /` loads the panel and opens it",
  async (layout) => {
    const { container } = await hydrate(layout, createContentSite(entry));
    const triggers = [...container.querySelectorAll("button")].filter(
      (button) => button.textContent?.trim() === "Ask AI",
    );
    expect(triggers).toHaveLength(1);
    // the panel isn't rendered before it opens
    expect(container.textContent).not.toContain("What do you want to know?");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true }));
    await vi.waitFor(() => expect(container.textContent).toContain("What do you want to know?"));
    // the place of the panel in the layout, which hides it once it closes
    const panel = [...container.querySelectorAll("aside")].find((aside) =>
      aside.textContent?.includes("What do you want to know?"),
    )!;
    expect(panel.classList.contains("invisible")).toBe(false);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.waitFor(() => expect(panel.classList.contains("invisible")).toBe(true));
  },
);

test("the layout props of the site's theme replace the panel of the plugin", async () => {
  const { container } = await hydrate("custom", customSite);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true }));
  await vi.waitFor(() =>
    expect(container.textContent).toContain("Answers come from the Acme docs."),
  );
  const suggestions = [...container.querySelectorAll("button")]
    .map((button) => button.textContent?.trim())
    .filter((text) => text === "How do I deploy?" || text === "Summarize this page");
  expect(suggestions).toEqual(["How do I deploy?"]);
});
