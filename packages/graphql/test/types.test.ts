import { expectTypeOf, test } from "vitest";
import { defineComponent, type PropType } from "vue";
import type { PageOf } from "vuesho/client";
import { createSite } from "vuesho/config";
import { defineTheme } from "vuesho/theme";
import {
  createGraphQL,
  graphqlPlugin,
  type GraphQLPageItem,
  type GraphQLPageProps,
} from "@vuesho/graphql";
import {
  createCodeUsageGeneratorRegistry,
  createGraphQLRenderer,
  registerDefaultCodeUsages,
  useOperation,
  type OperationLayoutProps,
} from "@vuesho/graphql/client";
import type { Playground } from "@vuesho/graphql/playground";
import { createGraphQLPage } from "@vuesho/graphql/ui";

// These are the types a site reads, from the declarations of the build.

test("the pages of the sources have their data, and the body its props, which the theme renders", () => {
  const graphql = createGraphQL({ input: { store: "./store.graphql" } });
  // The static source reads nothing until the site starts.
  const api = graphql.staticSource();
  const site = createSite({ api, live: graphql.dynamicSource({ staleTime: 60_000 }) })
    .plugins(graphqlPlugin())
    .config({});
  expectTypeOf<PageOf<typeof site, "api">["data"]["title"]>().toEqualTypeOf<string>();
  // The browser doesn't receive the schema of a page.
  expectTypeOf<Extract<keyof PageOf<typeof site, "api">["data"], symbol>>().toBeNever();
  // A page of the source has no field of the plugin.
  expectTypeOf<PageOf<typeof site, "api">["data"]>().not.toHaveProperty("_graphql");

  const OwnPage = defineComponent({
    props: {
      schema: { type: String, required: true },
      items: { type: Array as PropType<GraphQLPageItem[]> },
    },
  });
  defineTheme<typeof site>({ bodies: { graphql: OwnPage } });
  defineTheme<typeof site>({ bodies: { graphql: createGraphQLPage() } });
  // @ts-expect-error: a body the site's plugins don't declare
  defineTheme<typeof site>({ bodies: { other: OwnPage } });
  expectTypeOf<GraphQLPageProps["schema"]>().toEqualTypeOf<string>();

  createSite(api)
    .plugins(graphqlPlugin())
    .config({
      // The texts of the UI of GraphQL are keys of `ui.translations`.
      ui: { translations: { "Returns(operation page)": "Returns" } },
    });
});

test("the options of a page are typed", () => {
  const codeUsages = registerDefaultCodeUsages(createCodeUsageGeneratorRegistry());
  codeUsages.add("request", { lang: "js", generate: (data) => data.query });
  const OperationLayout = defineComponent({
    props: {
      operation: { type: Object as PropType<OperationLayoutProps["operation"]>, required: true },
      kind: { type: String as PropType<OperationLayoutProps["kind"]>, required: true },
    },
  });
  createGraphQLPage({
    codeUsages,
    typeLinks: (name) => `/types/${name}`,
    playground: {
      async fetcher(request) {
        expectTypeOf(request.query).toEqualTypeOf<string>();
        return { type: "client_error", message: "offline" };
      },
    },
    components: { OperationLayout },
  });
  // @ts-expect-error: the endpoint is an option of `createGraphQL()`
  createGraphQLPage({ playground: { url: "https://api.example.com/graphql" } });
  // @ts-expect-error: the renderer needs the components of an operation and a type
  createGraphQLRenderer({ components: {} });
});

test("the composables give refs", () => {
  expectTypeOf<ReturnType<typeof useOperation>["value"]["selected"]>().toEqualTypeOf<number>();
  expectTypeOf<Playground["query"]["value"]>().toEqualTypeOf<string>();
});
