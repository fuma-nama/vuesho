import { expect, test } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { routerKey } from "../../src/app/composables";
import { Link } from "../../src/app/link";

test("a link without `href` renders an anchor without the attribute", async () => {
  const app = createSSRApp(() => h(Link, { id: "x" }, () => "Anchor"));
  // A link without a target reads nothing of the router.
  app.provide(routerKey, {} as never);
  expect(await renderToString(app)).toBe('<a id="x">Anchor</a>');
});
