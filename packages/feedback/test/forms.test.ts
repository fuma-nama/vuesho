// @vitest-environment jsdom
// The text form opens on a selection that starts in a block of its content, with the Highlight API stubbed. Both forms send their feedback
// and keep the last one in `localStorage`.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createApp, h, nextTick, shallowRef, type Component } from "vue";
import { mount as mountApp, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import translationKeys from "../src/.translations/keys.json";
import FeedbackSlot from "../src/theme/FeedbackSlot.vue";
import { Feedback, FeedbackText } from "../src/ui";

const highlights = new Map<string, { ranges: Range[] }>();
let provide: Awaited<ReturnType<typeof createTestState>>["provide"];

beforeEach(async () => {
  stubBrowser();
  ({ provide } = await createTestState({ url: "/docs/install" }));
  vi.stubGlobal(
    "Highlight",
    class {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    },
  );
  vi.stubGlobal("CSS", { highlights });
  // jsdom doesn't lay out anything, so a range gets a fixed box.
  Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 40, 16);
  Range.prototype.getClientRects = () => [] as never;
  document.body.innerHTML = `<p id="outer" data-block="feedback">Outside of the content.</p>`;
});

afterEach(() => {
  highlights.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The content that `FeedbackText` wraps. */
const article = `<p id="first" data-block="feedback">The first <strong>block</strong>.</p>
  <p id="second" data-block="feedback">The second block.</p>
  <p>Not a block.</p>
  <p><span id="third" data-block="feedback">An inline block</span>, then <span id="fourth" data-block="feedback">another</span>.</p>`;

function mount(
  component: Component,
  props: Record<string, unknown>,
  translations: Record<string, string> = {},
) {
  const app = createApp({
    render: () => h(component, props, () => h("article", { innerHTML: article })),
  });
  provide(app);
  // The key of the translations that `useTranslations()` of the UI reads.
  app.provide(Symbol.for("fd-translations"), shallowRef(translations));
  // The app mounts in `#app`, after the paragraph outside of the content.
  return mountApp(app, Object.assign(document.createElement("div"), { id: "app" }));
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const popup = () => document.querySelector<HTMLElement>("#app > div:not(.prose-no-margin)");

async function select(start: Node, from: number, end: Node, to: number) {
  const range = document.createRange();
  range.setStart(start, from);
  range.setEnd(end, to);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await frame();
  await nextTick();
}

const text = (id: string) => document.getElementById(id)!.firstChild!;

describe("text feedback", () => {
  test("a selection on one line that starts in a block of the content shows the tooltip", async () => {
    mount(FeedbackText, { action: "/api/feedback/text" });
    expect(document.querySelector("#app > div")!.className).toBe(
      "prose-no-margin [&_::highlight(fd-feedback-text)]:bg-fd-primary [&_::highlight(fd-feedback-text)]:text-fd-primary-foreground",
    );
    await select(text("first"), 4, text("first"), 9);
    expect(popup()?.textContent).toContain("Feedback");
    expect(popup()?.className).toContain("select-none");

    // A selection that ends in an element inside the block counts.
    await select(text("first"), 0, document.querySelector("strong")!.firstChild!, 5);
    expect(popup()).not.toBeNull();
    // As in Fumapress, the block is the one the selection starts in.
    await select(text("third"), 3, text("fourth"), 3);
    expect(popup()).not.toBeNull();

    // A selection across paragraphs, outside a block or outside the content shows nothing.
    await select(text("first"), 4, text("second"), 3);
    expect(popup()).toBeNull();
    const notBlock = document.querySelector("article > p:not([id])")!.firstChild!;
    await select(notBlock, 0, notBlock, 7);
    expect(popup()).toBeNull();
    await select(text("outer"), 0, text("outer"), 7);
    expect(popup()).toBeNull();
  });

  test("the expanded form highlights the selection, and Escape or a click outside closes it", async () => {
    mount(FeedbackText, { action: "/api/feedback/text" });
    await select(text("second"), 4, text("second"), 10);
    // Pressing in a block keeps the tooltip, since that is where the reader selects.
    document.getElementById("first")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(popup()).not.toBeNull();

    popup()!.querySelector("button")!.click();
    await nextTick();
    expect(highlights.get("fd-feedback-text")?.ranges[0]?.toString()).toBe("second");
    expect(popup()!.className).toContain("w-[300px]");
    expect(document.activeElement).toBe(popup()!.querySelector("textarea"));

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(popup()).toBeNull();
    expect(highlights.has("fd-feedback-text")).toBe(false);

    await select(text("second"), 4, text("second"), 10);
    popup()!.querySelector("button")!.click();
    await nextTick();
    // Pressing in the popup keeps it open, and pressing outside closes it.
    popup()!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(popup()).not.toBeNull();
    document.getElementById("first")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(popup()).toBeNull();
  });

  test("a submit posts to the route, and the storage keeps the answer for the block", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ githubUrl: "https://github.com/c" }));
    mount(FeedbackText, { action: "/api/feedback/text" });
    await select(text("second"), 4, text("second"), 10);
    popup()!.querySelector("button")!.click();
    await nextTick();
    const textarea = popup()!.querySelector("textarea")!;
    textarea.value = "A typo.";
    textarea.dispatchEvent(new Event("input"));
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await vi.waitFor(() => expect(popup()?.textContent).toContain("Thank you for your feedback!"));

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/feedback/text");
    const sent = {
      blockId: "second",
      blockBody: "second",
      url: location.href,
      message: "A typo.",
    };
    expect(JSON.parse(String(init!.body))).toEqual(sent);
    expect(popup()!.querySelector("a")?.getAttribute("href")).toBe("https://github.com/c");
    expect(JSON.parse(localStorage.getItem("docs-feedback-/docs/install-second")!)).toEqual({
      response: { githubUrl: "https://github.com/c" },
      ...sent,
    });
  });
});

describe("page feedback", () => {
  test("a function of the browser receives the opinion and the message", async () => {
    const action = vi.fn(async () => ({}));
    mount(Feedback, { action });
    const form = () => document.querySelector("#app form");
    expect(form()).toBeNull();

    const [good, bad] = document.querySelectorAll<HTMLButtonElement>("#app button");
    bad!.click();
    await vi.waitFor(() => expect(form()).not.toBeNull());
    expect(good!.className).toContain("text-fd-muted-foreground");
    expect(bad!.className).toContain("bg-fd-accent");
    const textarea = form()!.querySelector("textarea")!;
    expect(document.activeElement).toBe(textarea);
    textarea.value = "Missing a step.";
    textarea.dispatchEvent(new Event("input"));
    form()!.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() =>
      expect(document.querySelector("#app")!.textContent).toContain("Thank you for your feedback!"),
    );
    expect(action).toHaveBeenCalledWith({
      url: location.href,
      opinion: "bad",
      message: "Missing a step.",
    });
    // The buttons stay disabled until the reader submits again.
    expect(bad!.disabled).toBe(true);
  });

  test("the last submission of the page comes back from the storage, and Submit Again reopens the form", async () => {
    localStorage.setItem(
      "docs-feedback-/docs/install",
      JSON.stringify({ opinion: "good", url: location.href, message: "Nice.", response: {} }),
    );
    mount(Feedback, { action: "/api/feedback/page" });
    await vi.waitFor(() =>
      expect(document.querySelector("#app")!.textContent).toContain("Thank you for your feedback!"),
    );
    const again = [...document.querySelectorAll<HTMLButtonElement>("#app button")].find((button) =>
      button.textContent?.includes("Submit Again"),
    )!;
    again.click();
    await vi.waitFor(() => expect(document.querySelector("#app form")).not.toBeNull());
    expect(localStorage.getItem("docs-feedback-/docs/install")).toBeNull();
  });

  test("a stored value of another shape is ignored", async () => {
    localStorage.setItem("docs-feedback-/docs/install", JSON.stringify({ opinion: "good" }));
    mount(Feedback, { action: "/api/feedback/page" });
    await nextTick();
    expect(document.querySelector("#app")!.textContent).not.toContain("Thank you");
  });
});

test("the page feedback of the theme shows the last submission of the page it is on, not of the page before", async () => {
  localStorage.setItem(
    "docs-feedback-/docs/install",
    JSON.stringify({ opinion: "good", url: location.href, message: "Nice.", response: {} }),
  );
  const pageOf = (url: string) => ({
    url,
    kind: "content" as const,
    params: {},
    data: {},
    pageData: { title: url, feedback: { page: "/api/feedback/page" } },
    toc: [],
  });
  const state = await createTestState({
    url: "/docs/install",
    pages: [pageOf("/docs/install"), pageOf("/docs/other")],
  });
  const app = createApp({ render: () => h(FeedbackSlot) });
  state.provide(app);
  app.provide(Symbol.for("fd-translations"), shallowRef({}));
  mountApp(app, Object.assign(document.createElement("div"), { id: "app" }));
  const text = () => document.querySelector("#app")!.textContent;
  await vi.waitFor(() => expect(text()).toContain("Thank you for your feedback!"));
  await state.router.push("/docs/other");
  await vi.waitFor(() => expect(text()).not.toContain("Thank you for your feedback!"));
});

test("the texts of the forms are the keys of their translations", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ githubUrl: "https://github.com" }),
  );
  // Collects every text the forms read. Each text renders as its key.
  const read = new Set<string>();
  const translations = new Proxy({} as Record<string, string>, {
    // Only the texts count, not the flags Vue reads on an object, like `__v_isRef`.
    get: (_, key) =>
      typeof key === "string" && !key.startsWith("__v") ? (read.add(key), `«${key}»`) : undefined,
  });
  const submit = async (form: Element) => {
    form.querySelector("textarea")!.value = "Text.";
    form.querySelector("textarea")!.dispatchEvent(new Event("input"));
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector("#app a")).not.toBeNull());
  };

  const page = mount(Feedback, { action: "/api/feedback/page" }, translations);
  document.querySelector<HTMLButtonElement>("#app button")!.click();
  await vi.waitFor(() => expect(document.querySelector("#app form")).not.toBeNull());
  await submit(document.querySelector("#app form")!);
  page.unmount();

  mount(FeedbackText, { action: "/api/feedback/text" }, translations);
  await select(text("first"), 4, text("first"), 9);
  popup()!.querySelector("button")!.click();
  await nextTick();
  await submit(popup()!.querySelector("form")!);

  expect([...read].sort()).toEqual([...translationKeys].sort());
});
