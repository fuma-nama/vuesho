// @vitest-environment jsdom
// The dialog of the plugin in the app of a site, with the options the server gives it for the language of the page.
import { afterEach, expect, test, vi } from "vitest";
import { createSite } from "vuesho/config";
import { stubBrowser } from "@vuesho/testing/dom";
import { openSearchDialog, readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";
import typesenseTheme from "@vuesho/typesense/theme";
import { typesensePlugin, type TypesensePluginOptions } from "../src";

stubBrowser();

const requests: unknown[] = [];
vi.mock("typesense", () => ({
  Client: class {
    constructor(private config: object) {}
    collections(name: string) {
      return {
        documents: () => ({
          search: async (params: unknown) => {
            requests.push({ ...this.config, name, params });
            const record = {
              title: "Installation",
              url: "/install",
              page_id: "/install",
              breadcrumbs: ["Guide"],
            };
            return {
              grouped_hits: [
                {
                  hits: [
                    {
                      document: {
                        ...record,
                        objectID: "/install-1",
                        section: "Requirements",
                        section_id: "requirements",
                        content: "Requirements",
                      },
                    },
                    {
                      document: {
                        ...record,
                        objectID: "/install-2",
                        section: "Requirements",
                        section_id: "requirements",
                        content: "Node.js 24",
                      },
                    },
                  ],
                },
              ],
            };
          },
        }),
      };
    }
  },
}));

afterEach(() => {
  requests.length = 0;
});

/** Opens the dialog of a site with `typesensePlugin(options)`, with the options its server gives the dialog. */
const open = (options: TypesensePluginOptions) =>
  openSearchDialog(createSite({ files: [] }).plugins(typesensePlugin(options)), typesenseTheme);

const options = {
  nodes: [{ url: "https://ts.example.com" }],
  apiKey: "dialog-key",
  collectionName: "docs",
};

test("the dialog searches the collection with the search key, a few records per page", async () => {
  await open({
    ...options,
    tags: [{ name: "Guide", value: "guide" }],
    defaultTag: "guide",
  });
  await typeQuery("node");
  // the page once, with its breadcrumb, then its records
  await vi.waitFor(() =>
    expect(readSearchResults()).toEqual(["GuideInstallation", "Requirements", "Node.js 24"]),
  );
  expect(requests).toEqual([
    {
      nodes: options.nodes,
      apiKey: "dialog-key",
      name: "docs",
      params: {
        q: "node",
        query_by: "searchable_title,content",
        group_by: "page_id",
        group_limit: 3,
        limit: 10,
        exclude_fields: "out_of,search_time_ms",
        filter_by: "tag:=`guide`",
      },
    },
  ]);
  expect(document.body.textContent).toContain("Search powered by Typesense");
});
