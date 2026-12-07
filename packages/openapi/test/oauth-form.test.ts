// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h } from "vue";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import type { Document } from "../src/types";
import { OpenAPIPage } from "../src/ui/press";
import { documentData, documentDataPath } from "./render";

stubBrowser();
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const document_: Document = {
  openapi: "3.2.0",
  info: { title: "Notes", version: "1" },
  servers: [{ url: "https://api.example.com" }],
  components: {
    securitySchemes: {
      auth: {
        type: "oauth2",
        flows: {
          authorizationCode: { authorizationUrl: "/authorize", tokenUrl: "/token", scopes: {} },
        },
      },
    },
  },
  security: [{ auth: [] }],
  paths: {
    "/notes": { get: { operationId: "listNotes", responses: { 200: { description: "OK" } } } },
  },
};

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((each) => each.textContent?.includes(text));

test("the OAuth form shows the client ID of the last flow and the redirect URI of the page", async () => {
  localStorage.setItem("vuesho-openapi-oauth-auth", JSON.stringify({ clientId: "stored-client" }));
  const props = { document: "notes", operations: [{ path: "/notes", method: "get" as const }] };
  const { provide } = await createTestState({
    data: { [documentDataPath("notes")]: await documentData(document_) },
  });
  const app = createApp({ render: () => h(OpenAPIPage, props) });
  provide(app);
  mount(app);

  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Try in Playground")).toBeDefined());
  button("Try in Playground")!.click();
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Authorize")).toBeDefined());
  button("Authorize")!.click();

  const inputs = () =>
    [...document.querySelectorAll("input")].map((input) => [
      input.labels?.[0]?.textContent ?? input.name,
      input.value,
    ]);
  await vi.waitFor(() =>
    expect(inputs()).toEqual([
      ["Authorization", ""],
      ["client_id", "stored-client"],
      ["client_secret", ""],
    ]),
  );
  expect(document.body.textContent).toContain(
    `redirect_uri${window.location.origin}${window.location.pathname}`,
  );
});

test("the playground works where storage is blocked", async () => {
  for (const method of ["getItem", "setItem", "removeItem"] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
  }
  const errors: unknown[] = [];
  const props = { document: "notes", operations: [{ path: "/notes", method: "get" as const }] };
  const { provide } = await createTestState({
    data: { [documentDataPath("notes")]: await documentData(document_) },
  });
  const app = createApp({ render: () => h(OpenAPIPage, props) });
  app.config.errorHandler = (error) => void errors.push(error);
  provide(app);
  mount(app);

  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Try in Playground")).toBeDefined());
  button("Try in Playground")!.click();
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(button("Authorize")).toBeDefined());
  button("Authorize")!.click();
  const labels = () =>
    [...document.querySelectorAll("input")].map(
      (input) => input.labels?.[0]?.textContent ?? input.name,
    );
  await vi.waitFor(() => expect(labels()).toEqual(["Authorization", "client_id", "client_secret"]));

  expect(errors).toEqual([]);
});
