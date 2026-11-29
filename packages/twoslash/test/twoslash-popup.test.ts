// @vitest-environment jsdom
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createSSRApp, nextTick, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { transformerTwoslash } from "../src/transformer";
import { compilePage, importPage } from "@vuesho/testing/pages";

// A page with a code block of Twoslash renders on the server and hydrates without a mismatch. Its popups open on hover
// after a delay, one at a time, and on click.

// A test in jsdom runs as code of the browser, where Vite rewrites `new URL(path, import.meta.url)` into a URL of its
// server, so the fixtures are found through `import.meta.dirname`.
const fixtures = path.join(import.meta.dirname, "fixtures");

const source = [
  "```ts twoslash",
  "/** The number of players */",
  "const players = 2;",
  "const teams = players / 2;",
  "```",
  "",
].join("\n");

const syntax = { highlight: { transformers: [transformerTwoslash()] } };
/** The page compiled for the server or for the browser. */
async function component(ssr: boolean) {
  const compiled = await compilePage({
    source,
    dir: fixtures,
    components: path.join(fixtures, "twoslash-components.ts"),
    options: syntax,
  });
  return (await importPage(compiled, compiled.file, { ssr })).default;
}

let app: App | undefined;
let root: HTMLElement;
beforeAll(async () => {
  const html = await renderToString(createSSRApp(await component(true)));
  root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  app = createSSRApp(await component(false));
  app.mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  warn.mockRestore();
  error.mockRestore();
});
afterAll(() => app?.unmount());
afterEach(() => vi.useRealTimers());

const triggers = () => [...root.querySelectorAll<HTMLButtonElement>("button.twoslash-hover")];
const popups = () => [...document.body.querySelectorAll<HTMLElement>(".fd-twoslash-popover")];
const popup = () => popups().find((element) => element.dataset.state === "open");
/** Dispatches the pointer entering or leaving an element as a browser does, from or to the outside of the code. */
const pointer = (
  target: Element,
  type: "over" | "out" | "enter" | "leave",
  pointerType = "mouse",
) =>
  target.dispatchEvent(
    new PointerEvent(`pointer${type}`, {
      bubbles: type === "over" || type === "out",
      pointerType,
      relatedTarget: document.body,
    }),
  );

test("the server renders the triggers of the popups, without their content", () => {
  expect(triggers().map((button) => button.textContent)).toEqual(["players", "teams", "players"]);
  const [first] = triggers();
  expect(first!.outerHTML).toBe(
    `<button id="${first!.id}" class="twoslash-hover" type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed">players</button>`,
  );
  expect(first!.id).toMatch(/^twoslash-[0-9a-f]{8}-0-0$/);
  expect(popups()).toEqual([]);
  // The text of the code is what a copy gives.
  expect(root.querySelector("code")!.textContent).toBe(
    "/** The number of players */\nconst players = 2;\nconst teams = players / 2;",
  );
});

test("a popup opens on hover after a delay, and closes after the pointer leaves", async () => {
  vi.useFakeTimers();
  const [first] = triggers();
  pointer(first!, "over");
  await nextTick();
  expect(popup()).toBeUndefined();
  // Reka UI renders the content after promises settle (unovue/reka-ui#3420), which the async advance flushes.
  await vi.advanceTimersByTimeAsync(200);
  expect(popup()?.className).toBe("fd-twoslash-popover nd-copy-ignore");
  expect(popup()?.textContent).toContain("const players: 2");
  expect(popup()?.textContent).toContain("The number of players");
  // The trigger and the popup name each other, as those of Reka's popover do.
  expect(first!.getAttribute("aria-expanded")).toBe("true");
  expect(first!.getAttribute("data-state")).toBe("open");
  expect(first!.getAttribute("aria-controls")).toBe(popup()!.id);
  expect(popup()!.getAttribute("aria-labelledby")).toBe(first!.id);

  // The pointer on the popup keeps it open.
  pointer(first!, "out");
  pointer(popup()!, "enter");
  await vi.advanceTimersByTimeAsync(300);
  expect(first!.getAttribute("aria-expanded")).toBe("true");
  pointer(popup()!, "leave");
  await vi.advanceTimersByTimeAsync(100);
  expect(first!.getAttribute("aria-expanded")).toBe("false");
  expect(first!.hasAttribute("aria-controls")).toBe(false);
});

test("one popup is open at a time, and the next opens at once", async () => {
  vi.useFakeTimers();
  const [first, second] = triggers();
  pointer(first!, "over");
  await vi.advanceTimersByTimeAsync(200);
  expect(first!.getAttribute("aria-expanded")).toBe("true");
  pointer(first!, "out");
  pointer(second!, "over");
  await nextTick();
  await nextTick();
  expect(first!.getAttribute("aria-expanded")).toBe("false");
  expect(second!.getAttribute("aria-expanded")).toBe("true");
  expect(popup()?.textContent).toContain("const teams: number");
  pointer(second!, "out");
  await vi.advanceTimersByTimeAsync(100);
  expect(second!.getAttribute("aria-expanded")).toBe("false");
});

test("a touch doesn't open a popup on hover, and a click toggles it", async () => {
  vi.useFakeTimers();
  const [, second] = triggers();
  pointer(second!, "over", "touch");
  await vi.advanceTimersByTimeAsync(500);
  expect(second!.getAttribute("aria-expanded")).toBe("false");
  second!.click();
  await nextTick();
  await nextTick();
  expect(second!.getAttribute("aria-expanded")).toBe("true");
  second!.click();
  await nextTick();
  await nextTick();
  expect(second!.getAttribute("aria-expanded")).toBe("false");
});

test("Escape closes a popup", async () => {
  const [, , third] = triggers();
  third!.click();
  await nextTick();
  await nextTick();
  expect(third!.getAttribute("aria-expanded")).toBe("true");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await nextTick();
  await nextTick();
  expect(third!.getAttribute("aria-expanded")).toBe("false");
});

test("a pointer down outside a popup closes it, and on its trigger the click toggles it", async () => {
  /** Opens a popup, and waits until the popover listens to the pointer outside it. */
  const open = async (trigger: HTMLElement) => {
    trigger.click();
    await nextTick();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  };
  const down = async (target: Element) => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };
  const [first] = triggers();
  await open(first!);
  expect(popup()!.getAttribute("aria-labelledby")).toBe(first!.id);
  await down(document.body);
  expect(first!.getAttribute("aria-expanded")).toBe("false");

  // With the pointer on the trigger, the popup stays open until a click toggles it.
  await open(first!);
  await down(first!);
  expect(first!.getAttribute("aria-expanded")).toBe("true");
  first!.click();
  await nextTick();
  await nextTick();
  expect(first!.getAttribute("aria-expanded")).toBe("false");
});
