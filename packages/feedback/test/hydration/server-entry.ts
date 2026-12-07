import { createSite, type PageContent } from "vuesho/config";
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { feedbackPlugin } from "../../src";
import { serve } from "@vuesho/testing/serve";
import { entryOf } from "./entry";

const action = async () => ({});

async function page(options: Parameters<typeof feedbackPlugin>[0] & object) {
  const site = createSite({
    files: [
      { type: "page" as const, path: "install.md", data: { title: "Install", layout: "docs" } },
    ],
  }).plugins(
    {
      name: "body",
      getPageBody: () => ({ html: '<p id="run" data-block="feedback">Run it.</p>' }),
    },
    feedbackPlugin(options),
  );
  const content = (await serve(site).content("/install")) as PageContent;
  return createContentApp(entryOf(options.onTextFeedbackAction ? "text" : "page"), content);
}

export const render = () =>
  renderApps({
    both: () => page({ onPageFeedbackAction: action, onTextFeedbackAction: action }),
    page: () => page({ onPageFeedbackAction: action }),
    text: () => page({ onTextFeedbackAction: action }),
  });
