// The browser half of a hydration test. The page the server rendered (`render.ts`) must hydrate without a warning and
// not render again.
import { afterEach, expect, inject, vi } from "vitest";
import { nextTick, type App } from "vue";
import { createTestApp, type TestSite } from "./app";
import { format, mount, stubBrowser } from "./dom";

/** Stubs the browser APIs that jsdom lacks, and restores the mocks of a test after it. */
export function setupHydration() {
  stubBrowser();
  afterEach(() => {
    vi.restoreAllMocks();
  });
}

interface Hydrated {
  container: HTMLDivElement;
  issues: string[];
}

/**
 * Hydrates the page the server rendered as `name` with the app of `site`, or with the app that a function of its own
 * creates, like one of components without a site, and returns its container. The element that `kept` selects must be
 * the one of the server, which shows that the page was hydrated rather than rendered again, or `null` for a page that
 * the server renders without an element, like a part that renders only in the browser. `issues` keeps collecting
 * what the app warns of until the test ends, for a test that edits the page after it hydrates.
 */
export function hydrate(
  name: string,
  site: TestSite,
  kept?: string | null,
): Promise<Hydrated & Awaited<ReturnType<typeof createTestApp>>>;
export function hydrate<T extends { app: App }>(
  name: string,
  create: () => Promise<T> | T,
  kept?: string | null,
): Promise<Hydrated & T>;
export async function hydrate(
  name: string,
  site: TestSite | (() => Promise<{ app: App }> | { app: App }),
  kept: string | null = "main",
) {
  const { html, warnings, page, error } = inject("rendered")[name]!;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  const issues: string[] = [];
  const record = (...args: unknown[]) => void issues.push(format(args));
  vi.spyOn(console, "warn").mockImplementation(record);
  vi.spyOn(console, "error").mockImplementation(record);

  const created = typeof site === "function" ? await site() : await createTestApp(site, page!);
  const { app } = created;
  app.config.warnHandler = (message) => void issues.push(message);
  app.config.errorHandler = (cause) => void issues.push(format([cause]));
  // The container holds the HTML of the server before the app mounts in it.
  const container = document.createElement("div");
  container.innerHTML = html;
  const element = kept === null ? null : container.querySelector(kept);
  if (kept !== null) expect(element).not.toBeNull();
  mount(app, container);
  // Async components, like the search dialog, hydrate once they have loaded, and the effects of `onMounted` run after a
  // tick.
  await vi.dynamicImportSettled();
  await nextTick();
  expect(issues).toEqual([]);
  if (kept !== null) expect(container.querySelector(kept)).toBe(element);
  return { container, issues, ...created };
}
