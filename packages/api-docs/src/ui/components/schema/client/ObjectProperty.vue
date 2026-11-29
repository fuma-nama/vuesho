<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from "vue";
import { CheckIcon, LinkIcon } from "../../../icons";
import { useSchemaUI } from "@vuesho/api-docs/json-schema";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";
import { typeClassName } from "./context";
import SchemaDescription from "./SchemaDescription.vue";
import TypeInfo from "./TypeInfo.vue";

const props = withDefaults(
  defineProps<{
    id?: string;
    name: string;
    /** The ID of its schema. */
    type: string;
    required?: boolean;
    /** The index of the path item that has the property. */
    parentIndex: number;
  }>(),
  { required: false },
);
defineSlots<{ default?: () => unknown; actions?: () => unknown }>();
const t = useTranslations({ note: "schema UI" });
const { refs, path, highlighted, getLink } = useSchemaUI();
const schema = computed(() => refs.value[props.type]!);
const isHighlighted = computed(
  () => highlighted.value === props.name && props.parentIndex === path.value.length - 1,
);
const [isChecked, onCopy] = useCopyButton(() =>
  navigator.clipboard.writeText(getLink(props.parentIndex, props.name)),
);
const element = useTemplateRef<HTMLElement>("element");
onMounted(() => {
  watch(
    isHighlighted,
    (value, _, onCleanup) => {
      if (!value || !element.value) return;
      // It scrolls after the opened schemas expand.
      const timer = window.setTimeout(() => {
        element.value?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 300);
      onCleanup(() => window.clearTimeout(timer));
    },
    { immediate: true },
  );
});

const nameClassName = computed(() =>
  cn(
    isHighlighted.value ? "rounded-sm bg-fd-primary text-fd-primary-foreground" : "text-fd-primary",
    schema.value.deprecated && "line-through opacity-80",
  ),
);
const copyClassName = cn(
  buttonVariants({ size: "icon-xs", variant: "ghost" }),
  "-my-1 ms-auto text-fd-muted-foreground opacity-0 transition-opacity group-hover/property:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 [&_svg]:size-3.5",
);
</script>

<template>
  <div :id="id" ref="element" class="group/property scroll-m-20 border-t py-2.5 first:border-t-0">
    <div class="not-prose flex flex-wrap items-center gap-x-2 gap-y-1">
      <code class="text-[0.8125rem] font-medium">
        <span :class="nameClassName">{{ name }}</span>
        <span v-if="required" class="text-red-400">*</span>
        <span v-else class="text-fd-muted-foreground">?</span>
      </code>
      <span v-if="schema.type === 'primitive'" :class="typeClassName">{{ schema.aliasName }}</span>
      <TypeInfo v-else :name="name" :type="type">{{ schema.aliasName }}</TypeInfo>
      <span v-if="schema.deprecated" class="font-mono text-xs text-yellow-600 dark:text-yellow-400">
        {{ t("Deprecated") }}
      </span>
      <button type="button" aria-live="polite" :class="copyClassName" @click="onCopy">
        <CheckIcon v-if="isChecked" />
        <LinkIcon v-else />
        <span class="sr-only">
          {{
            isChecked
              ? t("Copied Link", { note: "aria-label" })
              : t("Copy Link", { note: "aria-label" })
          }}
        </span>
      </button>
      <slot name="actions" />
    </div>
    <SchemaDescription :schema="schema" class="mt-1" />
    <slot />
  </div>
</template>
