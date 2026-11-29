import { defineComponent, h, type Component } from "vue";
import { Callout } from "vuesho/ui/components/callout";
import Button from "./components/Button.vue";
import { LazyButton } from "./components/lazy";
import { Widget } from "./components/widget";

// The components the pages give a story, by name.
const names = new Map<unknown, string>([
  [Button, "Button"],
  [Callout, "Callout"],
  [LazyButton, "LazyButton"],
  [Widget, "Widget"],
]);

// A `Story` that renders what the page gives it: the name of its component, its generated controls and its other
// attributes.
export const Story = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs }) {
    return () => {
      const { component, generated, ...rest } = attrs as Record<string, unknown> & {
        component: Component & { __name?: string };
      };
      const own = Object.entries(rest).map(([key, value]) => [
        key,
        typeof value === "object" ? JSON.stringify(value) : value,
      ]);
      return h("div", {
        "data-c": "Story",
        ...Object.fromEntries(own),
        "data-component": names.get(component) ?? component.__name,
        "data-generated": generated,
      });
    };
  },
});
