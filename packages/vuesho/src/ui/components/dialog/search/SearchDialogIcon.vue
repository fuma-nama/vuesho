<script setup lang="ts">
import { computed, type HTMLAttributes, type SVGAttributes } from "vue";
import { SearchIcon } from "../../../icons";
import { cn } from "cn";
import { useSearch } from "./context";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ SVGAttributes>();
const { isLoading } = useSearch();
const className = computed(() =>
  cn(
    "size-5 text-fd-muted-foreground",
    isLoading.value && "animate-pulse duration-400",
    props.class,
  ),
);
</script>

<template>
  <SearchIcon :class="className" />
</template>
