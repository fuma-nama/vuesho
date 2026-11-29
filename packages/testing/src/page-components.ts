import { defineComponent, h } from "vue";
import type { MarkdownContext } from "../../vuesho/src/markdown/outputs-server";
import { md } from "../../vuesho/src/markdown/md-tag";
import { createStandIn } from "./stand-in";

// The components of the pages for the tests of compiled pages, by their names. Each component renders its name, its
// props and its slots, so the HTML shows which component rendered what.

export const Badge = createStandIn("Badge", "span");
export const Callout = createStandIn("Callout", "aside");
export const Card = createStandIn("Card");
export const Tab = createStandIn("Tab");
// A member of a component, like `<Tabs.Tab>`.
export const Tabs = Object.assign(createStandIn("Tabs"), { Tab });
export const Step = createStandIn("Step");
export const TabsList = createStandIn("TabsList");
export const TabsTrigger = createStandIn("TabsTrigger");
export const TabsContent = createStandIn("TabsContent");
export const CodeBlockTabs = createStandIn("CodeBlockTabs");
export const CodeBlockTabsList = createStandIn("CodeBlockTabsList");
export const CodeBlockTabsTrigger = createStandIn("CodeBlockTabsTrigger");
export const CodeBlockTab = createStandIn("CodeBlockTab");
export const a = createStandIn("a", "a");
export const pre = createStandIn("pre", "pre");
export const Mermaid = createStandIn("Mermaid");
export const Files = createStandIn("Files");
export const Folder = createStandIn("Folder");
export const File = createStandIn("File", "span");
export const Steps = createStandIn("Steps", "ol");

export const Note = defineComponent({
  name: "Note",
  props: { title: String },
  async markdown({ props, slots, target }: MarkdownContext<{ title?: string }>) {
    if (target === "search")
      return `Note: ${props.title}${slots.default ? ` (${await slots.default()})` : ""}`;
    return md.linePrefix("> ")`**${props.title}**\n\n${slots.default?.()}`;
  },
  setup:
    (props, { slots }) =>
    () =>
      h("blockquote", [props.title, slots.default?.()]),
});

export const Pair = defineComponent({
  name: "Pair",
  markdown: async ({ slots }: MarkdownContext) =>
    md`${slots.left?.({ side: "L" })} | ${slots.default?.()}`,
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.left?.({ side: "L" }), slots.default?.()]),
});
