import { expect, test } from "vitest";
import { createOpenAPIPage } from "../src/ui";
import { documentData, museum, renderPage } from "./render";

async function readHtml(path: string, method: "get" | "post") {
  const OpenAPIPage = createOpenAPIPage({ playground: { enabled: false } });
  return renderPage(
    OpenAPIPage,
    { document: "museum", operations: [{ path, method }] },
    await documentData(museum),
  );
}

test("names every select of an operation page", async () => {
  const html = await readHtml("/special-events", "post");
  const triggers = html.match(/<button[^>]*role="combobox"[^>]*>/g) ?? [];
  const labels = triggers.map((trigger) => /aria-label="([^"]*)"/.exec(trigger)?.[1]);

  // The selects of the example request, the code language and the response status.
  expect(labels).toEqual(["Example request", "Code language", "Response status"]);
});
