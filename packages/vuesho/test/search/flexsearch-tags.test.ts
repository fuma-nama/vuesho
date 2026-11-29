import { expect, test } from "vitest";
import { createDocument, createDocumentSearch } from "../../src/search/flexsearch/engine";
import type { SearchDocument } from "../../src/search/engine";

test("a FlexSearch search by several tags fills its limit with the pages that have every tag", async () => {
  const document = createDocument();
  // Five pages with the tag `a` match first, and the one page with `a` and `b` last.
  const pages: [string, string[]][] = [
    ...[1, 2, 3, 4, 5].map((n): [string, string[]] => [`/p${n}`, ["a"]]),
    ["/both", ["a", "b"]],
  ];
  pages.forEach(([url, tags], key) => {
    const doc: SearchDocument = {
      id: url,
      page_id: url,
      type: "page",
      content: `install ${url}`,
      url,
      tags,
    };
    document.add(key, doc);
  });
  const search = createDocumentSearch(document);
  const found = await search("install", { tag: ["a", "b"], limit: 1 });
  expect(found.map((result) => result.url)).toEqual(["/both"]);
});
