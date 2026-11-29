// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createApp, defineComponent, h, nextTick } from "vue";
import {
  SearchProvider,
  useSearchContext,
  type SearchContextType,
} from "../../src/ui/contexts/search";
import { FullSearchTrigger, SearchTrigger } from "../../src/ui/layouts/shared/slots/search-trigger";
import { mount, stubBrowser } from "@vuesho/testing/dom";

stubBrowser();

test("a search trigger is expanded while the dialog it opened is open, like the trigger of a dialog", async () => {
  let search!: SearchContextType;
  const Capture = defineComponent(() => {
    search = useSearchContext();
    return () => null;
  });
  const app = createApp({
    render: () => h(SearchProvider, () => [h(Capture), h(SearchTrigger), h(FullSearchTrigger)]),
  });
  const { container } = mount(app);
  const [icon, full] = container.querySelectorAll("button");
  const state = (button: Element) => [
    button.getAttribute("aria-haspopup"),
    button.getAttribute("aria-expanded"),
    button.getAttribute("aria-controls"),
  ];
  expect(state(full!)).toEqual(["dialog", "false", null]);

  (full as HTMLElement).click();
  await nextTick();
  expect(state(full!)).toEqual(["dialog", "true", "fd-search-dialog-content"]);
  expect(state(icon!)).toEqual(["dialog", "false", null]);

  search.setOpenSearch(false);
  await nextTick();
  expect(state(full!)).toEqual(["dialog", "false", null]);

  // The hot key opens the dialog without a trigger.
  search.setOpenSearch(true);
  await nextTick();
  expect(state(full!)).toEqual(["dialog", "false", null]);
});
