// @vitest-environment jsdom
// Stories render on the server and hydrate in the browser without a warning, then follow the edits of their controls.
// `hydration/server-entry.ts` does the server half.
import { afterEach, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { stubBrowser } from "@vuesho/testing/dom";
import { hydrate as hydratePage, setupHydration } from "@vuesho/testing/hydrate";
import { createStoryApp, type StoryApp } from "./hydration/app";

setupHydration();
afterEach(() => {
  stubBrowser();
});

/**
 * Hydrates what the server rendered as `name`, which must keep its elements and log nothing. The page of a frame renders
 * the story only once the panel sends its arguments, so the server renders no element of it.
 */
const hydrate = (name: StoryApp) =>
  hydratePage(name, () => ({ app: createStoryApp(name) }), name === "page" ? null : ":scope > *");

/** The row of the field `name`, which its label names. */
function rowOf(container: Element, name: string): Element {
  const label = [...container.querySelectorAll("label")].find(
    (item) => item.textContent?.trim() === name,
  );
  expect(label, `a row of ${name}`).toBeDefined();
  return label!.parentElement!.parentElement!;
}

/** The control that the label of the field `name` names: an input, or the button that opens a nested field. */
function controlOf<T extends HTMLElement = HTMLInputElement>(container: Element, name: string): T {
  const label = rowOf(container, name).querySelector("label")!;
  return document.getElementById(label.htmlFor) as T;
}

const buttonOf = (scope: Element, text: string) =>
  [...scope.querySelectorAll("button")].find((button) => button.textContent?.trim() === text)!;

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input"));
}

test("a story hydrates, and its preview renders an edit of a control 100 ms after it", async () => {
  const { container } = await hydrate("panel");
  const notice = () => container.querySelector(".notice")!;
  expect(notice().textContent).toContain("Hello");

  type(controlOf(container, "text"), "World");
  await nextTick();
  // Typing doesn't render the component on every keystroke.
  expect(notice().textContent).toContain("Hello");
  await vi.waitFor(() => expect(notice().textContent).toContain("World"));
});

test("an error of the component shows in the panel, and Reset brings back the arguments of the variant", async () => {
  const { container, issues } = await hydrate("panel");
  type(controlOf(container, "text"), "Changed");
  buttonOf(rowOf(container, "broken"), "true").click();

  const alert = () => container.querySelector('[role="alert"]');
  await vi.waitFor(() => expect(alert()?.textContent).toContain("The notice is broken."));
  expect(alert()!.textContent).toContain("Encountered error when rendering the component.");
  buttonOf(alert()!, "Reset").click();
  await vi.waitFor(() =>
    expect(container.querySelector(".notice")?.textContent).toContain("Hello"),
  );
  expect(alert()).toBeNull();
  expect(issues).toEqual([]);
});

test("an array opens in its own panel, where items are added and removed", async () => {
  const { container } = await hydrate("panel");
  const items = () =>
    [...container.querySelectorAll(".notice .item")].map((item) => item.textContent);
  expect(items()).toEqual(["a"]);

  controlOf<HTMLButtonElement>(container, "items").click();
  await vi.waitFor(() => expect(buttonOf(container, "Add Item")).toBeDefined());
  buttonOf(container, "Add Item").click();
  await nextTick();
  type(controlOf(container, "[1]"), "b");
  await vi.waitFor(() => expect(items()).toEqual(["a", "b"]));

  rowOf(container, "[0]")
    .querySelector<HTMLButtonElement>('button[aria-label="Remove Item"]')!
    .click();
  await vi.waitFor(() => expect(items()).toEqual(["b"]));
});

test("another variant resets the arguments to its own, and its fixed props have no controls", async () => {
  const { container } = await hydrate("panel");
  const trigger = [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Variant"),
  )!;
  trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  const option = await vi.waitFor(() => {
    const found = [...document.querySelectorAll('[role="option"]')].find((item) =>
      item.textContent?.includes("Warning"),
    );
    expect(found).toBeDefined();
    return found as HTMLElement;
  });
  option.focus();
  option.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

  const notice = () => container.querySelector(".notice")!;
  await vi.waitFor(() => expect(notice().textContent).toContain("Careful"));
  expect(notice().getAttribute("data-level")).toBe("warn");
  expect(
    [...container.querySelectorAll("label")].map((label) => label.textContent?.trim()),
  ).not.toContain("level");
});

test("a frame story renders a window around the frame, and sends the arguments to its page when it is ready", async () => {
  // The viewport gets its size at once, so the frame renders.
  class Observer {
    constructor(private readonly callback: () => void) {}
    observe() {
      this.callback();
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  const { container } = await hydrate("frame");
  expect(container.querySelector(".notice")).toBeNull();
  const iframe = await vi.waitFor(() => {
    const found = container.querySelector(".window iframe");
    expect(found).not.toBeNull();
    return found as HTMLIFrameElement;
  });
  expect(iframe.getAttribute("src")).toBe("/story/notice");
  expect(iframe.width).toBe("640");

  const received: unknown[] = [];
  iframe.contentWindow!.addEventListener("message", (e) => void received.push(e.data));
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: "fumadocs-story:ready" },
      source: iframe.contentWindow,
      origin: location.origin,
    }),
  );
  await vi.waitFor(() =>
    expect(received).toContainEqual({
      type: "fumadocs-story:args",
      args: { text: "Framed", "#default": "!" },
    }),
  );
});

test("the page of a frame tells the panel it is ready, and renders the arguments it receives", async () => {
  const post = vi.spyOn(window, "postMessage");
  const { container } = await hydrate("page");
  expect(post).toHaveBeenCalledWith({ type: "fumadocs-story:ready" }, location.origin);
  expect(container.querySelector(".notice")).toBeNull();

  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: "fumadocs-story:args", args: { text: "Sent", "#default": "?" } },
      source: window,
      origin: location.origin,
    }),
  );
  await vi.waitFor(() =>
    expect(container.querySelector(".notice")?.textContent).toContain("Sent?"),
  );
});
