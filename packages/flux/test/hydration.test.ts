// @vitest-environment jsdom
// The flux layout renders on the server and hydrates in the browser without a warning, as the layouts of `vuesho` do
// (`packages/vuesho/test/hydration.test.ts`). The server half is `hydration/server-entry.ts`.
import { expect, inject, test } from "vitest";
import { hydrate as hydrateApp, setupHydration } from "@vuesho/testing/hydrate";
import type { ServerRender } from "@vuesho/testing/render";
import { siteOf, type CaseName } from "./layouts";

setupHydration();
const rendered = inject("rendered") as Record<CaseName, ServerRender>;

const hydrate = (name: CaseName) => hydrateApp(name, siteOf(name), "h1");

test("the flux layout renders the page on the server and hydrates without a warning", async () => {
  const { html, warnings, error, modules } = rendered.flux;
  expect(error).toBeUndefined();
  expect(warnings).toEqual([]);
  expect(html).toContain("Change the colors of the site.");
  expect(html).toContain("Dark mode");
  // The layout renders its table of contents in a popover only once it is opened, so the title appears once.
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
  // The layout renders the component that the docs family of `vuesho` shares, and no layout of `vuesho`.
  expect(modules.some((id) => id.endsWith("vuesho/src/theme/layouts/DocsFamilyLayout.vue"))).toBe(
    true,
  );
  expect(modules.some((id) => id.startsWith("src/ui/layouts/flux/"))).toBe(true);
  expect(
    modules.some((id) => /vuesho\/src\/ui\/layouts\/(docs|notebook|glass|spacious)\//.test(id)),
  ).toBe(false);

  await hydrate("flux");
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
