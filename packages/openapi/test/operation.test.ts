import { defineComponent, h, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, test } from "vitest";
import { DataEngine } from "@vuesho/stf";
import {
  createOpenAPIRenderer,
  OperationProvider,
  useCodeUsage,
  useExampleRequests,
  useOperation,
  useResponseExamples,
  type CreateOpenAPIRendererOptions,
  type ExampleRequest,
  type OperationInfo,
  type PageOperationProps,
  type ResponseTab,
} from "@vuesho/openapi/client";
import { useAuthFields, usePlaygroundAuth, type AuthField } from "@vuesho/openapi/playground";
import { createCodeUsageGeneratorRegistry, registerDefault } from "@vuesho/openapi/requests";
import { Operation } from "../src/ui/operation";
import type {
  Document,
  HttpMethods,
  MediaTypeObject,
  OperationObject,
  ParameterObject,
  PathItemObject,
} from "../src/types";
import { documentData, museum, renderPage } from "./render";

const empty = () => null;
const components = {
  SchemaUI: empty,
  Markdown: empty,
  CodeBlock: empty,
  Heading: empty,
};

type Extend = (item: { operation: OperationObject; pathItem: PathItemObject }) => {
  operation: OperationObject;
  pathItem: PathItemObject;
};

async function render(
  path: string,
  method: HttpMethods,
  harness: () => void,
  extend?: Extend,
  document: Document | string = museum,
  options: Omit<CreateOpenAPIRendererOptions, "components"> = {},
) {
  const Harness = defineComponent({
    setup() {
      harness();
      return () => null;
    },
  });
  const OpenAPIPage = createOpenAPIRenderer({
    codeUsages: registerDefault(createCodeUsageGeneratorRegistry()),
    ...options,
    components: {
      ...components,
      Operation: (props: PageOperationProps) =>
        h(OperationProvider, { ...props, ...extend?.(props) }, () => h(Harness)),
    },
  });

  await renderPage(
    OpenAPIPage,
    { document: "api", operations: [{ path, method }] },
    await documentData(document),
  );
}

async function readOperation(path: string, method: HttpMethods) {
  let result: {
    operation: OperationInfo;
    examples: ExampleRequest[];
    selected: string | undefined;
    codeUsages: string[];
    tabs: ResponseTab[];
    curl?: string;
  };

  await render(path, method, () => {
    const { items, selected } = useExampleRequests();
    const operation = useOperation();
    result = {
      operation: operation.value,
      examples: items.value,
      selected: selected.value,
      codeUsages: Array.from(operation.value.codeUsages.map().keys()),
      tabs: useResponseExamples().value,
      curl: useCodeUsage("curl").value,
    };
  });

  return result!;
}

test("derives the operation view model", async () => {
  const { operation, examples, selected, codeUsages, tabs, curl } = await readOperation(
    "/special-events",
    "post",
  );

  expect(operation.title).toBe("Create special events");
  expect(operation.requestBody).toMatchObject({ required: true });
  expect(Object.keys(operation.requestBody!.content)).toEqual(["application/json"]);
  expect(operation.parameters).toEqual([]);
  expect(operation.security).toEqual([
    [{ key: "MuseumPlaceholderAuth", scopes: [], scheme: { type: "http", scheme: "basic" } }],
  ]);
  expect(operation.responses.map((res) => res.status)).toEqual(["200", "400", "404"]);
  expect(operation.callbacks).toEqual([]);
  expect(examples.map((item) => [item.id, item.pathname])).toEqual([
    ["default_example", "/special-events"],
    ["secondary_example", "/special-events"],
  ]);
  expect(selected).toBe("default_example");
  expect(codeUsages).toEqual(["curl", "js", "go", "python", "java", "csharp", "rust", "ruby"]);

  expect(tabs.map((tab) => [tab.code, tab.mediaType, tab.examples?.length])).toEqual([
    ["200", "application/json", 1],
    ["400", null, undefined],
    ["404", null, undefined],
  ]);
  expect(curl).toContain("https://api.fake-museum-example.com/v1/special-events");
});

test("groups parameters by location", async () => {
  const { operation, examples } = await readOperation("/special-events/{eventId}", "get");

  expect(operation.parameters.map(({ in: location, items }) => [location, items.length])).toEqual([
    ["path", 1],
  ]);
  expect(operation.requestBody).toBeUndefined();
  expect(examples[0].pathname).toMatch(/^\/special-events\/[^{]/);
});

test("operation parameters override the path item", async () => {
  let info: OperationInfo;

  await render(
    "/museum-hours",
    "get",
    () => {
      info = useOperation().value;
    },
    ({ operation, pathItem }) => ({
      operation: { ...operation, parameters: [{ name: "page", in: "query", description: "op" }] },
      pathItem: {
        ...pathItem,
        parameters: [
          { name: "page", in: "query", description: "path" },
          { name: "page", in: "header" },
        ],
      },
    }),
  );

  expect(info!.parameters).toEqual([
    { in: "query", items: [{ name: "page", in: "query", description: "op" }] },
    { in: "header", items: [{ name: "page", in: "header" }] },
  ]);
});

async function readTabs(responses: OperationObject["responses"]) {
  let tabs: ResponseTab[] = [];
  await render(
    "/museum-hours",
    "get",
    () => {
      tabs = useResponseExamples().value;
    },
    ({ operation, pathItem }) => ({ operation: { ...operation, responses }, pathItem }),
  );
  return tabs;
}

test("keeps falsy response examples", async () => {
  const tabs = await readTabs({
    "200": { description: "ok", content: { "application/json": { example: 0 } } },
  });

  expect(tabs[0].examples?.[0].sample).toBe(0);
});

test("skips response examples without a value, and keeps `null`", async () => {
  const tabs = await readTabs({
    "200": {
      description: "ok",
      content: {
        "application/json": {
          schema: { type: "object" },
          examples: {
            Default: {},
            Populated: { value: { id: "1" } },
            Data: { dataValue: { id: "2" } },
            Null: { dataValue: null },
          },
        },
      },
    },
  });

  expect(tabs[0].examples?.map((example) => example.sample)).toEqual([
    { id: "1" },
    { id: "2" },
    null,
  ]);
});

test("generated response examples leave out writeOnly properties, like the response schema", async () => {
  const tabs = await readTabs({
    "200": {
      description: "ok",
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["id", "email", "password"],
            properties: {
              id: { type: "string", readOnly: true },
              email: { type: "string" },
              password: { type: "string", writeOnly: true },
            },
          },
        },
      },
    },
  });

  expect(Object.keys(tabs[0].examples?.[0].sample as object)).toEqual(["id", "email"]);
});

test("renders request bodies of unsupported media types", async () => {
  let info: OperationInfo;
  let curl: string | undefined;

  await render(
    "/special-events",
    "post",
    () => {
      info = useOperation().value;
      curl = useCodeUsage("curl").value;
    },
    ({ operation, pathItem }) => ({
      operation: {
        ...operation,
        requestBody: {
          content: { "application/pdf": { schema: { type: "string", format: "binary" } } },
        },
      },
      pathItem,
    }),
  );

  expect(Object.keys(info!.requestBody!.content)).toEqual(["application/pdf"]);
  expect(curl).not.toContain("-d");
});

test("generates inline code samples", async () => {
  let code: string | undefined;

  await render(
    "/museum-hours",
    "get",
    () => {
      code = useCodeUsage("sdk").value;
    },
    ({ operation, pathItem }) => ({
      operation: {
        ...operation,
        "x-codeSamples": [{ lang: "js", id: "sdk", source: "client.getMuseumHours()" }],
      },
      pathItem,
    }),
  );

  expect(code).toBe("client.getMuseumHours()");
});

test("generates inline code samples from functions", async () => {
  let code: string | undefined;

  await render(
    "/museum-hours",
    "get",
    () => {
      code = useCodeUsage("sdk").value;
    },
    ({ operation, pathItem }) => ({
      operation: {
        ...operation,
        "x-codeSamples": [
          { lang: "js", id: "sdk", source: (data) => `client.get(${JSON.stringify(data.url)})` },
        ],
      },
      pathItem,
    }),
  );

  expect(code).toMatch(/^client\.get\(".+\/museum-hours.*"\)$/);
});

test("renders the operations and webhooks of a page", async () => {
  const data = await documentData(museum);
  const doc = {
    ...data.document,
    webhooks: { newExhibition: { post: { summary: "New exhibition" } } },
  };
  const rendered: string[] = [];

  const OpenAPIPage = createOpenAPIRenderer({
    components: {
      ...components,
      Operation({ type, path, method, operation, showTitle }: PageOperationProps) {
        rendered.push(`${type} ${method} ${path} ${operation.summary} ${showTitle}`);
        return null;
      },
    },
  });

  await renderPage(
    OpenAPIPage,
    {
      document: "museum",
      showTitle: true,
      operations: [{ path: "/museum-hours", method: "get" }],
      webhooks: [{ name: "newExhibition", method: "post" }],
    },
    { ...data, document: doc },
  );

  expect(rendered).toEqual([
    "operation get /museum-hours Get museum hours true",
    "webhook post /newExhibition New exhibition true",
  ]);
});

test("`generateCodeSamples` adds samples to an operation", async () => {
  let codeUsages: string[] = [];
  let code: string | undefined;
  await render(
    "/museum-hours",
    "get",
    () => {
      codeUsages = [...useOperation().value.codeUsages.map().keys()];
      code = useCodeUsage("sdk").value;
    },
    undefined,
    museum,
    {
      generateCodeSamples: ({ path, method }) => [
        { id: "sdk", lang: "js", label: "SDK", source: `client.${method}("${path}")` },
      ],
    },
  );

  const registry = ["curl", "js", "go", "python", "java", "csharp", "rust", "ruby"];
  expect(codeUsages).toEqual([...registry, "sdk", "bash"]);
  expect(code).toBe('client.get("/museum-hours")');
});

test("`mediaAdapters` encode the bodies of other media types in the code samples", async () => {
  const csv = {
    encode: (data: { body: unknown }) => String(data.body),
    generateExample: (data: { body: unknown }, ctx: { lang: string }) =>
      ctx.lang === "js" ? `const body = ${JSON.stringify(String(data.body))};` : undefined,
  };
  const document: Document = {
    openapi: "3.2.0",
    info: { title: "Import", version: "1.0.0" },
    servers: [{ url: "https://api.example.com" }],
    paths: {
      "/import": {
        post: {
          requestBody: { content: { "text/csv": { schema: { type: "string" }, example: "a,b" } } },
          responses: {},
        },
      },
    },
  };
  let js: string | undefined;
  let go: string | undefined;
  await render(
    "/import",
    "post",
    () => {
      js = useCodeUsage("js").value;
      go = useCodeUsage("go").value;
    },
    undefined,
    document,
    { mediaAdapters: { "text/csv": csv } },
  );

  expect(js).toBe(
    [
      'const body = "a,b";',
      "",
      'fetch("https://api.example.com/import", {',
      '  method: "POST",',
      "  headers: {",
      '    "Content-Type": "text/csv"',
      "  },",
      "  body",
      "})",
    ].join("\n"),
  );
  expect(go).toBe(
    [
      "package main",
      "",
      "import (",
      '  "fmt"',
      '  "io"',
      '  "net/http"',
      ")",
      "",
      "func main() {",
      '  url := "https://api.example.com/import"',
      '  req, _ := http.NewRequest("POST", url, nil)',
      "  res, _ := http.DefaultClient.Do(req)",
      "  defer res.Body.Close()",
      "  resBody, _ := io.ReadAll(res.Body)",
      "",
      "  fmt.Println(res)",
      "  fmt.Println(string(resBody))",
      "}",
    ].join("\n"),
  );
});

test("reads its document from the data route of the document", async () => {
  const Operation = ({ operation }: PageOperationProps) => h("h2", operation.summary);
  const OpenAPIPage = createOpenAPIRenderer({ components: { ...components, Operation } });
  const props = {
    document: "museum",
    operations: [{ path: "/museum-hours", method: "get" as const }],
  };

  expect(await renderPage(OpenAPIPage, props, await documentData(museum))).toContain(
    "<h2>Get museum hours</h2>",
  );
});

test("encodes auth fields with their providers", async () => {
  const engine = new DataEngine();
  const result: unknown[] = [];

  await render("/museum-hours", "get", () => {
    const { operation } = useOperation().value;
    const page = usePlaygroundAuth().stf.dataEngine;
    const builtin = useAuthFields(engine, { operation });
    const custom = useAuthFields(engine, {
      operation,
      providers: [
        {
          on: "MuseumPlaceholderAuth",
          onRequest(data, value) {
            data.header["X-Token"] = value;
          },
        },
      ],
    });

    page.update(["auth", "MuseumPlaceholderAuth"], { username: "a", password: "b" });
    result.push(
      builtin.fields.value[0].fieldName,
      custom.fields.value[0].defaultValue,
      builtin.mapValues({ header: {} }),
    );
    page.update(["auth", "MuseumPlaceholderAuth"], "token");
    result.push(custom.mapValues({ header: {} }));
  });

  expect(result).toEqual([
    ["auth", "MuseumPlaceholderAuth"],
    { username: "", password: "" },
    { header: { Authorization: `Basic ${btoa("a:b")}` } },
    { header: { "X-Token": "token" } },
  ]);
});

test("example requests start with the auth of playgrounds", async () => {
  let curl: string | undefined;
  let header: unknown;

  await render(
    "/museum-hours",
    "get",
    () => {
      curl = useCodeUsage("curl").value;
      header = useExampleRequests().items.value[0]!.data.header;
    },
    undefined,
    museum,
    {
      playground: {
        authProviders: [
          {
            on: "MuseumPlaceholderAuth",
            onRequest(data) {
              data.header["X-API-Key"] = "YOUR-API-KEY";
            },
          },
        ],
      },
    },
  );

  expect(curl).toContain(`-H 'X-API-Key: YOUR-API-KEY'`);
  expect(header).toEqual({});
});

test("the built-in providers render the rows of their schemes with the `Value` they receive", async () => {
  let field: AuthField | undefined;
  await render("/museum-hours", "get", () => {
    const { operation } = useOperation().value;
    field = useAuthFields(new DataEngine(), { operation }).fields.value[0];
  });

  const rows: unknown[] = [];
  const Value = (props: object) => {
    rows.push(props);
    return null;
  };
  await renderToString(h(field!.provider.render!, { field: field!, Value, Panel: () => null }));

  expect(rows).toEqual([
    {
      name: "username",
      type: "basic",
      description: undefined,
      path: "username",
      schema: { type: "string" },
    },
    { name: "password", path: "password" },
  ]);
});

test("operations of methods `fetch()` forbids have no playground", async () => {
  const Playground: Component = (props: { method: string }) => h("i", `playground ${props.method}`);
  const OpenAPIPage = createOpenAPIRenderer({
    components: { ...components, Operation, Playground },
  });
  const bundled: Document = {
    openapi: "3.2.0",
    info: { title: "Trace", version: "1.0.0" },
    paths: {
      "/products": {
        query: { responses: {} },
        trace: { responses: {} },
      },
    },
  };
  const html = await renderPage(
    OpenAPIPage,
    {
      document: "trace",
      operations: [
        { path: "/products", method: "query" },
        { path: "/products", method: "trace" },
      ],
    },
    await documentData(bundled),
  );

  expect(html).toContain("playground query");
  expect(html).not.toContain("playground trace");
});

test("lists parameters described with `content`", async () => {
  const SchemaUI = (props: { client: { name?: string } }) => h("i", props.client.name);
  const OpenAPIPage = createOpenAPIRenderer({
    components: { ...components, Operation, SchemaUI, Playground: () => null },
  });
  const bundled: Document = {
    openapi: "3.2.0",
    info: { title: "Search", version: "1.0.0" },
    paths: {
      "/products": {
        get: {
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer" } },
            {
              name: "filter",
              in: "query",
              required: true,
              content: { "application/json": { schema: { type: "object" } } },
            },
          ],
          responses: {},
        },
      },
    },
  };
  const html = await renderPage(
    OpenAPIPage,
    { document: "search", operations: [{ path: "/products", method: "get" }] },
    await documentData(bundled),
  );

  expect(html).toContain("<i>limit</i>");
  expect(html).toContain("<i>filter</i>");
});

describe("the example requests of an operation", () => {
  const petId: ParameterObject = {
    name: "petId",
    in: "path",
    required: true,
    schema: { type: "string" },
    examples: {
      cat: { value: "tom" },
      dog: { value: "rex" },
      "": { value: "nemo" },
    },
  };

  const pets = (examples: Record<string, { value: unknown }>): Document => ({
    openapi: "3.2.0",
    info: { title: "Pets", version: "1.0.0" },
    paths: {
      "/pets/{petId}": {
        put: {
          parameters: [petId],
          requestBody: {
            content: { "application/json": { schema: { type: "object" }, examples } },
          },
          responses: {},
        },
      },
    },
  });

  async function examplesOf(
    document: Document,
    path = "/pets/{petId}",
    method: HttpMethods = "put",
  ) {
    let items: ExampleRequest[] = [];
    await render(
      path,
      method,
      () => void (items = useExampleRequests().items.value),
      undefined,
      document,
    );
    return items;
  }

  test("each takes the example of a parameter with its key", async () => {
    const items = await examplesOf(
      pets({ cat: { value: {} }, dog: { value: {} }, "": { value: {} } }),
    );
    expect(items.map((item) => [item.id, item.pathname])).toEqual([
      ["cat", "/pets/tom"],
      ["dog", "/pets/rex"],
      ["", "/pets/nemo"],
    ]);
  });

  test.each([false, 0, "", null])("keeps the JSON body example %j", async (example) => {
    const document: Document = {
      openapi: "3.2.0",
      info: { title: "Flags", version: "1.0.0" },
      paths: {
        "/flag": {
          put: {
            requestBody: {
              content: {
                "application/json": {
                  schema: { type: ["boolean", "integer", "string", "null"] },
                  example,
                },
              },
            },
            responses: {},
          },
        },
      },
    };
    let item: ExampleRequest | undefined;
    let curl: string | undefined;
    let js: string | undefined;
    await render(
      "/flag",
      "put",
      () => {
        item = useExampleRequests().items.value[0];
        curl = useCodeUsage("curl").value;
        js = useCodeUsage("js").value;
      },
      undefined,
      document,
    );

    const text = JSON.stringify(example);
    expect(item!.data.body).toBe(example);
    expect(curl).toContain(`-d '${text}'`);
    expect(js).toContain(`const body = JSON.stringify(${text})`);
  });

  test("the example of a body under an empty key is an example request", async () => {
    const [item] = await examplesOf(pets({ "": { value: { name: "nemo" } } }));
    expect(item!.data.body).toEqual({ name: "nemo" });
  });

  test("without an example of a parameter with its key, each takes the first one", async () => {
    const items = await examplesOf(pets({ bird: { value: {} }, constructor: { value: {} } }));
    expect(items.map((item) => [item.id, item.pathname])).toEqual([
      ["bird", "/pets/tom"],
      ["constructor", "/pets/tom"],
    ]);
  });

  test("a body leaves out the read-only properties for every method", async () => {
    for (const method of ["get", "query", "post"] as const) {
      const document: Document = {
        openapi: "3.2.0",
        info: { title: "Search", version: "1.0.0" },
        paths: {
          "/search": {
            [method]: {
              requestBody: {
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      required: ["id", "q", "secret"],
                      properties: {
                        id: { type: "string", readOnly: true },
                        q: { type: "string" },
                        secret: { type: "string", writeOnly: true },
                      },
                    },
                  },
                },
              },
              responses: {},
            },
          },
        },
      };
      const [item] = await examplesOf(document, "/search", method);
      expect(item!.data.body, method).toEqual({ q: "string", secret: "string" });
    }
  });
});

test("the content of a media type with only `itemSchema` is the array of its items", async () => {
  const itemSchema: MediaTypeObject["itemSchema"] = {
    type: "object",
    required: ["event", "data"],
    properties: { event: { const: "tick" }, data: { type: "string" } },
  };
  let info: OperationInfo;
  let tabs: ResponseTab[] = [];
  let curl: string | undefined;

  await render(
    "/special-events",
    "post",
    () => {
      info = useOperation().value;
      tabs = useResponseExamples().value;
      curl = useCodeUsage("curl").value;
    },
    ({ operation, pathItem }) => ({
      operation: {
        ...operation,
        requestBody: { content: { "application/x-ndjson": { itemSchema } } },
        responses: {
          "200": { description: "ok", content: { "text/event-stream": { itemSchema } } },
        },
      },
      pathItem,
    }),
  );

  expect(info!.requestBody!.content["application/x-ndjson"]!.schema).toEqual({
    type: "array",
    items: itemSchema,
  });
  expect(tabs[0]!.examples?.[0]!.sample).toEqual([{ event: "tick", data: "string" }]);
  expect(curl).toContain('{"event":"tick","data":"string"}');
});
