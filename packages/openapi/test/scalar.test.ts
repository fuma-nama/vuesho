// @vitest-environment jsdom
// `withScalar()` replaces the playground of each operation with a card, whose button opens Scalar's API client on the
// operation. The client is a Vue app that mounts at the end of the body once the first card is mounted.
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import { mount as mountApp, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import type { Document } from "../src/types";
import { createOpenAPIPage } from "../src/ui";
import { withScalar } from "../src/ui/scalar";
import { documentData, documentDataPath } from "./render";

const open = vi.fn();
const createApiClientModal = vi.fn((_options: { el: HTMLElement }) => ({ open }));
const addDocument = vi.fn(async (_input: { name: string; document: unknown }) => true);
vi.mock("@scalar/api-client/modal", () => ({ createApiClientModal }));
vi.mock("@scalar/workspace-store/client", () => ({
  createWorkspaceStore: () => ({ addDocument }),
}));

stubBrowser();

const pets: Document = {
  openapi: "3.2.0",
  info: { title: "Pets", version: "1.0.0" },
  paths: {
    "/pets": {
      get: { operationId: "listPets", responses: { "200": { description: "The pets." } } },
      post: { operationId: "addPet", responses: { "201": { description: "Added." } } },
    },
  },
};

const buttons = (container: Element) =>
  [...container.querySelectorAll("button")].filter((each) => each.textContent?.trim() === "Test");

async function mount() {
  const data = await documentData(pets);
  const { provide, state } = await createTestState({ data: { [documentDataPath("pets")]: data } });
  const Page = createOpenAPIPage(withScalar());
  const operations = [
    { path: "/pets", method: "get" as const },
    { path: "/pets", method: "post" as const },
  ];
  const app = createApp({ render: () => h(Page, { document: "pets", operations }) });
  provide(app);
  const { container, unmount } = mountApp(app);
  await vi.waitFor(() => expect(buttons(container)).toHaveLength(2));
  return { container, unmount, state, bundled: data.document };
}

test("a card of each operation opens the client on it, which mounts once at the end of the body", async () => {
  const { container, bundled } = await mount();
  const card = buttons(container)[1]!.parentElement!;
  expect(card.querySelector("code")?.textContent?.trim()).toBe("/pets");
  expect(card.textContent).toContain("POST");

  await vi.waitFor(() => expect(addDocument).toHaveBeenCalledTimes(1));
  expect(createApiClientModal).toHaveBeenCalledTimes(1);
  const { el } = createApiClientModal.mock.calls[0]![0];
  expect(el.className).toBe("scalar-app");
  expect(document.body.lastElementChild).toBe(el);
  const [{ name, document: added }] = addDocument.mock.calls[0]!;
  expect(added).toEqual(bundled);

  // The client is ready once the document has joined its workspace.
  await nextTick();
  buttons(container)[1]!.click();
  expect(open).toHaveBeenCalledWith({ documentSlug: name, path: "/pets", method: "post" });

  // Another page of the document uses the same client and document.
  await mount();
  await nextTick();
  expect(createApiClientModal).toHaveBeenCalledTimes(1);
  expect(addDocument).toHaveBeenCalledTimes(1);
});

test("the body has the class of the color mode once the app knows it, for the styles of Scalar's modal", async () => {
  const { container, unmount, state } = await mount();
  expect(document.body.className).not.toContain("-mode");
  // The app starts its color mode once it is mounted.
  const stopColorMode = state.colorMode.start();
  onTestFinished(stopColorMode);
  state.colorMode.preference.value = "dark";
  await nextTick();
  expect(document.body.classList).toContain("dark-mode");
  expect(buttons(container)[0]!.parentElement!.className).not.toContain("-mode");

  state.colorMode.preference.value = "light";
  await nextTick();
  expect(document.body.classList).toContain("light-mode");
  expect(document.body.classList).not.toContain("dark-mode");

  // The class leaves with the last card.
  unmount();
  stopColorMode();
  expect(document.body.className).not.toContain("-mode");
});
