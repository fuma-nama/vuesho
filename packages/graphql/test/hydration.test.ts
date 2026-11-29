// @vitest-environment jsdom
// The pages of the default UI render on the server and hydrate in the browser without a warning, with the values of the
// data routes that the server sent. Then their playgrounds send a query and subscribe, as a reader does.
// `hydration/server-entry.ts` does the server half.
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

/** Opens the playground of the page, and gives its dialog. */
async function openPlayground(container: HTMLElement, title: string): Promise<HTMLElement> {
  button(container, "Try in Playground").click();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(title),
  );
  return document.querySelector<HTMLElement>('[role="dialog"]')!;
}

/** Replaces `fetch` while `run` runs. */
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
  // A component that hydrates once its chunk has loaded, like the playground, warns of a mismatch later.
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);

  // The server rendered the operation, with its examples and the trigger of the playground.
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
    // The editor holds the document of the selected example, and the form its variables and the default headers.
    const editor = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Operation"]')!;
    expect(editor.value).toContain("query CustomerWithOrders($id: ID!, $first: Int) {");
    expect(dialog.textContent).toContain("X-Client");

    button(dialog, "Send").click();
    await vi.waitFor(() => expect(dialog.textContent).toContain('"Ada"'));
    // The errors of the response are listed above its body.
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
    // An `http(s)` endpoint of subscriptions is GraphQL over SSE.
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

  // `status` is a field of `Order`, which the field `orders` opens.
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
