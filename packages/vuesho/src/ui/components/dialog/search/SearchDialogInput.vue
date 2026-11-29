<script setup lang="ts">
import { computed, type HTMLAttributes, type InputHTMLAttributes } from "vue";
import { useTranslations } from "../../../translate";
import { cn } from "cn";
import { useSearch } from "./context";

// `autocomplete` of `InputHTMLAttributes` is a union of every token, which the type of `defineProps()` and of `h()`
// can't represent (TS2590 of TypeScript), so it is a string, as in `TextareaHTMLAttributes`.
const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ Omit<
    InputHTMLAttributes,
    "autocomplete"
  > & /* @vue-ignore */ { autocomplete?: string }
>();
const t = useTranslations({ note: "search dialog" });
const { search, onSearchChange, active } = useSearch();
const className = computed(() =>
  cn(
    "w-0 flex-1 bg-transparent text-lg placeholder:text-fd-muted-foreground focus-visible:outline-hidden",
    props.class,
  ),
);
</script>

<template>
  <input
    data-fd-search-dialog-input=""
    role="combobox"
    :aria-expanded="active !== null"
    :aria-activedescendant="active !== null ? `fd-search-option-${active}` : undefined"
    :aria-label="t('Search')"
    aria-autocomplete="list"
    aria-controls="fd-search-list"
    :value="search"
    :placeholder="t('Search')"
    :class="className"
    @input="onSearchChange(($event.target as HTMLInputElement).value)"
  />
</template>
