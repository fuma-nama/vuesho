// The card of the example responses of an operation, as the server renders a page.
import { expect, test } from "vitest";
import type { Document } from "../src";
import { createOpenAPIPage } from "../src/ui";
import { documentData, renderPage } from "./render";

test("a response of a sequential media type with only `itemSchema` can show its schema", async () => {
  const events: Document = {
    openapi: "3.2.0",
    info: { title: "Events", version: "1.0.0" },
    paths: {
      "/events": {
        get: {
          operationId: "streamEvents",
          responses: {
            "200": {
              description: "The events.",
              content: {
                "text/event-stream": {
                  itemSchema: { type: "object", properties: { data: { type: "string" } } },
                },
              },
            },
          },
        },
      },
    },
  };

  const html = await renderPage(
    createOpenAPIPage(),
    { document: "events", operations: [{ path: "/events", method: "get" }] },
    await documentData(events),
  );
  expect(html).toContain('role="switch"');
});
