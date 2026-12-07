// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { asyncapiEntry } from "./render";

setupHydration();

test("an API page renders on the server and hydrates, with its playground", async () => {
  const { container, app } = await hydrate("page", createContentSite(asyncapiEntry()));
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);
  const headings = [...container.querySelectorAll("main h2")];
  expect(headings.map((heading) => [heading.id, heading.textContent])).toEqual([
    ["on-said", "On saidCopy Anchor Link"],
    ["say", "SayCopy Anchor Link"],
  ]);
  expect(container.textContent).toContain("Code Sample");
  expect(container.querySelector("#on-said\\.messages\\.said")?.textContent).toContain("Said");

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
  expect(document.querySelector<HTMLSelectElement>('[role="dialog"] select')).not.toBeNull();
  expect(warnings).toEqual([]);
  expect(vi.mocked(console.error).mock.calls).toEqual([]);
});
