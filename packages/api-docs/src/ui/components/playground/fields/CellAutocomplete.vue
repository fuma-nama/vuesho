<script setup lang="ts">
import { computed } from "vue";
import { Check } from "../../../icons";
import {
  AutocompleteAnchor,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompletePortal,
  AutocompleteRoot,
  AutocompleteViewport,
} from "reka-ui";
import { matchesSuggestion, type Suggestion } from "./shared";

const props = defineProps<{
  id: string;
  items: Suggestion[];
  value: string;
  placeholder?: string;
}>();
const emit = defineEmits<{ "update:value": [value: string] }>();
const filled = computed(() => props.items.some((item) => item.value === props.value));
// The suggestions are filtered as in Fumadocs, and all of them show once the value is a suggestion.
const shown = computed(() =>
  filled.value ? props.items : props.items.filter((item) => matchesSuggestion(item, props.value)),
);
</script>

<template>
  <AutocompleteRoot
    as-child
    :model-value="value"
    ignore-filter
    open-on-click
    @update:model-value="(next) => emit('update:value', next)"
  >
    <AutocompleteAnchor class="flex min-w-0 flex-1 items-center">
      <AutocompleteInput as-child>
        <input
          :id="id"
          :spellcheck="false"
          :placeholder="placeholder"
          class="min-w-0 flex-1 self-stretch bg-transparent px-3 text-fd-foreground outline-hidden placeholder:text-fd-muted-foreground/70"
        />
      </AutocompleteInput>
      <AutocompletePortal>
        <AutocompleteContent
          :collision-padding="5"
          position="popper"
          align="start"
          :side-offset="4"
          :data-empty="shown.length === 0 ? '' : undefined"
          class="z-50 max-h-[min(var(--reka-combobox-content-available-height),20rem)] min-w-[calc(var(--reka-combobox-trigger-width)+--spacing(2))] overflow-y-auto rounded-lg border bg-fd-popover p-1 text-fd-popover-foreground shadow-md data-empty:hidden"
        >
          <AutocompleteViewport>
            <AutocompleteItem
              v-for="item in shown"
              :key="item.value"
              :value="item.value"
              class="flex select-none items-center gap-2 rounded-md px-2 py-1.5 text-[0.8125rem] outline-hidden data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground"
            >
              {{ item.label }}
              <Check
                v-if="item.value === value"
                class="ms-auto size-3.5 shrink-0 text-fd-primary"
              />
            </AutocompleteItem>
          </AutocompleteViewport>
        </AutocompleteContent>
      </AutocompletePortal>
    </AutocompleteAnchor>
  </AutocompleteRoot>
</template>
