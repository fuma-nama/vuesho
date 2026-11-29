// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, shallowRef } from "vue";
import { routerKey } from "../../src/app/composables";
import {
  SidebarDrawerContent,
  SidebarProvider,
  SidebarViewport,
  useSidebar,
} from "../../src/ui/components/sidebar/base";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();

test("the drawer hides once its own animation ends, not one of a folder inside it", async () => {
  // A narrow window, where the sidebar is a drawer.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  let sidebar!: ReturnType<typeof useSidebar>;
  const Capture = defineComponent(() => {
    sidebar = useSidebar();
    return () => null;
  });
  const app = createApp({
    render: () =>
      h(SidebarProvider, () => [
        h(Capture),
        h(SidebarDrawerContent, () => h("div", { class: "folder" })),
      ]),
  });
  app.provide(routerKey, { currentRoute: shallowRef({ path: "/docs" }) } as never);
  const { container } = mount(app);
  await nextTick();
  sidebar.setOpen(true);
  await nextTick();
  sidebar.setOpen(false);
  await nextTick();

  const aside = container.querySelector("aside")!;
  container.querySelector(".folder")!.dispatchEvent(new Event("animationend", { bubbles: true }));
  await nextTick();
  expect(aside.classList.contains("invisible")).toBe(false);

  aside.dispatchEvent(new Event("animationend", { bubbles: true }));
  await nextTick();
  expect(aside.classList.contains("invisible")).toBe(true);
});

test("the viewport of the sidebar is a tab stop only when its content overflows it, as in Base UI", async () => {
  const observers: (() => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // jsdom has no layout, so the content is as tall as the viewport until this changes.
  const scrollHeight = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(0);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const app = createApp({ render: () => h(SidebarViewport, () => h("a", { href: "/" }, "Home")) });
  const { container } = mount(app);
  await nextTick();
  const viewport = container.querySelector("[data-reka-scroll-area-viewport]")!;
  expect(viewport.getAttribute("tabindex")).toBe("-1");

  scrollHeight.mockReturnValue(500);
  for (const observer of observers) observer();
  await nextTick();
  expect(viewport.getAttribute("tabindex")).toBe("0");
});
