<script setup lang="ts">
import { computed, type TimeHTMLAttributes } from "vue";

const props = defineProps<
  {
    /** An ISO date, as the data of a post gives it. */
    date: string;
  } & /* @vue-ignore */ TimeHTMLAttributes
>();
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const value = computed(() => new Date(props.date));
// The text of `toDateString()`, as in the source, in UTC. The source renders it on the server only, while the app
// renders it in the browser too, whose time zone would give another day than the server's.
const text = computed(() => {
  const date = value.value;
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${WEEKDAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${day} ${date.getUTCFullYear()}`;
});
</script>

<template>
  <time :datetime="value.toISOString()">{{ text }}</time>
</template>
