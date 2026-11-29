<script setup lang="ts">
import { computed, useId } from "vue";
import { Check } from "../../../icons";
import { cn } from "cn";
import Row from "./Row.vue";

/** A row toggled on click, with its check box in the last column. */
const props = defineProps<{ name: string; checked: boolean }>();
const emit = defineEmits<{ "update:checked": [checked: boolean] }>();
const id = useId();
const boxClassName = computed(() =>
  cn(
    "flex size-4 items-center justify-center rounded-[5px] border transition-colors",
    props.checked
      ? "border-fd-primary bg-fd-primary text-fd-primary-foreground"
      : "border-fd-muted-foreground/50",
  ),
);
</script>

<template>
  <Row :name="name" :html-for="id">
    <button
      :id="id"
      type="button"
      role="checkbox"
      :aria-checked="checked"
      class="flex min-w-0 flex-1 items-center gap-2 px-3 text-start outline-hidden"
      @click="emit('update:checked', !checked)"
    >
      <span class="min-w-0 flex-1 truncate text-fd-muted-foreground"><slot /></span>
      <span class="flex shrink-0">
        <span :class="boxClassName">
          <Check v-if="checked" class="size-3" />
        </span>
      </span>
    </button>
  </Row>
</template>
