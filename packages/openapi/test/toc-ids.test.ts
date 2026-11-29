import { expect, test } from "vitest";
import { createSite } from "vuesho/config";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createContentSite } from "@vuesho/testing/app";
import { createOpenAPI, openapiPlugin } from "../src";
import { museum, openapiEntry } from "./render";

test("the table of contents of a page links to the ids its headings render", async () => {
  const openapi = createOpenAPI({ input: { museum } });
  const source = await openapi.staticSource({ per: "file" });
  const get = serve(createSite(source).plugins(openapiPlugin()), {
    app: createContentSite(openapiEntry()),
  });
  const html = await (await get("/museum")).text();
  const content = await fetchContent(get, "/museum");

  // On the page of a document, the title of each operation is a heading of the table of contents.
  const ids = [...html.matchAll(/<h2[^>]* id="([^"]+)"/g)].map((match) => `#${match[1]}`);
  expect(content.toc.map((item) => item.url)).toEqual(ids);
  expect(content.toc).toEqual(
    [
      "Get museum hours",
      "List special events",
      "Create special events",
      "Get special event",
      "Update special event",
      "Delete special event",
      "Buy museum tickets",
      "Get ticket QR code",
    ].map((title) => ({
      depth: 2,
      title,
      url: `#${title.toLowerCase().replaceAll(" ", "-")}`,
    })),
  );
});
