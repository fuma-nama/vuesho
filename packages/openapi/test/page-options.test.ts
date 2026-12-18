import { expect, test } from "vitest";
import { defineComponent, h, type FunctionalComponent, type PropType } from "vue";
import { createSite } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { createContentSite } from "@vuesho/testing/app";
import { serve } from "@vuesho/testing/serve";
import {
  createOpenAPI,
  openapiPlugin,
  type Document,
  type OperationItem,
  type WebhookItem,
} from "../src";
import type { OperationLayoutProps } from "../src/client";
import { createOpenAPIPage } from "../src/ui";
import { documentData, museum, openapiEntry, renderPage } from "./render";

const notes: Document = {
  openapi: "3.2.0",
  info: { title: "Notes", version: "1.0.0" },
  servers: [{ url: "https://api.example.com" }],
  paths: {
    "/notes": {
      post: {
        operationId: "createNote",
        summary: "Create a note",
        requestBody: {
          content: {
            "application/json": {
              schema: { type: "object", properties: { text: { type: "string" } } },
            },
          },
        },
        responses: {
          "201": {
            description: "Created.",
            content: {
              "application/json": {
                schema: { type: "object", properties: { id: { type: "string" } } },
              },
            },
          },
        },
      },
    },
  },
  webhooks: {
    noteCreated: { post: { summary: "Note created", responses: { "200": { description: "OK" } } } },
  },
};

const createNote = { path: "/notes", method: "post" as const };
const noteCreated = { name: "noteCreated", method: "post" as const };

async function render(
  Page: Parameters<typeof renderPage>[0],
  props: Parameters<typeof renderPage>[1] = {
    document: "notes",
    operations: [createNote],
  },
) {
  return renderPage(Page, props, await documentData(notes));
}

const headingIds = (html: string) =>
  [...html.matchAll(/<h\d[^>]* id="([^"]+)"/g)].map((match) => match[1]);

test("`showResponseSchema: false` leaves out the fields of the responses", async () => {
  expect(headingIds(await render(createOpenAPIPage()))).toEqual(["request-body", "response-body"]);
  expect(headingIds(await render(createOpenAPIPage({ showResponseSchema: false })))).toEqual([
    "request-body",
  ]);
});

test("the description of an operation follows its title, before the endpoint bar", async () => {
  const described: Document = {
    ...notes,
    paths: {
      "/notes": { post: { ...notes.paths!["/notes"]!.post!, description: "Writes a note." } },
    },
  };
  const html = await renderPage(
    createOpenAPIPage(),
    { document: "notes", showTitle: true, showDescription: true, operations: [createNote] },
    await documentData(described),
  );
  const title = html.indexOf('<div class="mb-4 flex gap-2 items-center justify-between">');
  const description = html.indexOf("Writes a note.");

  expect(html).toContain('<div class="min-w-0 flex-1 prose-no-margin">');
  expect(title).toBeGreaterThan(-1);
  expect(description).toBeGreaterThan(title);
  expect(description).toBeLessThan(html.indexOf("not-prose flex min-h-11 items-center"));
});

const layoutOf =
  <P = object>(layout: string, names: string[]): FunctionalComponent<P> =>
  (_props, { slots }) =>
    h(
      "section",
      { "data-layout": layout },
      names.map((name) => h("div", { "data-slot": name }, slots[name]?.())),
    );

const slotsOf = (html: string) =>
  [...html.matchAll(/data-(layout|slot)="([^"]+)"|<h\d[^>]* id="([^"]+)"/g)].map((match) =>
    match[3] ? `#${match[3]}` : `${match[1]}:${match[2]}`,
  );

test("the layouts of `components` receive the parts of the page as slots, in the order they render them", async () => {
  const Layout = defineComponent({
    props: {
      operations: Array as PropType<OperationItem[]>,
      webhooks: Array as PropType<WebhookItem[]>,
    },
    setup:
      (props, { slots }) =>
      () =>
        h("main", { "data-layout": "page" }, [
          ...(props.webhooks ?? []).map((item) => slots.webhook?.({ item })),
          ...(props.operations ?? []).map((item) => slots.operation?.({ item })),
        ]),
  });
  const Page = createOpenAPIPage({
    components: {
      Layout,
      OperationLayout: layoutOf<OperationLayoutProps>("operation", [
        "body",
        "header",
        "api-example",
        "responses",
      ]),
      WebhookLayout: layoutOf("webhook", ["requests", "header"]),
      APIExampleLayout: layoutOf("example", ["response-tabs", "usage-tabs"]),
    },
  });
  const html = await render(Page, {
    document: "notes",
    showTitle: true,
    operations: [createNote],
    webhooks: [noteCreated],
  });

  expect(slotsOf(html)).toEqual([
    "layout:page",
    "layout:webhook",
    "slot:requests",
    "slot:header",
    "#note-created",
    "layout:operation",
    "slot:body",
    "#request-body",
    "slot:header",
    "#create-a-note",
    "slot:api-example",
    "layout:example",
    "slot:response-tabs",
    "slot:usage-tabs",
    "slot:responses",
    "#response-body",
  ]);
});

test("a page of a `ja` site has the texts of the UI in Japanese", async () => {
  const openapi = createOpenAPI({ input: { museum } });
  const site = createSite(await openapi.staticSource(), {
    i18n: defineI18n({ languages: ["ja"], defaultLanguage: "ja" }),
  }).plugins(openapiPlugin());
  const get = serve(site, { app: createContentSite(openapiEntry()) });
  const html = await (await get("/ja/createSpecialEvent")).text();
  const heading = (id: string) =>
    new RegExp(`id="${id}"[^>]*><a[^>]*>(?:<!--[^>]*-->)*([^<]*)`).exec(html)?.[1];
  const load = openapiPlugin().translations!.ja as () => Promise<Record<string, string>>;
  const ja = await load();
  expect([heading("authorization"), heading("request-body"), heading("response-body")]).toEqual([
    ja["Authorization(operation page)"],
    ja["Request Body(operation page)"],
    ja["Response Body(operation page)"],
  ]);
});
