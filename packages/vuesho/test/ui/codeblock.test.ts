import { expect, test } from "vitest";
import { createSSRApp, h, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { CodeBlock } from "../../src/ui/components/codeblock";
import { DynamicCodeBlock } from "../../src/ui/components/dynamic-codeblock";

async function render(
  component: Component,
  props: object,
  slots: Record<string, (props: never) => unknown> = {},
) {
  const app = createSSRApp({ render: () => h(component, props, slots) });
  return (await renderToString(app)).replace(/<!--[[\]]?-->/g, "");
}

test("the slot `actions` replaces the wrapper of the copy button, with its class and the copy button", async () => {
  const actions = {
    actions: ({ class: className, children }: { class: string; children: Component }) =>
      h("div", { class: ["flex", className] }, [
        h("select", { "aria-label": "Language" }),
        h(children),
      ]),
  };
  const titled = await render(CodeBlock, { title: "a.ts" }, actions);
  expect(titled).toMatch(/<div class="flex -me-2"><select aria-label="Language"><\/select><button/);
  const untitled = await render(CodeBlock, {}, actions);
  expect(untitled).toContain(
    '<div class="flex absolute top-2 right-2 z-2 backdrop-blur-lg rounded-lg text-fd-muted-foreground"><select',
  );
  expect(await render(CodeBlock, { title: "a.ts" })).toContain(
    '<div class="empty:hidden -me-2"><button',
  );
  expect(await render(CodeBlock, {})).toContain(
    '<div class="empty:hidden absolute top-2 right-2 z-2 backdrop-blur-lg rounded-lg text-fd-muted-foreground"><button',
  );
});

test("the dynamic code block gives its slots `title`, `icon` and `actions` to its code block", async () => {
  const html = await render(
    DynamicCodeBlock,
    { lang: "ts", code: "const a = 1;", codeblock: { title: "fallback" } },
    {
      title: () => "a.ts",
      icon: () => h("svg", { "data-icon": "" }),
      actions: ({ class: className, children }: { class: string; children: Component }) =>
        h("div", { class: className }, [h("select", { "aria-label": "Language" }), h(children)]),
    },
  );
  expect(html).toContain(
    '<svg data-icon></svg><figcaption class="flex-1 truncate">a.ts</figcaption>',
  );
  expect(html).toMatch(/<div class="-me-2"><select aria-label="Language"><\/select><button/);
});
