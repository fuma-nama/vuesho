<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { stringifyFieldKey, useDataEngine } from "@vuesho/stf";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { getDefaultValue, type TypeNode } from "@vuesho/story/type-tree";
import {
  FieldRows,
  getNestedFields,
  resolveNode,
  type FieldEntry,
  type NavigateFn,
} from "../fields";
import Breadcrumbs from "./Breadcrumbs.vue";
import { motionClassNames, transitionClassName, type Motion } from "./classes";

/** The arguments of a story. A nested field opens in a panel over them. */
const props = defineProps<{ node: TypeNode }>();
const emit = defineEmits<{ reset: [] }>();
const t = useTranslations({ note: "story controls" });
const engine = useDataEngine();
const stack = shallowRef<FieldEntry[]>([]);
const motion = shallowRef<Motion>("forward");
const current = computed(() => stack.value.at(-1));

function navigate(next: FieldEntry[], nextMotion?: Motion) {
  const target = next.at(-1);
  if (target)
    engine.value.init(target.fieldName, () => getDefaultValue(resolveNode(target.node, undefined)));
  motion.value = nextMotion ?? (next.length >= stack.value.length ? "forward" : "back");
  stack.value = next;
}

function openNested(parents: FieldEntry[]): NavigateFn {
  return (entry, siblings) =>
    navigate([...parents, { ...entry, siblings: getNestedFields(engine.value, siblings) }]);
}

const rootEntry = computed((): FieldEntry => ({
  fieldName: [],
  name: t("Props"),
  node: props.node,
}));
// The arguments stay mounted under a panel to keep their scroll position, without taking space.
const rootClassName = computed(() =>
  cn(
    "fd-scroll-container min-h-0 overflow-y-auto",
    transitionClassName,
    current.value && "invisible h-0 opacity-0 motion-safe:-translate-x-6",
  ),
);
const panelClassName = computed(() =>
  cn(
    "fd-scroll-container min-h-0 overflow-y-auto starting:opacity-0",
    transitionClassName,
    motionClassNames[motion.value],
  ),
);
</script>

<template>
  <div class="@container flex flex-col leading-normal">
    <Breadcrumbs :stack="stack" @navigate="navigate" @reset="emit('reset')" />
    <div class="flex max-h-[600px] flex-col">
      <div :class="rootClassName">
        <FieldRows
          :entry="rootEntry"
          @navigate="(entry, siblings) => openNested([])(entry, siblings)"
        />
      </div>
      <div v-if="current" :key="stringifyFieldKey(current.fieldName)" :class="panelClassName">
        <FieldRows
          :entry="current"
          @navigate="(entry, siblings) => openNested(stack)(entry, siblings)"
        />
      </div>
    </div>
  </div>
</template>
