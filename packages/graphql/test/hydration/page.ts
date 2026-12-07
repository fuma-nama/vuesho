import { createGraphQLPage } from "../../src/ui";

export const endpoint = "https://api.example.com/graphql";

export const playground = {
  url: endpoint,
  subscriptionUrl: endpoint,
  headers: { "X-Client": "docs" },
};

export const Page = createGraphQLPage();
