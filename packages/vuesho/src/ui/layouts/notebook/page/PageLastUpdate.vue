<script setup lang="ts">
import { computed, onMounted, shallowRef, type HTMLAttributes } from "vue";
import { useTranslations } from "../../../translate";
import { cn } from "cn";

/** The other attributes reach the `<p>`. */
const props = defineProps<
  { date: Date; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const t = useTranslations({ note: "page footer" });
const className = computed(() => cn("text-sm text-fd-muted-foreground", props.class));
// The date is empty on the server and during hydration, then shown in the timezone of the browser.
const mounted = shallowRef(false);
onMounted(() => {
  mounted.value = true;
});
const date = computed(() => (mounted.value ? props.date.toLocaleDateString() : ""));
</script>

<template>
  <p :class="className">{{ t("Last updated on") }} {{ date }}</p>
</template>
