// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import { AnchorProvider, TOCItem } from "../../src/ui/toc";
import { TOCProvider } from "../../src/ui/components/toc";
import * as Block from "../../src/ui/components/toc/block";
import * as Clerk from "../../src/ui/components/toc/clerk";
import * as Default from "../../src/ui/components/toc/default";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();

// The table of contents follows the headings in view. `AnchorProvider` creates its observer in a `computed`, which
// must not track the state of the observer: the first change of the active items would replace the observer, and the
// new one would have none.

test("a clicked item of the table of contents becomes active", async () => {
  const toc = [
    { title: "Intro", url: "#intro", depth: 2 },
    { title: "Usage", url: "#usage", depth: 2 },
  ];
  const app = createApp({
    render: () => [
      h("h2", { id: "intro" }, "Intro"),
      h("h2", { id: "usage" }, "Usage"),
      h(AnchorProvider, { toc }, () =>
        toc.map((item) => h(TOCItem, { href: item.url }, () => item.title)),
      ),
    ],
  });
  const { container } = mount(app);
  const items = [...container.querySelectorAll("a")];
  const active = () => items.map((item) => item.dataset.active);
  expect(active()).toEqual(["false", "false"]);

  items[1]!.click();
  await nextTick();
  expect(active()).toEqual(["false", "true"]);
});

// Above the first heading, like at the top of a page with a long introduction, no heading is active, and each style
// clears the highlight of its track instead of keeping the last one.
test.each([
  { name: "default", style: Default, track: "svg" },
  { name: "clerk", style: Clerk, track: "svg" },
  { name: "block", style: Block, track: "div" },
])("the $name TOC clears its highlight when no heading is active", async ({ style, track }) => {
  let intersect: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
  let resize = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof intersect) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  // jsdom has no layout, and the tracks skip a measure of a hidden list.
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  const toc = [{ title: "Intro", url: "#intro", depth: 2 }];
  const app = createApp({
    render: () => [
      h("h2", { id: "intro" }, "Intro"),
      h(TOCProvider, { toc }, () =>
        // The thumb of the default style measures an SVG path, which jsdom can't.
        h(style.TOCItems, { thumbBox: false }, () => toc.map((item) => h(style.TOCItem, { item }))),
      ),
    ],
  });
  const { container } = mount(app);
  await nextTick();
  const heading = container.querySelector("h2")!;
  const highlight = () =>
    container.querySelector<HTMLElement>(`[class*="clip-path"]:is(${track})`)!.style.clipPath;

  intersect([{ target: heading, intersectionRatio: 1, rootBounds: null }]);
  resize();
  await nextTick();
  expect(container.querySelector("a")!.dataset.active).toBe("true");
  expect(highlight()).not.toBe("");

  intersect([{ target: heading, intersectionRatio: 0, rootBounds: null }]);
  await nextTick();
  expect(container.querySelector("a")!.dataset.active).toBe("false");
  expect(highlight()).toBe("");
});
