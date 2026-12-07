// @vitest-environment jsdom
import { afterEach, expect, inject, test, vi } from "vitest";
import { createSSRApp, nextTick } from "vue";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { App } from "./hydration/app";

setupHydration();
afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, "", "/");
});

async function click(element: Element | null) {
  (element as HTMLElement).click();
  await nextTick();
}

test("the Schema UI and the form render on the server and hydrate", async () => {
  const params = new URLSearchParams({
    "s-highlight": "id",
    path: "Pet\0__root|owner\0#/components/schemas/Owner",
  });
  history.replaceState(null, "", `/?${params}#pet`);
  const { html } = inject("rendered").page!;
  expect(html).toContain("<p data-path>Pet</p>");

  const { container } = await hydrate("page", () => ({ app: createSSRApp(App) }));
  const schema = container.querySelector("[data-schema]")!;
  expect(schema.querySelector("[data-path]")?.textContent).toBe("Pet/owner");
  expect(schema.getAttribute("data-highlighted")).toBe("id");
  expect([...schema.querySelectorAll("[data-prop]")].map((li) => li.textContent)).toEqual([
    "integer",
  ]);

  await click(schema.querySelector("[data-back]"));
  expect(schema.querySelector("[data-path]")?.textContent).toBe("Pet");
  expect(schema.querySelector("[data-description]")?.textContent).toBe("The name of the pet");
  await click(schema.querySelector("[data-open=owner]"));
  expect(schema.querySelector("[data-path]")?.textContent).toBe("Pet/owner");
  const link = schema.querySelector("[data-link=id]")!;
  await click(link);
  const url = new URL(link.getAttribute("href")!);
  expect(url.hash).toBe("#pet");
  expect(url.searchParams.get("s-highlight")).toBe("id");
  expect(url.searchParams.get("path")).toBe(params.get("path"));

  const input = container.querySelector<HTMLInputElement>("[data-field=name]")!;
  expect(input.value).toBe("Rex");
  input.value = "Max";
  input.dispatchEvent(new Event("input"));
  await nextTick();
  expect(input.value).toBe("Max");

  const tags = container.querySelector("[data-tags]")!;
  expect(tags.querySelectorAll("[data-tag]")).toHaveLength(0);
  await click(tags.querySelector("[data-add]"));
  await click(tags.querySelector("[data-add]"));
  expect(tags.querySelectorAll("[data-tag]")).toHaveLength(2);
  await click(tags.querySelector("[data-tag='0']"));
  expect(tags.querySelectorAll("[data-tag]")).toHaveLength(1);
});

test("every public component of the UI renders on the server and hydrates", async () => {
  const { html } = inject("rendered").page!;
  expect(html).toContain("data-ui");
  expect(html).toContain("Try in Playground");
  expect(html).toContain("A <strong>planet</strong>");

  const { container } = await hydrate("page", () => ({ app: createSSRApp(App) }));
  const ui = container.querySelector("[data-ui]")!;

  const card = ui.querySelector("#planet")!;
  expect(card.textContent).toContain("The name of the planet");
  const moon = [...card.querySelectorAll("button")].find((button) => button.textContent === "Moon");
  await click(moon!);
  expect(card.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe("moons[]");

  const nav = ui.querySelector('nav[aria-label="Breadcrumb"]')!;
  expect(nav.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe("moons");
  const panel = nav.parentElement!;
  const add = [...panel.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Add Item"),
  );
  await click(add!);
  expect(panel.textContent).toContain("[0]");

  vi.useFakeTimers();
  const name = ui.querySelector('button[title="Name"]')!;
  name.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
  vi.advanceTimersByTime(200);
  await nextTick();
  expect(name.getAttribute("aria-expanded")).toBe("true");
  await click(name);
  name.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  vi.advanceTimersByTime(100);
  await nextTick();
  expect(name.getAttribute("aria-expanded")).toBe("true");
  await click(name);
  expect(name.getAttribute("aria-expanded")).toBe("false");
});

test("a description that hydration mounted shows again once its type is opened and closed", async () => {
  const { container } = await hydrate("page", () => ({ app: createSSRApp(App) }));
  const card = container.querySelector("[data-ui] #planet")!;
  const button = (text: string) =>
    [...card.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
  expect(card.textContent).toContain("The name of the planet");
  expect(card.textContent).toContain("The star it orbits");

  await click(button("Star")!);
  expect(card.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe("star");
  expect(card.textContent).toContain("The star it orbits");
  expect(card.textContent).toContain("The name of the star");

  await click(button("Planet")!);
  expect(card.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe("Planet");
  expect(card.textContent).toContain("The name of the planet");
  expect(card.textContent).toContain("The star it orbits");
});
