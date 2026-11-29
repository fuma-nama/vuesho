// The options of `createOpenAPIPage()` and the parts that `components` replaces, as the server renders a page.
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

/** A document with an operation and a webhook. */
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

/** The ids of the headings a page renders, in order. */
const headingIds = (html: string) =>
  [...html.matchAll(/<h\d[^>]* id="([^"]+)"/g)].map((match) => match[1]);

test("`showResponseSchema: false` leaves out the fields of the responses", async () => {
  expect(headingIds(await render(createOpenAPIPage()))).toEqual(["request-body", "response-body"]);
  expect(headingIds(await render(createOpenAPIPage({ showResponseSchema: false })))).toEqual([
    "request-body",
  ]);
});

/** A layout that renders its slots in the order of `names`, each in an element that names it. */
const layoutOf =
  <P = object>(layout: string, names: string[]): FunctionalComponent<P> =>
  (_props, { slots }) =>
    h(
      "section",
      { "data-layout": layout },
      names.map((name) => h("div", { "data-slot": name }, slots[name]?.())),
    );

/** The layouts, the slots and the ids of the headings that a page rendered, in order. */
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
          // The webhooks first, which the default layout renders last.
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
  // The text of the link of a heading, after the marks of the fragments of its slots.
  const heading = (id: string) =>
    new RegExp(`id="${id}"[^>]*><a[^>]*>(?:<!--[^>]*-->)*([^<]*)`).exec(html)?.[1];
  const { ja } = openapiPlugin().translations as Record<string, Record<string, string>>;
  expect([heading("authorization"), heading("request-body"), heading("response-body")]).toEqual([
    ja!["Authorization(operation page)"],
    ja!["Request Body(operation page)"],
    ja!["Response Body(operation page)"],
  ]);
});
