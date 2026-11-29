// @vitest-environment jsdom
// An API page of the default UI renders on the server and hydrates in the browser without a warning, with the value of
// the data route of its document that the server sent. `hydration/server-entry.ts` does the server half.
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { asyncapiEntry } from "./render";

setupHydration();

test("an API page renders on the server and hydrates, with its playground", async () => {
  const { container, app } = await hydrate("page", createContentSite(asyncapiEntry()));
  // A component that hydrates once its chunk has loaded, like the trigger of the playground, warns of a mismatch later.
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);
  // The server rendered the operations of the document, with their titles, messages and code samples.
  const headings = [...container.querySelectorAll("main h2")];
  expect(headings.map((heading) => [heading.id, heading.textContent])).toEqual([
    ["on-said", "On saidCopy Anchor Link"],
    ["say", "SayCopy Anchor Link"],
  ]);
  expect(container.textContent).toContain("Code Sample");
  expect(container.querySelector("#on-said\\.messages\\.said")?.textContent).toContain("Said");

  // The playground opens in a dialog with the title of the operation.
  await vi.waitFor(() =>
    expect(
      [...container.querySelectorAll("button")].filter((button) =>
        button.textContent?.includes("Try in Playground"),
      ),
    ).toHaveLength(2),
  );
  const [trigger] = [...container.querySelectorAll("button")].filter((button) =>
    button.textContent?.includes("Try in Playground"),
  );
  trigger!.click();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("On said"),
  );
  // The parameter of the address is an input of the URL, with its first value.
  expect(document.querySelector<HTMLSelectElement>('[role="dialog"] select')).not.toBeNull();
  expect(warnings).toEqual([]);
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});
