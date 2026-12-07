import { defineComponent, h } from "vue";

export const createStandIn = (name: string, tag = "div") =>
  defineComponent({
    name,
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () =>
        h(
          tag,
          {
            "data-c": name,
            ...Object.fromEntries(
              Object.entries(attrs).map(([key, value]) => [
                key,
                key !== "class" && key !== "style" && value !== null && typeof value === "object"
                  ? JSON.stringify(value)
                  : value,
              ]),
            ),
          },
          [
            ...Object.entries(slots)
              .filter(([slot]) => slot !== "default")
              .map(([slot, render]) => h("span", { "data-slot": slot }, render?.())),
            slots.default?.(),
          ],
        );
    },
  });
