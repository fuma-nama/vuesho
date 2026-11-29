// @vitest-environment jsdom
// The playground of an operation sends its request from the browser, through the proxy that the data route of the
// document names, and shows the response.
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

/** An operation of the method QUERY of OpenAPI 3.2, which has a body. */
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

/**
 * Mounts `Page` with the operation of `search`, sends its request from the playground, and gives the request that
 * `fetch` received.
 */
async function sendRequest(Page: Component, extra: { proxyUrl?: string } = {}) {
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

  // The trigger is in the chunk of the playground, which the page imports once it renders.
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Try in Playground")).toBeDefined());
  button("Try in Playground")!.click();
  await vi.dynamicImportSettled();
  const send = () =>
    document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]');
  await vi.waitFor(() => expect(send()?.textContent).toContain("Send"));
  send()!.click();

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

  // The status, the time it took, the size and the body, formatted.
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
