import { createSSRApp, defineComponent, h } from "vue";
import { Story } from "@vuesho/story/client";
import { StoryFrame } from "@vuesho/story/ui/client/frame";
import Notice from "../fixtures/components/Notice.vue";
import { noticeGenerated } from "../fixtures/notice";

const Window = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", { class: "window" }, slots.default?.()),
});

const apps = {
  panel: () =>
    h(Story, {
      component: Notice,
      generated: noticeGenerated,
      displayName: "Notice",
      args: [
        { variant: "Info", initial: { text: "Hello", items: ["a"] } },
        { variant: "Warning", initial: { text: "Careful" }, fixed: { level: "warn" } },
      ],
    }),
  frame: () =>
    h(Story, {
      component: Notice,
      generated: noticeGenerated,
      args: { initial: { text: "Framed", "#default": "!" } },
      frame: { src: "/story/notice", width: 640, height: 400, Container: Window },
    }),
  page: () => h(StoryFrame, { Component: Notice }),
};

export type StoryApp = keyof typeof apps;

export function createStoryApp(name: StoryApp) {
  return createSSRApp({ render: apps[name] });
}
