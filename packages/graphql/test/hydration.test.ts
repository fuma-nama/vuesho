// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { endpoint, Page } from "./hydration/page";
import { graphqlEntry } from "./entry";

setupHydration();

const site = createContentSite(graphqlEntry(Page));

function button(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find((item) =>
    item.textContent?.includes(label),
  );
  expect(found, label).toBeDefined();
  return found!;
}

async function openPlayground(container: HTMLElement, title: string): Promise<HTMLElement> {
  button(container, "Try in Playground").click();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(title),
  );
  return document.querySelector<HTMLElement>('[role="dialog"]')!;
}

async function withFetch(fetch: typeof globalThis.fetch, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("the page of an operation hydrates, and its playground sends the selected example", async () => {
  const { container, app } = await hydrate("operation", site);
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);

  expect(container.querySelector("main h1")?.textContent).toBe("Customer");
  expect(container.textContent).toContain("QUERYcustomer(id: ID!): Customer");
  expect(container.textContent).toContain("Customer With Orders");

  const fetch = vi.fn(async () =>
    Response.json(
      { data: { customer: { name: "Ada" } }, errors: [{ message: "Partial result." }] },
      { headers: { "X-Request-Id": "abc" } },
    ),
  );
  await withFetch(fetch as never, async () => {
    const dialog = await openPlayground(container, "Customer");
    const editor = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Operation"]')!;
    expect(editor.value).toContain("query CustomerWithOrders($id: ID!, $first: Int) {");
    expect(dialog.textContent).toContain("X-Client");

    button(dialog, "Send").click();
    await vi.waitFor(() => expect(dialog.textContent).toContain('"Ada"'));
    expect(dialog.textContent).toContain("Partial result.");

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(endpoint);
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ "Content-Type": "application/json", "X-Client": "docs" });
    expect(JSON.parse(init.body as string)).toEqual({
      query: editor.value,
      variables: { id: "cus_42", first: 3 },
    });
  });
  expect(warnings).toEqual([]);
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});

test("the page of a subscription hydrates, and its playground logs the events of the subscription", async () => {
  const { container, app } = await hydrate("subscription", site);
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);
  expect(container.textContent).toContain("SUBSCRIPTIONorderUpdated(id: ID!): Order!");

  const events = [
    'event: next\ndata: {"data":{"orderUpdated":{"status":"PENDING"}}}\n\n',
    'event: next\ndata: {"data":{"orderUpdated":{"status":"SHIPPED"}}}\n\n',
    "event: complete\ndata:\n\n",
  ].join("");
  const fetch = vi.fn(
    async () => new Response(events, { headers: { "Content-Type": "text/event-stream" } }),
  );
  await withFetch(fetch as never, async () => {
    const dialog = await openPlayground(container, "Order Updated");
    expect(dialog.textContent).toContain("SSE");

    button(dialog, "Subscribe").click();
    await vi.waitFor(() => expect(dialog.textContent).toContain("Completed"));
    const log = dialog.querySelector('[role="log"]')!;
    expect(log.textContent).toContain("Subscribed");
    expect(log.textContent).toContain('{"data":{"orderUpdated":{"status":"SHIPPED"}}}');

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(endpoint);
    expect(init.headers).toMatchObject({ Accept: "text/event-stream", "X-Client": "docs" });
  });
  expect(warnings).toEqual([]);
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});

test("the page of a type hydrates, and an enum value opens its details", async () => {
  const { container } = await hydrate("type", site);
  expect(container.textContent).toContain("typeCustomer implements Node");
  expect(container.textContent).toContain("Returned by");

  button(container, "[Order!]!").click();
  await vi.waitFor(() => expect(container.textContent).toContain("Value in"));
  button(container, "SHIPPED").click();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "The order is on its way.",
    ),
  );
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});
