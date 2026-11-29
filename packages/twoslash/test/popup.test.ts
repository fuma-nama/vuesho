// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { Popup, PopupContent, PopupTrigger } from "../src/ui";

// The popup of Fumadocs Twoslash, one per trigger: it hydrates, opens on hover after its delay, and the next popup to
// open closes it.

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const page = () =>
  ["a", "b"].map((name) =>
    h(Popup, null, () => [
      h(PopupTrigger, { "data-name": name }, () => name),
      h(PopupContent, { "data-name": name }, () => h("p", `type of ${name}`)),
    ]),
  );

const hover = (element: Element, type: "pointerenter" | "pointerleave") =>
  element.dispatchEvent(new PointerEvent(type, { pointerType: "mouse" }));

test("each popup opens on hover after its delay, and the next one closes it", async () => {
  const html = await renderToString(createSSRApp({ render: page }));
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  const warn = vi.spyOn(console, "warn");
  createSSRApp({ render: page }).mount(root);
  expect(warn).not.toHaveBeenCalled();

  const [a, b] = [...root.querySelectorAll("button")];
  expect(a!.className).toBe("twoslash-hover");
  expect(a!.id).not.toBe(b!.id);
  expect(a!.getAttribute("aria-expanded")).toBe("false");

  vi.useFakeTimers();
  hover(a!, "pointerenter");
  await nextTick();
  expect(document.querySelector(".fd-twoslash-popover")).toBeNull();
  // Reka UI renders the content after promises settle (unovue/reka-ui#3420), which the async advance flushes.
  await vi.advanceTimersByTimeAsync(200);
  const popup = document.querySelector(".fd-twoslash-popover");
  expect(popup?.textContent).toBe("type of a");
  // The attributes of `PopupContent` reach the popup, as the source spreads its props on it.
  expect(popup?.getAttribute("data-name")).toBe("a");
  expect(a!.getAttribute("aria-expanded")).toBe("true");

  // While one is open, the next opens at once and closes it.
  hover(b!, "pointerenter");
  await nextTick();
  expect(b!.getAttribute("aria-expanded")).toBe("true");
  expect(a!.getAttribute("aria-expanded")).toBe("false");
  expect(warn).not.toHaveBeenCalled();
});
