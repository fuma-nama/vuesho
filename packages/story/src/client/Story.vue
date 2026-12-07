<script setup lang="ts">
import { parse } from "@ungap/structured-clone/json";
import { computed } from "vue";
import { addBasePath } from "vuesho/client";
import {
  collapse,
  typeToString,
  isValid,
  type ObjectNode,
  type TypeNode,
} from "@vuesho/story/type-tree";
import { WithControl } from "../ui/client/with-control";
import type { StoryPreset, WithControlProps } from "../ui/provider";
import { mergeArgs } from "../ui/utils/args";
import type { GeneratedControls, StoryProps } from "./types";

const props = defineProps<StoryProps>();
defineSlots<{ default?: (props: WithControlProps) => unknown }>();

const read = () => parse(props.generated) as GeneratedControls;
const { controls, keys, attributes } = read();
const named = [...keys, "class", "style"];
const allowed = new Set([...named, ...attributes]);
const exampleAttribute = attributes.includes("id") ? "id" : attributes[0];
const properties = new Map(controls.properties.map((property) => [property.name, property]));
const name = props.displayName ?? (props.component as { __name?: string }).__name;
const story = name ? `the story of \`${name}\`` : "a story";

function validateArgs(values: Record<string, unknown> | undefined, where: string) {
  for (const [key, value] of Object.entries(values ?? {})) {
    if (!allowed.has(key)) {
      throw new Error(
        `\`${where}\` of ${story} sets \`${key}\`, which is neither a prop nor a slot of its component: use one of ${named.map((item) => `\`${item}\``).join(", ")}${exampleAttribute ? `, or an attribute of its element, like \`${exampleAttribute}\`` : ""}.`,
      );
    }

    const property = properties.get(key);
    if (!property || (value === undefined && !property.required)) continue;

    if (!isValid(property.type, value)) {
      throw new Error(
        `\`${where}\` of ${story} sets \`${key}\` to ${JSON.stringify(value) ?? String(value)}, which isn't a value of \`${typeToString(property.type)}\`.`,
      );
    }
  }
}

const list = Array.isArray(props.args) ? props.args : [{ ...props.args, variant: "default" }];
let shared: TypeNode | undefined;
const presets = list.map((preset, i): StoryPreset => {
  const where = Array.isArray(props.args) ? `args[${i}]` : "args";
  validateArgs(preset.initial, `${where}.initial`);
  validateArgs(preset.fixed, `${where}.fixed`);
  const { initial, fixed, controls: options } = preset;

  let node: TypeNode;
  if (options?.node) {
    node = options.node;
  } else if (fixed || options?.transform) {
    const ownCopy = read().controls;
    const tree = fixed ? (collapse(ownCopy, fixed) as ObjectNode) : ownCopy;
    node = options?.transform ? options.transform(tree) : tree;
  } else {
    node = shared ??= read().controls;
  }

  return {
    variant: preset.variant,
    description: preset.description,
    controls: node,
    defaultValues: (fixed ? mergeArgs(initial, fixed) : initial) as
      | Record<string, unknown>
      | undefined,
  };
});
const panel = computed((): WithControlProps => ({
  displayName: props.displayName,
  Component: props.component,
  presets,
  frame: props.frame && { ...props.frame, src: addBasePath(props.frame.src) },
}));
</script>

<template>
  <slot v-bind="panel"><WithControl v-bind="panel" /></slot>
</template>
