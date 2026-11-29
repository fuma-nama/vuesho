import { expectTypeOf, test } from "vitest";
import { h } from "vue";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite, type PageData } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { feedbackPlugin } from "@vuesho/feedback";
import { githubFeedbackPlugin } from "@vuesho/feedback/github";
import {
  Feedback,
  FeedbackText,
  type ActionResponse,
  type BlockFeedback,
  type PageFeedback,
} from "@vuesho/feedback/ui";
import feedbackTheme from "@vuesho/feedback/theme";
import feedbackTextTheme from "@vuesho/feedback/theme/text";

// These are the types a site reads, from the declarations of the build.

test("the plugin types its actions and the page data, and its texts join the translations of the site", () => {
  const site = createSite({ files: [] })
    .plugins(
      feedbackPlugin({
        async onPageFeedbackAction(feedback) {
          expectTypeOf(feedback).toEqualTypeOf<PageFeedback>();
          return {};
        },
        async onTextFeedbackAction(feedback) {
          expectTypeOf(feedback.blockId).toEqualTypeOf<string>();
          return { githubUrl: "https://github.com" };
        },
      }),
      githubFeedbackPlugin({
        appId: "1",
        privateKey: "key",
        storage: { owner: "acme", repo: "docs", category: "Feedback" },
      }),
    )
    .config({});
  expectTypeOf<PageOf<typeof site, undefined>["pageData"]["feedback"]>().toEqualTypeOf<
    { page?: string; text?: string } | undefined
  >();
  // A site that doesn't list the plugin has no such page data.
  // @ts-expect-error: only the pages of a site with the plugin have it
  void ({} as PageData).feedback;
  void (feedbackTheme satisfies PluginTheme);
  void (feedbackTextTheme satisfies PluginTheme);

  // @ts-expect-error: an action must answer with the fields the form reads
  feedbackPlugin({ onPageFeedbackAction: async () => ({ githubUrl: 1 }) });

  const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });
  const withTexts = createSite({ files: [] }, { i18n }).plugins(feedbackPlugin());
  withTexts.config({ ui: { translations: { cn: { "Good(feedback)": "好" } } } });
  const without = createSite({ files: [] }, { i18n });
  // @ts-expect-error: the keys of the forms are the plugin's, which a site without it doesn't have
  without.config({ ui: { translations: { cn: { "Good(feedback)": "好" } } } });
});

test("the forms send to a route by its URL, or to a function of the browser", () => {
  const send = async (feedback: PageFeedback): Promise<ActionResponse> => ({
    emailSent: feedback.opinion === "good",
  });
  h(Feedback, { action: "/api/feedback/page" });
  h(Feedback, { action: send });
  // @ts-expect-error: the function of page feedback receives the feedback of a page
  h(Feedback, { action: async (feedback: BlockFeedback) => ({ emailSent: !!feedback.blockId }) });
  h(FeedbackText, { action: "/api/feedback/text" });
  h(FeedbackText, {
    action: async (feedback: BlockFeedback) => ({ emailSent: !!feedback.blockBody }),
  });
});
