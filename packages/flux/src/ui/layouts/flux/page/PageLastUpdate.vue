<script setup lang="ts">
import { computed, onMounted, shallowRef, type HTMLAttributes } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";

const props = defineProps<
  { date: Date; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const t = useTranslations({ note: "page footer" });
// The date is empty on the server and during hydration, then shown in the timezone of the browser.
const mounted = shallowRef(false);
onMounted(() => {
  mounted.value = true;
});
const date = computed(() => (mounted.value ? props.date.toLocaleDateString() : ""));

const className = computed(() => cn("text-sm text-fd-muted-foreground", props.class));
</script>

<template>
  <p :class="className">{{ t("Last updated on") }} {{ date }}</p>
</template>
