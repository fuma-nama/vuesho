<script setup lang="ts">
import { computed } from "vue";
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from "reka-ui";
import { Link } from "vuesho/client";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { ChevronRightIcon, SearchIcon } from "./icons";
import Spinner from "./Spinner.vue";

/** a call of the docs search tool, expandable to the found pages */
const props = defineProps<{
  part: {
    state: string;
    input?: { query?: string };
    output?: { doc?: { url: string; title: string } | null }[];
  };
  live: boolean;
}>();
const t = useTranslations({ note: "AI chat" });
const done = computed(() => props.part.state === "output-available");
const running = computed(() => props.live && !props.part.state.startsWith("output-"));
const links = computed(() => {
  if (!done.value) return [];
  return (props.part.output ?? []).flatMap(({ doc }) => (doc ? [doc] : []));
});
const label = computed(() => {
  if (done.value) return t("Searched");
  return props.live ? t("Searching") : t("Search stopped");
});
const labelClass = computed(() => cn("shrink-0", running.value && "motion-safe:animate-pulse"));
</script>

<template>
  <CollapsibleRoot :disabled="links.length === 0" class="motion-safe:animate-fd-fade-in">
    <CollapsibleTrigger
      class="group/trigger -ms-1 flex max-w-full items-center gap-2 rounded-md py-0.5 ps-1 pe-1.5 text-start text-sm text-fd-muted-foreground transition-colors not-data-disabled:hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring"
    >
      <span class="flex w-4 shrink-0 justify-center [&_svg]:size-3.5">
        <Spinner v-if="running" />
        <SearchIcon v-else />
      </span>
      <span :class="labelClass">
        <span v-if="part.state === 'output-error'" class="text-fd-error">{{
          t("Search failed")
        }}</span>
        <template v-else>{{ label }}</template>
      </span>
      <span v-if="part.input?.query" class="truncate text-fd-muted-foreground/75"
        >“{{ part.input.query }}”</span
      >
      <span v-if="done" class="shrink-0 text-xs text-fd-muted-foreground/75 tabular-nums">
        {{
          links.length === 1
            ? t("1 result")
            : t("{count} results", { variables: { count: String(links.length) } })
        }}
      </span>
      <ChevronRightIcon
        class="size-3.5 shrink-0 opacity-50 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-disabled/trigger:hidden group-data-[state=open]/trigger:rotate-90 rtl:rotate-180 motion-reduce:transition-none"
      />
    </CollapsibleTrigger>
    <CollapsibleContent
      class="overflow-hidden data-[state=closed]:animate-[fd-collapsible-up_300ms_cubic-bezier(0.22,1,0.36,1)] data-[state=open]:animate-[fd-collapsible-down_300ms_cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
    >
      <div
        class="ms-[7.5px] mt-1.5 flex flex-col gap-1 border-s ps-4 pb-1 text-xs text-fd-muted-foreground"
      >
        <Link
          v-for="doc in links"
          :key="doc.url"
          :href="doc.url"
          class="truncate transition-colors hover:text-fd-accent-foreground"
        >
          {{ doc.title }}
        </Link>
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
