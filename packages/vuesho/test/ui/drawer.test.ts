// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import * as Drawer from "../../src/ui/primitives/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "../../src/ui/components/ui/popover";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();
// jsdom has neither `CSS` nor `getAnimations()`, which the drawer reads once open and before it unmounts.
vi.stubGlobal("CSS", { supports: () => false });
Element.prototype.getAnimations ??= () => [];

/** Mounts the drawer of the glass layout's shape, with a popover inside, and opens it. */
async function openDrawer() {
  const handle = Drawer.createHandle();
  const app = createApp({
    render: () => [
      h(Drawer.Trigger, { handle, id: "trigger" }, () => "Menu"),
      h(Drawer.Root, { handle, swipeDirection: "right" }, () =>
        h(Drawer.Portal, () => [
          h(Drawer.Backdrop, { id: "backdrop" }),
          h(Drawer.Viewport, { id: "viewport" }, () =>
            h(Drawer.Popup, { id: "popup" }, () =>
              h(Popover, () => [
                h(PopoverTrigger, { class: "language" }, () => "Language"),
                h(PopoverContent, { class: "languages" }, () => "English"),
              ]),
            ),
          ),
        ]),
      ),
    ],
  });
  mount(app);
  await nextTick();
  document.querySelector<HTMLElement>("#trigger")!.click();
  await vi.waitFor(() => expect(document.querySelector("#popup")).not.toBeNull());
}

const frames = () => new Promise((resolve) => setTimeout(resolve, 50));

test("Escape closes a popover open inside the drawer first, then the drawer", async () => {
  await openDrawer();
  document.querySelector<HTMLElement>(".language")!.click();
  const languages = await vi.waitFor(() => {
    const content = document.querySelector<HTMLElement>(".languages");
    expect(content).not.toBeNull();
    return content!;
  });

  languages.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await vi.waitFor(() => expect(document.querySelector(".languages")).toBeNull());
  expect(document.querySelector("#popup")?.hasAttribute("data-open")).toBe(true);

  document
    .querySelector("#popup")!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await nextTick();
  expect(document.querySelector("#popup")?.hasAttribute("data-closed")).toBe(true);
});

function press(down: Element, up: Element, click: Element) {
  down.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  up.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
  click.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
}

test("a press outside closes the drawer, and one that ends in the popup doesn't", async () => {
  await openDrawer();
  const viewport = document.querySelector("#viewport")!;
  const popup = document.querySelector("#popup")!;
  // The click of a press from the viewport to the popup goes to their common ancestor, the viewport.
  press(viewport, popup, viewport);
  await frames();
  expect(popup.hasAttribute("data-open")).toBe(true);

  press(viewport, viewport, viewport);
  await nextTick();
  expect(popup.hasAttribute("data-closed")).toBe(true);
});
