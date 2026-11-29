<script setup lang="ts">
import { computed, type VNode } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import CopyButton from "./CopyButton.vue";
import FieldCard from "./FieldCard.vue";
import Row from "./Row.vue";
import { fieldConstraints, type Schema } from "./shared";
import TypePill from "./TypePill.vue";

/** A row of read-only text, the default slot, which its button copies. */
withDefaults(
  defineProps<{
    name: string;
    description?: string;
    /** Adds a button that copies the text. */
    copyable?: boolean;
  }>(),
  { copyable: false },
);
const slots = defineSlots<{ default: () => VNode[] }>();
/** The source takes the text as a string, which the copy button reads. */
const textOf = (nodes: VNode[]): string =>
  nodes
    .map(({ children }) =>
      typeof children === "string"
        ? children
        : Array.isArray(children)
          ? textOf(children as VNode[])
          : "",
    )
    .join("");
const t = useTranslations({ note: "schema UI" });
const field: Schema = { type: "string" };
const constraints = computed(() => fieldConstraints(field, t));
</script>

<template>
  <Row :name="name" read-only>
    <template v-if="description || constraints.length > 0" #info>
      <FieldCard
        :name="name"
        :field="field"
        :description="description"
        :constraints="constraints"
      />
    </template>
    <template v-if="copyable" #aside>
      <TypePill>
        <template #action><CopyButton :text="textOf(slots.default())" /></template>
      </TypePill>
    </template>
    <span class="flex min-w-0 flex-1 items-center px-3 text-fd-muted-foreground">
      <span class="truncate"><slot /></span>
    </span>
  </Row>
</template>
