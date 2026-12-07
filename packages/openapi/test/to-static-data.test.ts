import { expect, test } from "vitest";
import { toStaticData } from "../src/pages/to-static-data";
import type { Document } from "../src/types";

test("indexes the headings of operations without an operation ID", () => {
  const document: Document = {
    openapi: "3.2.0",
    info: { title: "Test", version: "1.0.0" },
    paths: {
      "/users": {
        get: { summary: "List users", description: "Returns all users.", responses: {} },
      },
      "/teams": {
        summary: "Teams endpoint",
        get: { description: "Returns all teams.", responses: {} },
      },
    },
    webhooks: {
      userCreated: { post: { responses: {} } },
    },
  };
  const page = {
    document: "test",
    showTitle: true,
    operations: [
      { path: "/users", method: "get" as const },
      { path: "/teams", method: "get" as const },
    ],
    webhooks: [{ name: "userCreated", method: "post" as const }],
  };

  const { toc, structuredData } = toStaticData(page, document);

  expect(toc).toEqual([
    { depth: 2, title: "List users", url: "#list-users" },
    { depth: 2, title: "Teams endpoint", url: "#teams-endpoint" },
    { depth: 2, title: "/userCreated", url: "#usercreated" },
  ]);
  expect(structuredData.contents).toEqual([
    { content: "Returns all users.", heading: "list-users" },
    { content: "Returns all teams.", heading: "teams-endpoint" },
  ]);
  expect(toStaticData({ ...page, showTitle: false }, document).toc).toEqual([]);
});
