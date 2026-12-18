// @vitest-environment jsdom
import { expect, inject, test } from "vitest";
import { nextTick } from "vue";
import { hydrate as hydrateApp, setupHydration } from "@vuesho/testing/hydrate";
import type { ServerRender } from "@vuesho/testing/render";
import { siteOf, type CaseName } from "./layouts";

setupHydration();
const rendered = inject("rendered") as Record<CaseName, ServerRender>;

const hydrate = (name: CaseName) => hydrateApp(name, siteOf(name), "h1");

/** The tables of contents of the page, which are navigation landmarks named "On this page". */
function expectTocLandmarks(root: ParentNode) {
  const tocs = [...root.querySelectorAll("#nd-toc, [data-toc-popover]")];
  expect(tocs.length).toBeGreaterThan(0);
  for (const toc of tocs) {
    expect(toc.getAttribute("role")).toBe("navigation");
    const labelledBy = toc.getAttribute("aria-labelledby");
    const name = labelledBy
      ? root.querySelector(`#${labelledBy}`)?.textContent
      : toc.getAttribute("aria-label");
    expect(name?.trim()).toBe("On this page");
  }
}

test("the flux layout renders the page on the server and hydrates without a warning", async () => {
  const { html, warnings, error, modules } = rendered.flux;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain("Change the colors of the site.");
  expect(html).toContain("Dark mode");
  expect(html.split("The <code>accent</code> color").length - 1).toBe(1);
  expect(html).toContain(
    '<span class="fd-page-tree-item-name"><!--[-->Install<span data-status="new">new</span><!--]--></span>',
  );
  expect(html).toContain("<span>📦</span>");
  expect(html).toMatch(/<span><svg[^>]*lucide-languages/);
  expect(html).toContain('href="https://github.com/fuma-nama/vuesho"');
  expect(html).toContain("Copy Markdown");
  expect(html).toMatch(/Open(<!--]-->)?<svg[^>]*lucide-chevron-down/);
  expect(html).not.toContain("Edit on GitHub");
  expect(modules.some((id) => id.endsWith("vuesho/src/theme/layouts/DocsFamilyLayout.vue"))).toBe(
    true,
  );
  expect(modules.some((id) => id.startsWith("src/ui/layouts/flux/"))).toBe(true);
  expect(
    modules.some((id) => /vuesho\/src\/ui\/layouts\/(docs|notebook|glass|spacious)\//.test(id)),
  ).toBe(false);

  const { container } = await hydrate("flux");
  await nextTick();
  expectTocLandmarks(container);
});

test("a part of the flux layout, rendered with a render function, is replaced too, and so is its navigation panel", async () => {
  const { html, warnings, error } = rendered.fluxParts;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain(
    '<span data-part="Title of the theme" class="inline-flex items-center gap-2.5 text-sm font-semibold">',
  );
  expect(html).toContain('<span data-part="Tabs of the theme" class="flex-1">');
  expect(html).toContain('<div data-part="Panel of the theme">');
  expect(html).not.toContain('id="flux-layout-slot"');
  expect(html).not.toContain('id="nd-flux-layout"');
  const { container } = await hydrate("fluxParts");
  const layout = container.querySelector('[data-part="Layout of the theme"]')!;
  expect(layout.querySelector("#nd-page h1")).not.toBeNull();
});

test("the layout props of the themes reach no element of the layout, which has no chat", async () => {
  const { html, warnings, error } = rendered.fluxChat;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain('href="/app"');
  expect(html).not.toContain("Panel of the chat");
  expect(html).not.toMatch(/aichat|ai-chat|\[object Object\]/i);
  await hydrate("fluxChat");
});
