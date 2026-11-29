import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createSite, recommendedPreset, type Source } from "vuesho/config";
import { createContentApp, createContentSite } from "@vuesho/testing/app";
import { fetchContent, fetchSentPage, serve } from "@vuesho/testing/serve";
import {
  createOpenAPI,
  openapiPlugin,
  type OpenAPIPageProps,
  type OpenAPIPluginOptions,
} from "../src";
import { methodColors } from "../src/ui/components/method-label/colors";
import { MethodLabel } from "../src/ui/components/method-label";
import { badgeVariants } from "@vuesho/api-docs/ui/components/badge";
import type { Document } from "../src/types";
import type { OpenAPIDocumentData } from "../src/route";
import { openapiEntry } from "./render";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const museum = path.join(cwd, "fixtures/museum.yaml");

/** A document whose descriptions are Markdown, HTML and expressions of the template syntax. */
const notes: Document = {
  openapi: "3.2.0",
  info: {
    title: "Notes",
    version: "1.0.0",
    description: "The **notes** API.\n\n- one\n- two",
  },
  servers: [{ url: "https://api.example.com/v1" }],
  paths: {
    "/notes": {
      get: {
        operationId: "listNotes",
        summary: "List notes",
        tags: ["notes"],
        description: "Lists **notes** <script>alert(1)</script> by {{ owner }}.",
        parameters: [
          {
            name: "limit",
            in: "query",
            description: "How many notes.",
            schema: { type: "object", example: { description: "**data**, not Markdown" } },
          },
        ],
        responses: {
          "200": {
            description: "The notes.",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/Note" },
                },
              },
            },
          },
        },
      },
      post: {
        operationId: "createNote",
        summary: "Create a note",
        tags: ["notes"],
        deprecated: true,
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/Note" } },
          },
        },
        responses: { "201": { description: "Created." } },
        callbacks: {
          noteReady: {
            "{$request.body#/callbackUrl}": {
              post: {
                summary: "Note ready",
                description: "Sent once the note is saved.",
                responses: { "200": { description: "Received." } },
              },
            },
          },
        },
      },
    },
  },
  webhooks: {
    noteCreated: {
      post: {
        operationId: "noteCreated",
        summary: "Note created",
        requestBody: {
          content: { "application/json": { schema: { $ref: "#/components/schemas/Note" } } },
        },
        responses: { "200": { description: "Received." } },
      },
    },
  },
  components: {
    schemas: {
      Note: {
        type: "object",
        required: ["text"],
        properties: {
          id: { type: "string", readOnly: true },
          text: { type: "string", description: "The text, in `Markdown`." },
        },
      },
    },
  },
};

function siteOf(
  options: {
    dynamic?: boolean;
    badges?: boolean;
    per?: "operation" | "tag" | "file";
  } = {},
) {
  const openapi = createOpenAPI({ input: { museum, notes } });
  const sourceOptions = { per: options.per };
  const source = options.dynamic
    ? openapi.dynamicSource(sourceOptions)
    : openapi.staticSource(sourceOptions);
  return async () => {
    const content = (await source) as Source;
    const app = createSite(content).plugins(
      openapiPlugin({ badges: options.badges }),
      recommendedPreset(),
    );
    return serve(app);
  };
}

describe("a static source", async () => {
  const get = await siteOf()();

  test("a page has the body of the theme, with the props of the operations, its data and its table of contents", async () => {
    const content = await fetchContent(get, "/listNotes");
    expect(content.pageData).toMatchObject({ title: "List notes", full: true });
    expect(content.data).toEqual({
      title: "List notes",
      description: "Lists **notes** <script>alert(1)</script> by {{ owner }}.",
      full: true,
    });
    expect(content.body).toEqual({
      type: "openapi",
      props: {
        document: "notes",
        operations: [{ path: "/notes", method: "get" }],
        showDescription: false,
      } satisfies OpenAPIPageProps,
    });
    expect(content.pageData.dataRoutes).toEqual(["/_openapi/notes.json"]);
    expect(content.toc).toEqual([]);
  });

  test("each document has a shared data route, which a build generates", async () => {
    const response = await get("/_openapi/notes.json");
    expect(response.status).toBe(200);
    const value = (await response.json()) as OpenAPIDocumentData;
    expect(value.document.info?.title).toBe("Notes");
    expect(Object.keys(value)).toEqual(["document"]);

    const { files } = await get.build();
    expect(files.has("/_openapi/notes.json")).toBe(true);
    expect(files.has("/_openapi/museum.json")).toBe(true);
  });

  test("the page tree has the badges of the methods, webhooks and deprecated operations", async () => {
    const site = await get.siteData();
    const pages = (site.tree.data as { children: { url: string; name: string }[] }).children;
    const names = Object.fromEntries(pages.map((page) => [page.url, page.name]));
    // The badge of a method is `MethodLabel`, as on the page of the operation.
    const label = (method: string) =>
      renderToString(h(MethodLabel, { method, class: "ms-auto text-xs text-nowrap" }));

    expect(names["/listNotes"]).toBe(`<!--[-->List notes ${await label("get")}<!--]-->`);
    expect(names["/updateSpecialEvent"]).toBe(
      `<!--[-->Update special event ${await label("patch")}<!--]-->`,
    );
    expect(names["/createNote"]).toBe(
      `<!--[--><span class="fd-page-tree-item-name line-through">Create a note</span> ${await label("post")}<!--]-->`,
    );
    expect(names["/noteCreated"]).toBe(
      '<!--[-->Note created <span class="ms-auto border border-current px-1 rounded-lg text-xs text-nowrap font-mono">Webhook</span><!--]-->',
    );
  });

  test("the stylesheet of the plugin lists the classes of every badge, which the sidebar of any page shows", async () => {
    const site = await get.siteData();
    const classes = new Set(
      [
        ...[...JSON.stringify(site.tree).matchAll(/class=\\"([^"\\]+)\\"/g)].map(([, own]) => own!),
        ...Object.values(methodColors).map((color) => badgeVariants({ color })),
      ].flatMap((own) => own.split(" ")),
    );
    classes.delete("fd-page-tree-item-name");
    // The stylesheet of the plugin imports the lists of `@vuesho/openapi` and `@vuesho/api-docs`, which the build of
    // a site compiles.
    const listed = new Set(
      ["../dist/classes.css", "../../api-docs/dist/classes.css"].flatMap((file) =>
        (
          JSON.parse(
            /@source inline\((".*")\)/.exec(
              readFileSync(new URL(file, import.meta.url), "utf8"),
            )![1]!,
          ) as string
        ).split(" "),
      ),
    );
    for (const name of classes) expect(listed, name).toContain(name);
  });

  test("the Markdown of a page and `llms-full.txt` have the operations, with their types", async () => {
    const markdown = await (await get("/listNotes.md")).text();
    expect(markdown).toContain("# List notes");
    expect(markdown).toContain("`GET /notes`");
    expect(markdown).toContain("## Servers\n\n- `https://api.example.com/v1`");
    expect(markdown).toContain("## Query Parameters\n\n- `limit` (`object`): How many notes.");
    expect(markdown).toContain("type ListNotesResponse200 =");

    const create = await (await get("/createNote.md")).text();
    expect(create).toContain("Deprecated.");
    expect(create).toContain(
      "## Request Body\n\nRequired.\n\n- `application/json`: `CreateNoteRequestBody`",
    );
    // A request leaves out the read-only properties.
    expect(create).not.toContain("readonly id");
    expect(create).toContain(
      "## Callbacks\n\n### noteReady\n\n`POST {$request.body#/callbackUrl}`\n\nNote ready\n\nSent once the note is saved.",
    );

    const full = await (await get("/llms-full.txt")).text();
    expect(full).toContain("`GET /notes`");
    expect(full).toContain("A webhook: Notes sends `POST` requests to you.");
  });
});

test("a page of several operations shows their descriptions in its body, and the Markdown has them", async () => {
  const get = await siteOf({ per: "file" })();
  const content = await fetchContent(get, "/notes");
  expect(content.body).toMatchObject({ props: { showDescription: true } });
  expect(await (await get("/notes.md")).text()).toContain(
    "Lists **notes** <script>alert(1)</script> by {{ owner }}.",
  );
});

test("the search records have the descriptions of the operations, and the titles on a page of several", async () => {
  const get = await siteOf({ dynamic: true, per: "tag" })();
  const search = (query: string) => get.search(query);
  // A description is a text under the heading of its operation.
  expect(await search("upcoming")).toEqual([
    { id: "/operations", type: "page", content: "Operations", url: "/operations" },
    {
      id: "/operations#2",
      type: "text",
      content: "Get upcoming museum operating hours",
      url: "/operations#get-museum-hours",
    },
    { id: "/events", type: "page", content: "Events", url: "/events" },
    {
      id: "/events#6",
      type: "text",
      content: "Return a list of upcoming special events at the museum.",
      url: "/events#list-special-events",
    },
  ]);
  // The title of an operation is a heading of the page of its tag.
  expect(await search("QR")).toEqual([
    { id: "/tickets", type: "page", content: "Tickets", url: "/tickets" },
    {
      id: "/tickets#2",
      type: "heading",
      content: "Get ticket QR code",
      url: "/tickets#get-ticket-qr-code",
    },
    {
      id: "/tickets#4",
      type: "text",
      content: "Return an image of your ticket with scannable QR code. Used for event entry.",
      url: "/tickets#get-ticket-qr-code",
    },
  ]);
});

test("`badges: false` leaves the page tree as the source gives it", async () => {
  const get = await siteOf({ badges: false })();
  const site = await get.siteData();
  expect(JSON.stringify(site.tree.data)).toContain('"name":"Create a note"');
  expect(JSON.stringify(site.tree.data)).not.toContain("line-through");
});

/** A document of one operation, whose response and server name the document. */
const named = (name: string): Document => ({
  openapi: "3.2.0",
  info: { title: name, version: "1.0.0" },
  servers: [{ url: `https://${name}.example.com` }],
  paths: {
    "/a": {
      get: {
        operationId: "getA",
        summary: "Get A",
        responses: { "200": { description: `The A of ${name}.` } },
      },
    },
  },
});

test("the documents of two `createOpenAPI()` that share an ID render on the pages of their own sources", async () => {
  const one = createOpenAPI({ input: { api: named("one") } });
  const two = createOpenAPI({ input: { api: named("two") } });
  const get = serve(
    createSite({
      one: await one.staticSource({ baseDir: "one" }),
      two: await two.staticSource({ baseDir: "two" }),
    }).plugins(openapiPlugin(), recommendedPreset()),
  );
  for (const name of ["one", "two"]) {
    const page = await fetchSentPage(get, `/${name}/getA`);
    expect(page.content.body).toMatchObject({ props: { document: "api", source: name } });
    expect(page.content.pageData.dataRoutes).toEqual([`/_openapi/${name}/api.json`]);
    const { app } = await createContentApp(openapiEntry(), page.content, page.data);
    const html = await renderToString(app);
    expect(html).toContain(`The A of ${name}.`);
    expect(html).not.toContain(`The A of ${name === "one" ? "two" : "one"}.`);
  }
  const { files } = await get.build();
  expect(
    [...files.keys()]
      .filter((file) => file.endsWith(".json") && file.startsWith("/_openapi/"))
      .sort(),
  ).toEqual(["/_openapi/one/api.json", "/_openapi/two/api.json"]);
});

test("`<OpenAPIPage>` outside the pages of the document reads it with `source`, which a site of several sources needs", async () => {
  const openapi = createOpenAPI({ input: { api: named("one") } });
  // A page of the docs whose body is `<OpenAPIPage>`, as a Markdown page renders it.
  const siteWith = async (props: OpenAPIPageProps) =>
    serve(
      createSite({
        docs: { files: [{ type: "page", path: "guide.md", data: { title: "Guide" } }] },
        api: await openapi.staticSource({ baseDir: "api" }),
      }).plugins(openapiPlugin(), {
        name: "markdown",
        getPageBody: (page) => (page.type === "docs" ? { type: "openapi", props } : undefined),
      }),
      { app: createContentSite(openapiEntry()) },
    );
  const operations = [{ path: "/a", method: "get" as const }];

  const get = await siteWith({ document: "api", source: "api", operations });
  expect(await (await get("/guide")).text()).toContain("The A of one.");

  const missing = await siteWith({ document: "api", operations });
  await expect(missing("/guide")).rejects.toThrow(
    '`<OpenAPIPage>` reads the document "api" from "/_openapi/api.json", which no source serves: on a site of several sources, pass `source`, the key of the source whose pages have the document.',
  );
});

describe("the proxy and OAuth", () => {
  const upstream = createServer((req, res) => res.end(JSON.stringify({ path: req.url })));
  const listening = new Promise<number>((resolve) =>
    upstream.listen(0, () => resolve((upstream.address() as AddressInfo).port)),
  );
  afterAll(() => upstream.close());

  async function proxySite(options: OpenAPIPluginOptions["proxy"], output?: { static: boolean }) {
    const port = await listening;
    const openapi = createOpenAPI({
      input: {
        api: {
          openapi: "3.2.0",
          info: { title: "API", version: "1.0.0" },
          servers: [{ url: `http://localhost:${port}` }],
          paths: { "/a": { get: { operationId: "getA" } } },
        },
      },
    });
    const app = createSite(await openapi.staticSource()).plugins(
      openapiPlugin({ proxy: options, oauth: true }),
    );
    return { port, get: serve(app, { base: "/base/", static: output?.static }) };
  }

  test("the proxy is a route of the site, which the data route names", async () => {
    const port = await listening;
    const { get } = await proxySite({ allowedOrigins: [`http://localhost:${port}`] });
    const res = await get(
      `/base/_openapi/proxy?url=${encodeURIComponent(`http://localhost:${port}/a?b=1`)}`,
    );
    expect(await res.json()).toEqual({ path: "/a?b=1" });
    expect(res.headers.get("content-security-policy")).toBe("sandbox");
    const refused = await get(
      `/base/_openapi/proxy?url=${encodeURIComponent("https://example.com")}`,
    );
    expect(refused.status).toBe(400);

    // By default, a server on the machine of the site is refused, since readers of the site would reach it.
    const byDefault = (await proxySite(true)).get;
    const local = await byDefault(
      `/base/_openapi/proxy?url=${encodeURIComponent(`http://localhost:${port}/a`)}`,
    );
    expect(local.status).toBe(400);

    const value = await (await get("/base/_openapi/api.json")).json();
    expect(value).toMatchObject({
      proxyUrl: "/base/_openapi/proxy",
      oauthRedirectUrl: "/base/_openapi/oauth.html",
    });
  });

  test("by default, the proxy reaches the servers of the documents of every source", async () => {
    const one = createOpenAPI({ input: { api: named("one") } });
    const two = createOpenAPI({ input: { api: named("two") } });
    // The filter refuses every request that the origins allow, so the proxy sends none.
    const get = serve(
      createSite({
        one: await one.staticSource({ baseDir: "one" }),
        two: await two.staticSource({ baseDir: "two" }),
      }).plugins(openapiPlugin({ proxy: { filterRequest: () => false } })),
    );
    const proxy = (url: string) => get(`/_openapi/proxy?url=${encodeURIComponent(url)}`);
    expect((await proxy("https://one.example.com/a")).status).toBe(403);
    expect((await proxy("https://two.example.com/a")).status).toBe(403);
    expect((await proxy("https://three.example.com/a")).status).toBe(400);
  });

  test("a static output fails on the proxy, which needs a server", async () => {
    const { get } = await proxySite({ path: "/api/proxy" }, { static: true });
    await expect(get.build()).rejects.toThrow(
      'The API route "/api/proxy" of the plugin "openapi" renders on demand',
    );
  });

  test("`proxy: { url }` names a proxy served elsewhere, and the site has no route", async () => {
    const { get } = await proxySite({ url: "https://proxy.example.com" }, { static: true });
    const { files } = await get.build();
    const value = JSON.parse(
      new TextDecoder().decode(files.get("/_openapi/api.json") as Uint8Array),
    );
    expect(value.proxyUrl).toBe("https://proxy.example.com");
    // The build writes the data route and the OAuth page, and no proxy.
    expect([...files.keys()].filter((file) => file.startsWith("/_openapi/")).sort()).toEqual([
      "/_openapi/api.json",
      "/_openapi/oauth.html",
      "/_openapi/oauth.js",
    ]);
  });
});
