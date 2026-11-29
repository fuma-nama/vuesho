<script setup lang="ts">
import { computed, type Component, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../select";

/** A single item renders as a plain label. */
defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<
    {
      /** The `description` of an item goes under its label in the options, like rendered Markdown. */
      items: { value: string; label: string | Component; description?: string | Component }[];
      value: string;
      align?: "start" | "end";
      class?: HTMLAttributes["class"];
    } & /* @vue-ignore */ {
      /** The name of the select, since it shows only the selected item. It goes to the trigger of the select. */
      "aria-label"?: string;
    }
  >(),
  { align: "end" },
);
const emit = defineEmits<{ "update:value": [value: string] }>();
const className = computed(() =>
  cn(
    "h-7 w-fit max-w-40 shrink-0 gap-1.5 border-0 bg-transparent px-2 py-0 text-[0.8125rem] font-medium text-fd-muted-foreground hover:text-fd-accent-foreground focus:ring-0 focus-visible:ring-2 data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground",
    props.class,
  ),
);
</script>

<template>
  <span v-if="items.length === 1" class="px-2 text-fd-muted-foreground">
    <RenderNode :node="items[0]!.label" />
  </span>
  <Select
    v-else
    :items="items"
    :value="value"
    @update:value="(next) => next !== null && emit('update:value', next as string)"
  >
    <SelectTrigger v-bind="$attrs" :class="className">
      <SelectValue class="min-w-0 truncate" />
    </SelectTrigger>
    <SelectContent :align="align" class="max-w-80">
      <SelectItem
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        class="text-[0.8125rem] font-medium"
      >
        <RenderNode :node="item.label" />
        <template v-if="item.description" #description>
          <div class="prose prose-xs prose-no-margin font-normal text-fd-muted-foreground">
            <RenderNode :node="item.description" />
          </div>
        </template>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
