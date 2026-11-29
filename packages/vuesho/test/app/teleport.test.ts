// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createSSRApp, defineComponent, h, Teleport, type Component } from "vue";
import { createSite } from "../../src/site/site";
import { renderApp } from "../../src/server/render";
import { stubBrowser } from "@vuesho/testing/dom";
import { createClientBuild, createFetchHandler } from "@vuesho/testing/serve";

// The document runs the color mode script, which calls `matchMedia`, and jsdom lacks it.
stubBrowser();

const Modal = defineComponent({
  setup: () => () =>
    h("main", [
      h("p", "Page"),
      h(Teleport, { to: "body" }, [h("div", { class: "modal" }, "First")]),
      h(Teleport, { to: "body" }, [h("div", { class: "modal" }, "Second")]),
    ]),
});

const site = createSite({
  files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
});

const documentOf = async (component: Component) => {
  const handler = createFetchHandler({
    site,
    assets: createClientBuild(),
    render: () => renderApp(createSSRApp(component)),
  });
  return handler(new Request("http://localhost/"));
};

test("the teleports to `body` start the body of the document, and hydrate without a mismatch", async () => {
  const html = await (await documentOf(Modal)).text();
  expect(html).toContain(
    '<body><!--teleport start anchor--><div class="modal">First</div><!--teleport anchor--><!--teleport start anchor--><div class="modal">Second</div><!--teleport anchor--><div id="app"',
  );

  document.open();
  document.write(html);
  document.close();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  createSSRApp(Modal).mount("#app");
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  // Two modals, not four: hydration reused the nodes of the server instead of mounting new ones.
  expect([...document.querySelectorAll(".modal")].map((node) => node.textContent)).toEqual([
    "First",
    "Second",
  ]);
  warn.mockRestore();
  error.mockRestore();
});

test("a teleport to another target fails the page, and a disabled one renders in place", async () => {
  const to = (props: { to: string; disabled?: boolean }) =>
    defineComponent({ setup: () => () => h(Teleport, props, [h("div", "Dialog")]) });
  await expect(documentOf(to({ to: "#modal" }))).rejects.toThrow(
    'The page "/" failed to render: A `<Teleport>` renders to "#modal" on the server, and the document has no such element outside the app: teleport to "body" with `to="body"`, or render the teleport only once the component is mounted, in the browser.',
  );
  const disabled = await documentOf(to({ to: "#modal", disabled: true }));
  expect(await disabled.text()).toContain("<div>Dialog</div>");
  // An empty teleport renders only its anchor comments, so its missing target doesn't fail the page.
  const empty = defineComponent({ setup: () => () => h(Teleport, { to: "#modal" }, []) });
  expect((await documentOf(empty)).status).toBe(200);
});

test("a component rendered alone, like the title of the navbar, fails with a teleport, which no document holds", async () => {
  const title = defineComponent({
    setup: () => () => h("span", ["Acme", h(Teleport, { to: "body" }, [h("div", "Toast")])]),
  });
  const handler = createFetchHandler({
    site: createSite(site["~site"].content as never).config({
      ui: { layoutProps: { nav: { title } } },
    }),
    assets: createClientBuild(),
  });
  await expect(handler(new Request("http://localhost/_vuesho/site/en.json"))).rejects.toThrow(
    'A `<Teleport>` renders to "body" in a component rendered alone',
  );
});
