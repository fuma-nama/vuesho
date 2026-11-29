// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp, h } from "vue";
import { Accordion, Accordions } from "../../src/ui/components/accordion";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();

test("a change of the hash to the id of an item opens only that item", async () => {
  onTestFinished(() => history.replaceState(null, "", "/"));
  const app = createApp({
    render: () =>
      h(Accordions, { multiple: true, defaultValue: ["One"] }, () => [
        h(Accordion, { title: "One" }, () => "1"),
        h(Accordion, { title: "Two", id: "two" }, () => "2"),
      ]),
  });
  const { container } = mount(app);
  const states = () =>
    [...container.querySelectorAll("[data-accordion-value]")].map((header) =>
      header.getAttribute("data-state"),
    );
  expect(states()).toEqual(["open", "closed"]);

  // A link to `#two` changes the hash without loading the page.
  location.hash = "#two";
  await vi.waitFor(() => expect(states()).toEqual(["closed", "open"]));
});
