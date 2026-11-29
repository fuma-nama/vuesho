<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import {
  AccordionContent,
  AccordionHeader,
  AccordionItem,
  AccordionTrigger,
} from "../ui/accordion";
import CopyButton from "./CopyButton.vue";

const props = defineProps<
  {
    /** The title. The slot `title` takes other content. */
    title?: string;
    id?: string;
    value?: string;
  } & /* @vue-ignore */ Omit<HTMLAttributes, "title">
>();
const resolved = computed(() => props.value ?? String(props.title));
// Turning off `unmount-on-hide` matches `hiddenUntilFound` of Base UI: closed content stays in the DOM with
// `hidden="until-found"`, so find-in-page can reveal it.
</script>

<template>
  <AccordionItem :value="resolved" :unmount-on-hide="false">
    <AccordionHeader :id="id" :data-accordion-value="resolved">
      <AccordionTrigger>
        <slot name="title">{{ title }}</slot>
      </AccordionTrigger>
      <CopyButton v-if="id" :id="id" />
    </AccordionHeader>
    <AccordionContent>
      <div
        class="px-4 pb-2 text-[0.9375rem] prose-no-margin [&[hidden]:not([hidden='until-found'])]:hidden"
      >
        <slot />
      </div>
    </AccordionContent>
  </AccordionItem>
</template>
