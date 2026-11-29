// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createApp, h, nextTick, shallowRef } from "vue";
import { Tab, Tabs } from "../../src/ui/components/tabs";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();

test("a tab without `value` takes the item of its place, after an earlier tab unmounts too", async () => {
  const first = shallowRef(true);
  const app = createApp({
    render: () =>
      h(Tabs, { items: ["A", "B", "C"] }, () => [
        first.value && h(Tab, () => "one"),
        h(Tab, () => "two"),
        h(Tab, () => "three"),
      ]),
  });
  const { container } = mount(app);
  await nextTick();
  const shown = () => container.querySelector('[role="tabpanel"]:not([hidden])')?.textContent;
  expect(shown()).toBe("one");

  first.value = false;
  await vi.waitFor(() => expect(shown()).toBe("two"));
});
