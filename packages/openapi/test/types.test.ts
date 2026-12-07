import { expectTypeOf, test } from "vitest";
import { defineComponent, type PropType, type Ref } from "vue";
import type { PageOf } from "vuesho/client";
import { createSite, type Plugin } from "vuesho/config";
import { defineTheme } from "vuesho/theme";
import {
  createOpenAPI,
  createProxy,
  openapiPlugin,
  type OpenAPIPageProps,
  type OperationItem,
} from "@vuesho/openapi";
import {
  createCodeUsageGeneratorRegistry,
  registerDefault,
  type MediaAdapter,
} from "@vuesho/openapi/requests";
import type { SchemaUIOptions } from "@vuesho/api-docs/ui/components/schema";
import {
  createOpenAPIRenderer,
  useCodeUsage,
  useOperation,
  type PageOperationProps,
} from "@vuesho/openapi/client";
import type {
  AuthProvider,
  BrowserFetcherOptions,
  FetchResult,
  PlaygroundClientOptions,
} from "@vuesho/openapi/playground";
import type {
  BrowserFetcherOptions as FumadocsBrowserFetcherOptions,
  FetchResult as FumadocsFetchResult,
} from "fumadocs-openapi/playground";
import { useQuery } from "../src/ui/utils/use-query";
import { createOpenAPIPage } from "@vuesho/openapi/ui";

test("the pages of the sources have their data, and the body their props, which the theme renders", () => {
  const openapi = createOpenAPI({ input: { museum: "./museum.yaml" } });
  const api = openapi.staticSource();
  const site = createSite({
    api,
    live: openapi.dynamicSource({ staleTime: 60_000 }),
  })
    .plugins(openapiPlugin({ proxy: { allowedOrigins: "public" }, oauth: true }))
    .config({});
  expectTypeOf<PageOf<typeof site, "api">["data"]["title"]>().toEqualTypeOf<string>();
  expectTypeOf<Extract<keyof PageOf<typeof site, "api">["data"], symbol>>().toBeNever();

  const OwnPage = defineComponent({
    props: {
      document: { type: String, required: true },
      operations: { type: Array as PropType<OperationItem[]> },
    },
  });
  defineTheme<typeof site>({ bodies: { openapi: OwnPage } });
  // @ts-expect-error: a body the site's plugins don't declare
  defineTheme<typeof site>({ bodies: { other: OwnPage } });
  expectTypeOf<OpenAPIPageProps["document"]>().toEqualTypeOf<string>();
});

test("a proxy elsewhere reaches the servers of the documents, or the origins it lists", () => {
  createProxy({ openapi: createOpenAPI({ input: {} }) });
  createProxy({ allowedOrigins: ["https://api.example.com"] });
  // @ts-expect-error: the documents or the origins are required
  createProxy({});
  expectTypeOf(openapiPlugin({ proxy: { url: "/proxy" } })).toExtend<Plugin<any, any>>();
});

test("the requests are typed without a framework", () => {
  const registry = registerDefault(createCodeUsageGeneratorRegistry());
  registry.add("sdk", { lang: "ts", generate: (data) => data.url });
  const adapter: MediaAdapter = {
    encode: (data) => String(data.body),
    generateExample: () => undefined,
  };
  void adapter;
});

test("a page made with the client options is the body of the theme, and the options are typed", () => {
  const openapi = createOpenAPI({ input: { museum: "./museum.yaml" } });
  const site = createSite({
    api: openapi.staticSource(),
  })
    .plugins(openapiPlugin())
    .config({});
  const ApiPage = createOpenAPIPage({
    codeUsages: registerDefault(createCodeUsageGeneratorRegistry()),
    schemaUI: { showExample: true },
    playground: { enabled: true, fetchOptions: { requestTimeout: 30 } },
  });
  defineTheme<typeof site>({ bodies: { openapi: ApiPage } });
  defineTheme<typeof site>({ bodies: { openapi: async () => ({ default: createOpenAPIPage() }) } });
  // @ts-expect-error: an option the playground doesn't have
  createOpenAPIPage({ playground: { unknown: true } });

  const provider: AuthProvider = { on: "token", onRequest: (data) => void data };
  expectTypeOf<PlaygroundClientOptions["authProviders"]>().toEqualTypeOf<
    AuthProvider[] | undefined
  >();
  void provider;
  const SchemaUI = (props: SchemaUIOptions) => props.client.name;
  const Operation = (props: PageOperationProps) => props.path;
  createOpenAPIRenderer({ components: { SchemaUI, Operation } });
  // @ts-expect-error: a component without the props of the operation
  createOpenAPIRenderer({ components: { SchemaUI, Operation: OwnPart } });
  expectTypeOf(useOperation).returns.toExtend<{ value: { title: string } }>();
  expectTypeOf(useCodeUsage).returns.toExtend<{ value: string | undefined }>();
});

const OwnPart = defineComponent({ props: { other: { type: String, required: true } } });

test("the state of an async call, like a request of the playground, is typed", () => {
  const query = useQuery<[id: number], { id: number }>;
  expectTypeOf(query)
    .returns.toHaveProperty("data")
    .toEqualTypeOf<Readonly<Ref<{ id: number } | undefined>>>();
  expectTypeOf(query).returns.toHaveProperty("start").parameters.toEqualTypeOf<[id: number]>();
});

test("the types of the fetcher are those of Fumadocs, whose `createBrowserFetcher()` the build bundles", () => {
  expectTypeOf<FumadocsFetchResult>().toEqualTypeOf<FetchResult>();
  expectTypeOf<FumadocsBrowserFetcherOptions>().toEqualTypeOf<BrowserFetcherOptions>();
});
