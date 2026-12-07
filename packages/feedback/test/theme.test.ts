import { expect, test } from "vitest";
import theme from "../src/theme";
import FeedbackSlot from "../src/theme/FeedbackSlot.vue";

test("the theme's slot at the bottom of a page is the form of feedback itself", () => {
  expect(theme.slots["page-bottom"]).toBe(FeedbackSlot);
});
