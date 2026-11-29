import { expect, test } from "vitest";
import theme from "../src/theme";
import FeedbackSlot from "../src/theme/FeedbackSlot.vue";

// The slot renders on every page of the docs layout, so it loads with the theme rather than after the page.
test("the theme's slot at the bottom of a page is the form of feedback itself", () => {
  expect(theme.slots["page-bottom"]).toBe(FeedbackSlot);
});
