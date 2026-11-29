// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createSSRApp, h, nextTick, ref, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { RenderNode } from "../../src/ui/layouts/shared";
import { mount } from "@vuesho/testing/dom";

const Badge: Component = () => h("b", "New");

/** A part that holds a node of layout data, like the mobile sidebar, which mounts each time it opens. */
function partWith(node: unknown) {
  const open = ref(true);
  const app = createSSRApp({
    render: () => h("nav", [open.value && h(RenderNode, { node: node as Component })]),
  });
  return { app, open };
}

test("a component of layout data with a component inside renders again when its part mounts again", async () => {
  // Made once, like the links of a layout: the same value renders on each mount.
  const node = () => h("span", ["Docs ", h(Badge)]);
  const html = await renderToString(partWith(node).app);
  expect(html).toContain("<span>Docs <b>New</b></span>");

  const container = document.createElement("div");
  container.innerHTML = html;
  const { app, open } = partWith(node);
  mount(app, container);

  open.value = false;
  await nextTick();
  open.value = true;
  await nextTick();
  expect(container.querySelector("nav")!.innerHTML).toBe("<span>Docs <b>New</b></span>");
});

test("a VNode of layout data fails, naming the component to give instead", async () => {
  await expect(renderToString(partWith(h("span", ["Docs ", h(Badge)])).app)).rejects.toThrow(
    "give a component instead, like `() => h(...)`",
  );
});

test("a text or a number renders as a text", async () => {
  expect(await renderToString(partWith("Docs").app)).toBe("<nav><!--[-->Docs<!--]--></nav>");
  expect(await renderToString(partWith(5).app)).toBe("<nav><!--[-->5<!--]--></nav>");
});
