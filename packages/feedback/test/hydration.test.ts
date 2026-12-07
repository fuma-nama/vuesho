// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { entryOf } from "./hydration/entry";

setupHydration();

const formsOf = (container: Element) =>
  [...container.querySelectorAll(".border-y.py-3")].filter((element) =>
    element.textContent?.includes("How is this guide?"),
  );
const wrapped = (container: Element) =>
  container.querySelector("#run")!.closest(".prose-no-margin") !== null;

test("with both actions, the content is in text feedback, and the form of page feedback is under it", async () => {
  const { container } = await hydrate("both", createContentSite(entryOf("text")));
  expect(wrapped(container)).toBe(true);
  const [form] = formsOf(container);
  expect(formsOf(container)).toHaveLength(1);
  expect(form!.compareDocumentPosition(container.querySelector("#run")!)).toBe(
    Node.DOCUMENT_POSITION_PRECEDING,
  );

  const good = [...form!.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Good"),
  )!;
  good.click();
  await vi.waitFor(() => expect(form!.querySelector("textarea")).not.toBeNull());
});

test("with page feedback only, the content isn't wrapped", async () => {
  const { container } = await hydrate("page", createContentSite(entryOf("page")));
  expect(wrapped(container)).toBe(false);
  expect(formsOf(container)).toHaveLength(1);
});

test("with text feedback only, the page has no form of page feedback", async () => {
  const { container } = await hydrate("text", createContentSite(entryOf("text")));
  expect(wrapped(container)).toBe(true);
  expect(formsOf(container)).toEqual([]);
});
