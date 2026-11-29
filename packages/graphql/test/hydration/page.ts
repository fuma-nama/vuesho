// The body of the pages of the hydration test, the same on the server and in the browser, and the playground of the
// schema, which sends queries and subscribes over SSE to the same endpoint.
import { createGraphQLPage } from "../../src/ui";

export const endpoint = "https://api.example.com/graphql";

export const playground = {
  url: endpoint,
  subscriptionUrl: endpoint,
  headers: { "X-Client": "docs" },
};

export const Page = createGraphQLPage();
