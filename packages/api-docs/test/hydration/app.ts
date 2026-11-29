// A small app on the providers of the Schema UI and of the form, with every public component of the UI, which the
// server renders and the browser hydrates.
import { defineComponent, h } from "vue";
import {
  dereferenceBundledDocument,
  generateSchemaUI,
  SchemaUIProvider,
  useSchemaUI,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import { StfProvider, useArray, useFieldValue, useStf } from "@vuesho/stf";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { UI } from "./ui";

const document = dereferenceBundledDocument({
  components: {
    schemas: {
      Pet: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "The name of the pet" },
          owner: { $ref: "#/components/schemas/Owner" },
        },
      },
      Owner: { title: "Owner", type: "object", properties: { id: { type: "integer" } } },
    },
  },
}).dereferenced as { components: { schemas: Record<string, JsonSchema> } };

const Field = defineComponent({
  props: { name: { type: String, required: true } },
  setup(props) {
    const [value, setValue] = useFieldValue(() => ["body", props.name]);
    return () =>
      h("input", {
        "data-field": props.name,
        value: String(value.value ?? ""),
        onInput: (event: Event) => setValue((event.target as HTMLInputElement).value),
      });
  },
});

const Tags = defineComponent({
  setup() {
    const { items, insertItem, removeItem } = useArray(["body", "tags"], { defaultValue: [] });
    return () =>
      h("div", { "data-tags": "" }, [
        ...items.value.map((item) =>
          h(
            "button",
            { key: item.index, "data-tag": item.index, onClick: () => removeItem(item.index) },
            String(item.index),
          ),
        ),
        h("button", { "data-add": "", onClick: () => insertItem("new") }, "Add"),
      ]);
  },
});

const Schema = defineComponent({
  setup() {
    const { refs, path, open, back, highlighted, getLink } = useSchemaUI();
    return () => {
      const { schema } = path.value[path.value.length - 1]!;
      return h("div", { "data-schema": "", "data-highlighted": highlighted.value }, [
        h("p", { "data-path": "" }, path.value.map((item) => item.name).join("/")),
        schema.type === "object" &&
          h(
            "ul",
            schema.props.map((prop) =>
              h("li", { key: prop.name, "data-prop": prop.name }, [
                h(
                  "button",
                  { "data-open": prop.name, onClick: () => open(prop.name, prop.$type) },
                  refs.value[prop.$type]!.typeName,
                ),
                h(RenderNode, { node: refs.value[prop.$type]!.description }),
                h("a", {
                  "data-link": prop.name,
                  onClick: (event: Event) =>
                    (event.target as HTMLElement).setAttribute(
                      "href",
                      getLink(path.value.length - 1, prop.name),
                    ),
                }),
              ]),
            ),
          ),
        path.value.length > 1 &&
          h("button", { "data-back": "", onClick: () => back(path.value.length - 2) }, "Back"),
      ]);
    };
  },
});

export const App = defineComponent({
  setup() {
    const stf = useStf({ defaultValues: { body: { name: "Rex" } } });
    const generated = generateSchemaUI({
      root: document.components.schemas.Pet!,
      renderMarkdown: (md) => h("p", { "data-description": "" }, md),
      renderCodeblock: ({ code }) => h("pre", code),
    });

    return () =>
      h("main", [
        h(StfProvider, { value: stf }, () => [h(Field, { name: "name" }), h(Tags)]),
        h(SchemaUIProvider, { id: "pet", name: "Pet", generated }, () =>
          h("section", { id: "pet" }, h(Schema)),
        ),
        h(UI),
      ]);
  },
});
