// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h, type Component } from "vue";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import type { Document } from "../src/types";
import { createOpenAPIPage } from "../src/ui";
import { OpenAPIPage } from "../src/ui/press";
import { documentData, documentDataPath } from "./render";

stubBrowser();
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const search: Document = {
  openapi: "3.2.0",
  info: { title: "Search", version: "1.0.0" },
  servers: [{ url: "https://api.example.com/v1" }, { url: "https://us.example.com" }],
  paths: {
    "/search": {
      query: {
        operationId: "search",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["q"],
                properties: { q: { type: "string", examples: ["vue"] } },
              },
            },
          },
        },
        responses: { "200": { description: "The results." } },
      },
    },
  },
};

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((each) => each.textContent?.trim() === text);
const dialog = () => document.querySelector('[role="dialog"]')!;

async function openPlayground(Page: Component, extra: { proxyUrl?: string } = {}) {
  const requests: [string, RequestInit][] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    requests.push([String(url), init]);
    return new Response(JSON.stringify({ results: ["vuesho"] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  const data = { ...(await documentData(search)), ...extra };
  const { provide } = await createTestState({ data: { [documentDataPath("search")]: data } });
  const app = createApp({
    render: () =>
      h(Page, { document: "search", operations: [{ path: "/search", method: "query" }] }),
  });
  provide(app);
  mount(app);

  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Try in Playground")).toBeDefined());
  button("Try in Playground")!.click();
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(sendButton()?.textContent).toContain("Send"));
  return requests;
}

const sendButton = () =>
  document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]');

async function sendRequest(Page: Component, extra: { proxyUrl?: string } = {}) {
  const requests = await openPlayground(Page, extra);
  sendButton()!.click();

  await vi.waitFor(() => expect(requests).toHaveLength(1));
  const [url, init] = requests[0]!;
  return {
    url,
    init: {
      method: init.method,
      credentials: init.credentials,
      headers: Object.fromEntries(init.headers as Headers),
      body: init.body,
    },
  };
}

test("the playground sends a QUERY request through the proxy, with the method in `method`, and shows the response", async () => {
  const { url, init } = await sendRequest(OpenAPIPage, { proxyUrl: "/_openapi/proxy" });
  const proxy = new URL("/_openapi/proxy", location.href);
  proxy.search = new URLSearchParams({
    url: "https://api.example.com/v1/search",
    cookie: "",
    method: "QUERY",
  }).toString();
  expect(url).toBe(proxy.href);
  expect(init).toEqual({
    method: "POST",
    credentials: "omit",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ q: "vue" }),
  });

  const body = JSON.stringify({ results: ["vuesho"] }, null, 2);
  await vi.waitFor(() => expect(dialog().textContent).toContain(body));
  expect(dialog().textContent).toMatch(/200\s+OK\d+ ms · 22 BBodyHeaders1Copy Text\{/);
});

test("without a proxy, the request goes to the server the reader picked, kept under `storageKeyPrefix`", async () => {
  const picked = { url: "https://us.example.com", variables: {} };
  localStorage.setItem("shop-server-url", JSON.stringify(picked));

  const { url, init } = await sendRequest(createOpenAPIPage({ storageKeyPrefix: "shop-" }));
  expect(url).toBe("https://us.example.com/search");
  expect(init).toEqual({
    method: "QUERY",
    credentials: undefined,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ q: "vue" }),
  });
});

test("a page with the default `storageKeyPrefix` doesn't read the server kept under another one", async () => {
  localStorage.setItem(
    "shop-server-url",
    JSON.stringify({ url: "https://us.example.com", variables: {} }),
  );

  expect((await sendRequest(OpenAPIPage)).url).toBe("https://api.example.com/v1/search");
});

test("the playground doesn't send a JSON body that doesn't parse, and points to it", async () => {
  const requests = await openPlayground(OpenAPIPage);
  [...dialog().querySelectorAll('[role="tab"]')]
    .find((each) => each.textContent?.trim() === "JSON")!
    .dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
  await vi.waitFor(() =>
    expect(dialog().querySelector("textarea[data-json-editor]")).not.toBeNull(),
  );
  const editor = dialog().querySelector<HTMLTextAreaElement>("textarea[data-json-editor]")!;
  editor.value = '{ "q": ';
  editor.dispatchEvent(new Event("input"));
  await vi.waitFor(() => expect(editor.validity.valid).toBe(false));

  sendButton()!.click();
  await vi.waitFor(() => expect(document.activeElement).toBe(editor));
  expect(requests).toEqual([]);
});
