// @vitest-environment jsdom
// `TypeTable` is a port of Fumadocs UI. Its fields are text, and richer content, like highlighted code or a link,
// goes in the slot `<prop>.<field>`. The result must match the DOM Fumadocs renders when that field is a React node.
import { afterEach, expect, test, vi } from "vitest";
import { createApp, createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { TypeTable, type TypeNode } from "../../src/ui/components/type-table";
import SizeProps from "../fixtures/type-table/SizeProps.vue";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";

stubBrowser();

/**
 * The HTML that Fumadocs UI (`e47a7621a`) renders on the server for this table, where the type of `size` is a React
 * node:
 * `<TypeTable id="type-table-props" type={{ size: { type: <span className="shiki"><span style={{ color: "red" }}>number</span></span>, required: true }, linked: { type: "Link", typeDescriptionLink: "/types#link", deprecated: true } }} />`
 */
const FUMADOCS =
  '<div id="type-table-props" class="@container flex flex-col p-1 bg-fd-card text-fd-card-foreground rounded-2xl border my-6 text-sm overflow-hidden"><div class="flex font-medium items-center px-3 py-1 not-prose text-fd-muted-foreground"><p class="w-1/4">Prop</p><p class="@max-xl:hidden">Type</p></div><div data-closed="" id="type-table-props-size" class="rounded-xl border overflow-hidden scroll-m-20 transition-all border-transparent"><button type="button" tabindex="0" aria-expanded="false" class="relative flex flex-row items-center w-full group text-start px-3 py-2 not-prose hover:bg-fd-accent"><code class="text-fd-primary min-w-fit w-1/4 font-mono font-medium pe-2">size</code><span class="@max-xl:hidden"><span class="shiki"><span style="color:red">number</span></span></span><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down absolute inset-e-2 size-4 text-fd-muted-foreground transition-transform group-data-[open]:rotate-180" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button></div><div data-closed="" id="type-table-props-linked" class="rounded-xl border overflow-hidden scroll-m-20 transition-all border-transparent"><button type="button" tabindex="0" aria-expanded="false" class="relative flex flex-row items-center w-full group text-start px-3 py-2 not-prose hover:bg-fd-accent"><code class="min-w-fit w-1/4 font-mono font-medium pe-2 line-through text-fd-muted-foreground">linked?</code><a href="/types#link" class="underline @max-xl:hidden">Link</a><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down absolute inset-e-2 size-4 text-fd-muted-foreground transition-transform group-data-[open]:rotate-180" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button></div></div>';

/**
 * Removes what differs between the collapsibles of Base UI and Reka UI: their state attributes, the state selector in
 * the classes, and the hidden panel Reka UI renders when closed. Attributes are sorted so two renders compare.
 */
function normalized(html: string): string {
  const root = document.createElement("div");
  root.innerHTML = html;
  for (const panel of root.querySelectorAll('[id^="reka-collapsible-content"]')) panel.remove();
  const write = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof Element)) return "";
    const attributes = [...node.attributes]
      .filter(
        ({ name }) => !["data-closed", "data-state", "tabindex", "aria-controls"].includes(name),
      )
      .map(
        ({ name, value }) =>
          `${name}="${value.replace("group-data-[open]", "group-data-[state=open]")}"`,
      )
      .sort();
    const tag = node.tagName.toLowerCase();
    return `<${[tag, ...attributes].join(" ")}>${[...node.childNodes].map(write).join("")}</${tag}>`;
  };
  return write(root.firstElementChild!);
}

const type: Record<string, TypeNode> = {
  size: { type: "number", required: true },
  linked: { type: "Link", typeDescriptionLink: "/types#link", deprecated: true },
};
test("the server render, with the type of a prop in its slot, is the DOM of Fumadocs UI with that type a node", async () => {
  const { provide } = await createTestState();
  const app = provide(
    createSSRApp({
      render: () =>
        h(
          TypeTable,
          { id: "type-table-props", type },
          {
            "size.type": () =>
              h("span", { class: "shiki" }, h("span", { style: "color:red" }, "number")),
          },
        ),
    }),
  );
  const html = (await renderToString(app)).replace(/<!--[[\]]?-->/g, "");
  expect(normalized(html)).toBe(normalized(FUMADOCS));
});

afterEach(() => {
  history.replaceState(null, "", "/");
});

test("the slots of a prop that a template fills open with it: its fields, a field without a text, and a parameter", async () => {
  // An item whose id is the URL hash opens once it is mounted.
  history.replaceState(null, "", "/#type-table-props-size");
  const { provide } = await createTestState();
  const { container } = mount(provide(createApp(SizeProps)));
  // Reka UI shows the panel only after measuring it, which takes a few ticks.
  const grid = await vi.waitFor(() => {
    const grid = container.querySelector(".grid");
    expect(grid).not.toBeNull();
    return grid!;
  });
  expect(grid.innerHTML.replace(/<!--[^>]*-->/g, "")).toBe(
    [
      '<div class="prose prose-sm col-span-full prose-no-margin empty:hidden">The size of the <a href="/box">box</a>.</div>',
      '<p class="text-fd-muted-foreground not-prose pe-2">Type</p><p class="my-auto not-prose">number | undefined</p>',
      // `default` has no text, so this row shows only because its slot is filled.
      '<p class="text-fd-muted-foreground not-prose pe-2">Default</p><p class="my-auto not-prose"><code>1</code></p>',
      '<p class="text-fd-muted-foreground not-prose pe-2">Parameters</p><div class="flex flex-col gap-2">',
      '<div class="inline-flex items-center flex-wrap gap-1"><p class="font-medium not-prose text-nowrap">a -</p><div class="prose prose-sm prose-no-margin"><strong>First.</strong></div></div>',
      '<div class="inline-flex items-center flex-wrap gap-1"><p class="font-medium not-prose text-nowrap">b -</p><div class="prose prose-sm prose-no-margin">The b.</div></div>',
      "</div>",
    ].join(""),
  );
  expect(container.textContent).not.toContain("Other.");
});
