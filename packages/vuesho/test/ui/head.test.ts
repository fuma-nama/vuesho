// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import { createApp, h, nextTick } from "vue";
import type { HeadTag } from "vuesho/config";
import type { ColorModeOptions } from "../../src/site/color-mode";
import { swapHead } from "../../src/app/head";
import type { SiteData } from "../../src/pages/app-data";
import { resolveColorMode } from "../../src/site/color-mode";
import { createColorModeScript, colorModeScriptHash } from "../../src/server/color-mode";
import Root from "../../src/theme/Root.vue";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";

stubBrowser();

// The tests share the document and the storage of jsdom.
afterEach(() => {
  document.head.innerHTML = "";
  for (const element of [document.documentElement, document.body]) {
    for (const name of element.getAttributeNames()) element.removeAttribute(name);
  }
  localStorage.clear();
});

test("swaps the tags of `<head>` of one page for those of another", () => {
  const shared: HeadTag = { tag: "script", content: "window.ran = (window.ran ?? 0) + 1" };
  const first: HeadTag[] = [
    { tag: "html", attrs: { lang: "en", class: "first" } },
    { tag: "title", content: "First" },
    { tag: "meta", attrs: { property: "og:title", content: "First" } },
    { tag: "meta", attrs: { name: "only-first", content: "x" } },
    shared,
  ];
  const second: HeadTag[] = [
    { tag: "html", attrs: { lang: "en" } },
    { tag: "title", content: "Second" },
    { tag: "meta", attrs: { property: "og:title", content: "Second" } },
    { tag: "link", attrs: { rel: "canonical", href: "https://example.com/second" } },
    shared,
  ];
  // The icon link is a tag of the theme, which neither page lists, so the swap must keep it.
  document.head.innerHTML =
    '<link rel="icon" href="/icon.svg"><title>First</title><meta property="og:title" content="First"><meta name="only-first" content="x"><script>window.ran = (window.ran ?? 0) + 1</script>';
  document.documentElement.setAttribute("lang", "en");
  document.documentElement.setAttribute("class", "first");

  swapHead(first, second);
  expect(document.title).toBe("Second");
  expect(document.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
    "Second",
  );
  expect(document.querySelector('meta[name="only-first"]')).toBeNull();
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
    "https://example.com/second",
  );
  // A tag that both pages have stays, so its script doesn't run again.
  expect(document.querySelectorAll("script")).toHaveLength(1);
  expect(document.querySelector('link[rel="icon"]')).not.toBeNull();
  expect(document.documentElement.getAttribute("class")).toBeNull();
  expect(document.documentElement.lang).toBe("en");

  swapHead(second, first);
  expect(document.title).toBe("First");
  expect(document.querySelector('link[rel="canonical"]')).toBeNull();
  expect(document.documentElement.getAttribute("class")).toBe("first");
});

test("the attributes of `html` and `body` that the head didn't set stay, like those of the color mode", () => {
  const blog: HeadTag[] = [
    {
      tag: "html",
      attrs: { class: "blog wide", style: "accent-color: red", "data-section": "blog" },
    },
    { tag: "body", attrs: { class: "blog-body" } },
  ];
  // The color mode script sets these before the head is swapped.
  document.documentElement.className = "dark";
  document.documentElement.style.colorScheme = "dark";
  document.body.className = "reader";

  swapHead([], blog);
  expect(document.documentElement.className).toBe("dark blog wide");
  expect(document.documentElement.style.colorScheme).toBe("dark");
  expect(document.documentElement.style.accentColor).toBe("red");
  expect(document.documentElement.dataset.section).toBe("blog");
  expect(document.body.className).toBe("reader blog-body");

  document.documentElement.classList.replace("dark", "light");
  document.documentElement.style.colorScheme = "light";
  document.documentElement.dataset.section = "changed";
  swapHead(blog, []);
  expect(document.documentElement.className).toBe("light");
  expect(document.documentElement.style.cssText).toBe("color-scheme: light;");
  // Other code changed this attribute after the head set it, so the head doesn't remove it.
  expect(document.documentElement.dataset.section).toBe("changed");
  expect(document.body.className).toBe("reader");
});

test("the color mode applies before the first paint, from the reader's choice or the fixed mode", async () => {
  // The script reads its options from its own attributes, as the browser runs it in the head.
  const run = (options: ColorModeOptions = {}) => {
    const { attrs, content } = createColorModeScript(resolveColorMode(options));
    const element = document.createElement("script");
    for (const [name, value] of Object.entries(attrs!)) element.setAttribute(name, String(value));
    Object.defineProperty(document, "currentScript", { value: element, configurable: true });
    try {
      new Function(content!)();
    } finally {
      Reflect.deleteProperty(document, "currentScript");
    }
  };
  const mode = () => document.documentElement.className;

  localStorage.setItem("vuesho-color-mode", "dark");
  run();
  expect(mode()).toBe("dark");
  run({ default: "light", fixed: true });
  expect(mode()).toBe("light");
  run({ default: "dark", fixed: true });
  expect(mode()).toBe("dark");

  localStorage.removeItem("vuesho-color-mode");
  run({ default: "dark" });
  expect(mode()).toBe("dark");
  // Without a choice, the mode of the system applies, which is `light` in jsdom.
  run({});
  expect(mode()).toBe("light");
  localStorage.setItem("vuesho-color-mode", "dark");
  run({ fixed: true });
  expect(mode()).toBe("light");

  run({ default: "dark", fixed: true });
  expect(document.documentElement.style.colorScheme).toBe("dark");

  // The pick under another key, applied as a `data-*` attribute.
  localStorage.setItem("acme-theme", "dark");
  run({ storageKey: "acme-theme", attribute: "data-theme" });
  expect(document.documentElement.dataset.theme).toBe("dark");
});

test("the inline script of the color mode has the same text, and so the same hash, whatever its options", () => {
  const texts = new Set(
    (
      [
        {},
        { fixed: true },
        { default: "dark", storageKey: "acme", attribute: "data-theme" },
      ] as const
    ).map((options) => createColorModeScript(resolveColorMode(options)).content!),
  );
  expect(texts.size).toBe(1);
  const [text] = texts;
  expect(colorModeScriptHash).toBe(
    `'sha256-${createHash("sha256").update(text!).digest("base64")}'`,
  );
});

test("the hot key of `ui.colorMode` switches between light and dark, unless it is `false`", async () => {
  const after = async (hotKey: string | false, key: string, init: KeyboardEventInit = {}) => {
    const site: SiteData = {
      site: { name: "Vuesho" },
      dir: "ltr",
      layoutProps: {},
      rootProps: {},
      tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
      colorMode: {
        default: "light",
        fixed: false,
        hotKey,
        storageKey: "vuesho-color-mode",
        attribute: "class",
      },
      notFound: "/404",
    };
    const { state, provide } = await createTestState({ site });
    const app = createApp({ render: () => h(Root) });
    provide(app);
    const { unmount } = mount(app);
    const stop = state.colorMode.start();
    try {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, ...init }));
      await nextTick();
      return state.colorMode.preference.value;
    } finally {
      stop();
      unmount();
      localStorage.clear();
    }
  };
  expect(await after("d", "d")).toBe("dark");
  expect(await after("t", "T")).toBe("dark");
  expect(await after("t", "d")).toBe("light");
  // A key pressed with a modifier is a shortcut of the browser, so it switches nothing.
  expect(await after("d", "d", { ctrlKey: true })).toBe("light");
  expect(await after(false, "d")).toBe("light");
});

test("a page with its own color mode applies it, hides nothing the reader stored, and has no hot key", async () => {
  const site: SiteData = {
    site: { name: "Vuesho" },
    dir: "ltr",
    layoutProps: {},
    rootProps: {},
    tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
    colorMode: {
      default: "light",
      fixed: false,
      hotKey: "d",
      storageKey: "vuesho-color-mode",
      attribute: "class",
    },
    notFound: "/404",
  };
  const { state, provide } = await createTestState({ site });
  const plain = state.shown.value!;
  const show = (colorMode?: "dark") =>
    (state.shown.value = { ...plain, page: { ...plain.page, pageData: { colorMode } } });
  const app = createApp({ render: () => h(Root) });
  provide(app);
  mount(app);
  localStorage.setItem("vuesho-color-mode", "light");
  const stop = state.colorMode.start();
  const { preference, fixed } = state.colorMode;
  try {
    expect([preference.value, fixed.value]).toEqual(["light", false]);
    show("dark");
    await nextTick();
    expect([preference.value, fixed.value]).toEqual(["dark", true]);
    expect(document.documentElement.className).toBe("dark");
    // A choice set while the page fixes its color mode is kept for the next page.
    preference.value = "light";
    expect(preference.value).toBe("dark");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "d" }));
    await nextTick();
    expect(preference.value).toBe("dark");
    // The next page has the reader's choice again.
    show();
    await nextTick();
    expect(preference.value).toBe("light");
    expect(document.documentElement.className).toBe("light");
  } finally {
    stop();
  }
});

test("the app reads and keeps the pick under `storageKey`, and applies it as `attribute`", async () => {
  const site: SiteData = {
    site: { name: "Vuesho" },
    dir: "ltr",
    layoutProps: {},
    rootProps: {},
    tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
    colorMode: {
      default: "light",
      fixed: false,
      hotKey: false,
      storageKey: "acme-theme",
      attribute: "data-theme",
    },
    notFound: "/404",
  };
  const { state } = await createTestState({ site });
  localStorage.setItem("acme-theme", "dark");
  const stop = state.colorMode.start();
  try {
    expect(state.colorMode.preference.value).toBe("dark");
    state.colorMode.preference.value = "light";
    expect(localStorage.getItem("acme-theme")).toBe("light");
    expect(localStorage.getItem("vuesho-color-mode")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.className).toBe("");
  } finally {
    stop();
  }
});
