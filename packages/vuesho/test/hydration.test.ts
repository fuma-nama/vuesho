// @vitest-environment jsdom
// Every layout renders on the server and hydrates in the browser without a warning. A mismatch makes Vue throw away
// the DOM of the server, so a warning is a bug of the port. The server half is `hydration/server-entry.ts`, and
// `ui/render.ts` explains why it runs apart from this file.
import { expect, inject, test } from "vitest";
import { nextTick } from "vue";
import { PAGE_URL, chatOpen, filled, siteOf, type CaseName } from "./ui/layouts";
import { hydrate as hydrateApp, setupHydration } from "@vuesho/testing/hydrate";
import type { ServerRender } from "@vuesho/testing/render";
import { plainApp } from "./hydration/plain";

setupHydration();
// The pages the server rendered, by the name of their case.
const rendered = inject("rendered") as Record<CaseName | "view", ServerRender>;
const layouts = ["docs", "notebook", "glass", "spacious"] as const;

/** Hydrates the page of a case. Hydration keeps the elements of the server instead of rendering them again. */
const hydrate = (name: CaseName) => hydrateApp(name, siteOf(name), "h1");

test.each(layouts)(
  "the theme of the %s layout renders the page on the server and hydrates without a warning",
  async (name) => {
    const { html, warnings, error, modules } = rendered[name];
    expect(error).toBeUndefined();
    expect(warnings).toEqual([]);
    expect(html).toContain("Change the colors of the site.");
    expect(html).toContain("Dark mode");
    expect(html.split("The <code>accent</code> color").length - 1).toBe(2);
    // The glass layout has a table of contents of its own without numbers, as in Fumadocs UI.
    if (name !== "glass") expect(html).toMatch(/>\s*7\s*<\/(text|span)>/);
    expect(html).toContain(
      '<span class="fd-page-tree-item-name"><!--[-->Install<span data-status="new">new</span><!--]--></span>',
    );
    expect(html).toContain("<span>📦</span>");
    expect(html).toMatch(/<span><svg[^>]*lucide-languages/);
    expect(html).toContain('href="https://github.com/fuma-nama/vuesho"');
    expect(html).not.toContain("applyColorMode");
    expect(html).toContain("Copy Markdown");
    expect(html).toMatch(/Open(<!--]-->)?<svg[^>]*lucide-chevron-down/);
    expect(html).not.toContain("Edit on GitHub");

    // The theme imports only its own layout, which renders the component the docs family shares, so the server renders
    // no other one.
    const wrappers = modules.filter((id) => id.startsWith("src/theme/layouts/"));
    expect(wrappers).toEqual(["src/theme/layouts/DocsFamilyLayout.vue"]);
    expect(modules.some((id) => id.startsWith(`src/ui/layouts/${name}/`))).toBe(true);
    for (const other of layouts.filter((each) => each !== name)) {
      expect(modules.some((id) => id.startsWith(`src/ui/layouts/${other}/`))).toBe(false);
    }

    await hydrate(name);
  },
);

test("an app of components without a site hydrates what the server rendered of it", async () => {
  const { container } = await hydrateApp("plain", plainApp);
  expect(container.querySelector("main")?.hasAttribute("data-mounted")).toBe(true);
});

test("a view of the theme wraps a layout with options over the config's", async () => {
  const { html, warnings, error } = rendered.theme;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain('id="nd-notebook-layout"');
  expect(html).not.toContain('id="nd-docs-layout"');
  expect(html).toContain("Change the colors of the site.");
  expect(html).toContain("From the theme");
  expect(html).toContain('href="https://github.com/fuma-nama/vuesho"');

  await hydrate("theme");
});

test("the home layout renders on the server and hydrates without a warning", async () => {
  const { html, warnings, error } = rendered.home;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain("<h1>Vuesho</h1>");
  expect(html).toContain("Blog");

  await hydrate("home");
});

test("the home layout renders a content page without a sidebar", async () => {
  const { html, warnings, error } = rendered.homePage;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain('href="https://github.com/fuma-nama/vuesho"');
  expect(html).toContain('<h1 class="text-[1.75em] font-semibold">Theme</h1>');
  expect(html).toContain("Change the colors of the site.");
  expect(html).toContain("<p>Pick a color.</p>");
  expect(html).not.toContain("fd-page-tree-item-name");

  await hydrate("homePage");
});

test("a navigation from a view shows the content page in its layout at once", async () => {
  const { html, warnings, error } = rendered.view;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  const { container, router } = await hydrateApp("view", siteOf("spacious"), "h1");
  expect(container.querySelector("h1")?.textContent).toBe("Vuesho");
  // The home layout of the view takes only the base options, so the tabs of the docs layouts don't fall through as an
  // attribute.
  expect(html).not.toContain("tabs=");
  expect(container.querySelector("[tabs]")).toBeNull();

  await router.push(PAGE_URL);
  await nextTick();
  expect(container.querySelector("h1")?.textContent).toBe("Theme");
  expect(container.innerHTML).toContain("Change the colors of the site.");
  expect(container.innerHTML).toContain("Tab of the config");
});

test("the components of `slots` of the theme render in the slots of the root and of the layout", async () => {
  const { html, warnings, error } = rendered.slots;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  const order = (text: string) => html.indexOf(text);
  for (const text of [
    "Top of the site",
    "Banner of the theme",
    "Above the table of contents",
    "First action",
    "Second action",
  ]) {
    expect(html).toContain(text);
  }
  expect(order("Top of the site")).toBeLessThan(order("Change the colors of the site."));
  expect(order("First action")).toBeLessThan(order("Second action"));
  expect(html).toContain("Was this page helpful?");

  const { container } = await hydrate("slots");
  expect(container.querySelector("form[data-feedback]")).not.toBeNull();
});

test("a layout of `layouts` fills the same slots with templates, after the components of the theme", async () => {
  const { html, warnings, error } = rendered.templates;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain("Banner of the layout");
  expect(html.indexOf("Action of the theme")).toBeLessThan(html.indexOf("Action of the layout"));
  expect(html).toContain("Title of the layout");
  expect(html).not.toContain("Title of the theme");
  expect(html).toContain('<nav data-part="breadcrumb">Path of the layout</nav>');
  expect(html).not.toContain('aria-label="Breadcrumb"');
  await hydrate("templates");
});

test("a slot of a layout filled after the page rendered shows, like a node of its options", async () => {
  const { html, error } = rendered.later;
  expect(error).toBeUndefined();
  expect(html).not.toContain("Action that came later");
  const { container } = await hydrate("later");
  // The content of the page reaches a replaced container, which follows it as it changes.
  expect(container.querySelector('[data-part="Page of the theme"]')).not.toBeNull();

  filled.value = true;
  await nextTick();
  expect(container.textContent).toContain("Action that came later");
  expect(container.textContent).toContain("Header of the options");
  filled.value = false;
  await nextTick();
  expect(container.textContent).not.toContain("Action that came later");
});

test("a component of `slots` of the theme replaces a part, and receives its props", async () => {
  const { html, warnings, error } = rendered.parts;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).not.toContain("First title");
  expect(html).toContain(
    '<span data-part="Title of the theme" class="inline-flex text-[0.9375rem] items-center gap-2.5 font-medium me-auto">',
  );
  for (const text of [
    "Switch of the theme",
    "Trigger of the theme",
    "Footer of the theme",
    "Contents of the theme",
  ]) {
    expect(html).toContain(text);
  }
  // The slot replaces only the table of contents of large screens, so the one of small screens stays.
  expect(html).not.toContain('id="nd-toc"');
  expect(html).toContain("data-toc-popover");
  expect(html).toContain('id="nd-docs-layout"');
  expect(html).toContain("Change the colors of the site.");
  // The container of the page receives the content, with the parts around it.
  expect(html).not.toContain('id="nd-page"');

  const { container } = await hydrate("parts");
  const page = container.querySelector('[data-part="Page of the theme"]')!;
  expect(page.querySelector('[data-part="Footer of the theme"]')).not.toBeNull();
  expect(page.querySelector("h1")).not.toBeNull();
  expect(page.textContent).toContain("Change the colors of the site.");
  // The header of the table of contents reaches its replacement.
  const contents = container.querySelector('[data-part="Contents of the theme"]')!;
  expect(contents.querySelector('[data-slot="Header of the contents"]')).not.toBeNull();
});

test("the layout props of the themes show the chat of the docs layout, a later theme winning, and follow the app", async () => {
  const { html, warnings, error } = rendered.chat;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain("Panel of the chat");
  expect(html).not.toContain("Panel of an earlier theme");
  expect(html).toContain("Ask AI");
  // Lists join, so the link of the theme comes after those the server sent.
  expect(html).toContain('href="/app"');
  expect(html.indexOf('href="/blog"')).toBeLessThan(html.indexOf('href="/app"'));
  expect(html).not.toMatch(/aichat|ai-chat="/i);

  const { container } = await hydrate("chat");
  const trigger = [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Ask AI"),
  )!;
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  chatOpen.value = false;
  await nextTick();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  trigger.click();
  await nextTick();
  expect(chatOpen.value).toBe(true);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
});

test("the layout props of the themes reach no element of a layout without a chat", async () => {
  const { html, warnings, error } = rendered.homeChat;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain('href="/app"');
  expect(html).not.toContain("Panel of the chat");
  expect(html).not.toMatch(/aichat|ai-chat|\[object Object\]/i);
  await hydrate("homeChat");
});
