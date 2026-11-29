import { onTestFinished, vi } from "vitest";
import type { App } from "vue";

/**
 * Stubs the browser APIs that the UI calls once mounted and that jsdom lacks. The stubs do nothing, so a test sees what
 * the UI does instead of jsdom's errors for what it doesn't implement, like `scrollTo`.
 */
export function stubBrowser() {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }

  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
  // jsdom runs the inline scripts of the document, like the color mode script, in a window of its own.
  const { jsdom } = globalThis as { jsdom?: { window: { matchMedia: unknown } } };
  if (jsdom) jsdom.window.matchMedia = globalThis.matchMedia;
  vi.stubGlobal("scrollTo", () => {});
  Element.prototype.scrollIntoView ??= () => {};
}

export function format(args: unknown[]): string {
  return args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(" ");
}

/**
 * Mounts an app in a container of the document, a new one or `container`, like one with the HTML of the server, and
 * unmounts it after the test. `unmount()` unmounts it earlier, for a test of what unmounting does.
 */
export function mount(app: App, container = document.createElement("div")) {
  document.body.append(container);
  app.mount(container);
  let mounted = true;
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    app.unmount();
    container.remove();
  };
  onTestFinished(unmount);
  return { container, unmount };
}
