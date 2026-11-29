// @vitest-environment jsdom
// An API page of the default UI renders on the server and hydrates in the browser without a warning, with the value of
// the data route of its document that the server sent. `hydration/server-entry.ts` does the server half.
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { openapiEntry } from "./render";

setupHydration();

test("an API page renders on the server and hydrates, with its playground", async () => {
  const { container, app } = await hydrate("page", createContentSite(openapiEntry()));
  // A component that hydrates once its chunk has loaded, like the trigger of the playground, warns of a mismatch later.
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);
  // The server rendered the operations of the tag, with their titles, examples and the triggers of the playground.
  const headings = [...container.querySelectorAll("main h2")];
  expect(headings.map((heading) => [heading.id, heading.textContent])).toEqual([
    ["buy-museum-tickets", "Buy museum ticketsCopy Anchor Link"],
    ["get-ticket-qr-code", "Get ticket QR codeCopy Anchor Link"],
  ]);
  expect(container.textContent).toContain("Example Request");

  // The playground opens in a dialog with the title of the operation.
  const triggers = [...container.querySelectorAll("button")].filter((button) =>
    button.textContent?.includes("Try in Playground"),
  );
  expect(triggers).toHaveLength(2);
  triggers[0]!.click();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("Buy museum tickets"),
  );
  expect(warnings).toEqual([]);
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});
