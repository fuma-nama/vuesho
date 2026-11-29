<script setup lang="ts">
import { computed, type PropType } from "vue";
import { stringifyFieldKey, useDataEngine } from "@vuesho/stf";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import type { FieldEntry } from "../fields";
import { crumbClassName, type Motion } from "./classes";
import Crumb from "./Crumb.vue";
import PanelNav from "./PanelNav.vue";
import SiblingSelect from "./SiblingSelect.vue";

const props = defineProps({
  root: { type: String, default: undefined },
  stack: { type: Array as PropType<FieldEntry[]>, required: true },
  /** Locks the removal of the current field. */
  disabled: { type: Boolean, default: undefined },
});
const emit = defineEmits<{ navigate: [stack: FieldEntry[], motion?: Motion] }>();
defineSlots<{ root?: () => unknown }>();
const t = useTranslations({ note: "playground" });
const engine = useDataEngine();
const current = computed(() => props.stack[props.stack.length - 1]!);
const removeClassName = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "ms-auto shrink-0 text-fd-muted-foreground",
);
const parentClassName = cn(crumbClassName, "font-mono");

function remove() {
  engine.value.delete(current.value.fieldName);
  emit("navigate", props.stack.slice(0, -1));
}
</script>

<template>
  <PanelNav :root="root" @root="emit('navigate', [])" @back="emit('navigate', stack.slice(0, -1))">
    <template v-if="$slots.root" #root><slot name="root" /></template>
    <Crumb v-for="(entry, i) in stack" :key="stringifyFieldKey(entry.fieldName)">
      <button
        v-if="i < stack.length - 1"
        type="button"
        :class="parentClassName"
        @click="emit('navigate', stack.slice(0, i + 1))"
      >
        {{ entry.name }}
      </button>
      <SiblingSelect
        v-else-if="entry.siblings && entry.siblings.length > 1"
        :entry="entry"
        :siblings="entry.siblings"
        @select="
          (sibling, motion) =>
            emit(
              'navigate',
              [...stack.slice(0, -1), { ...sibling, siblings: entry.siblings }],
              motion,
            )
        "
      />
      <span v-else aria-current="page" class="truncate px-1.5 py-1 font-mono font-medium">
        {{ entry.name }}
      </span>
    </Crumb>
    <template v-if="current.removal" #end>
      <button type="button" :disabled="disabled" :class="removeClassName" @click="remove">
        {{ current.removal === "remove" ? t("Remove") : t("Unset") }}
      </button>
    </template>
  </PanelNav>
</template>
