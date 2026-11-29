<script setup lang="ts">
import { computed, onErrorCaptured, onMounted, shallowRef, watch } from "vue";
import { CircleAlert } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { useStory, useStoryArgs } from "../../provider";
import { splitArgs } from "../../utils/args";

const emit = defineEmits<{ reset: [] }>();
const t = useTranslations({ note: "story error boundary" });
const { Component } = useStory();
const args = useStoryArgs();
const parts = computed(() => splitArgs(args.value));
const resetClassName = cn(buttonVariants({ variant: "secondary", size: "sm" }));

// The error boundary of the source: an error of the component shows here once the page is mounted. An error on the
// server isn't caught, so it fails the render of the page.
const failure = shallowRef<{ error: unknown }>();
let mounted = false;
onMounted(() => {
  mounted = true;
});
onErrorCaptured((error) => {
  if (!mounted) return;
  failure.value = { error };
  return false;
});
// It recovers once the arguments change.
watch(args, () => {
  failure.value = undefined;
});
</script>

<template>
  <div class="rounded-md border bg-fd-background px-2.25 py-4">
    <div v-if="failure" role="alert" class="flex flex-col items-start gap-2 text-sm">
      <p class="inline-flex items-center gap-2 font-medium">
        <CircleAlert class="size-3.5 shrink-0 text-fd-error" />
        {{ t("Encountered error when rendering the component.") }}
      </p>
      <p class="font-mono text-xs break-all text-fd-muted-foreground">
        {{ failure.error instanceof Error ? failure.error.message : String(failure.error) }}
      </p>
      <button type="button" :class="resetClassName" @click="emit('reset')">{{ t("Reset") }}</button>
    </div>
    <component :is="Component" v-else v-bind="parts.props">
      <template v-for="(content, name) in parts.slots" :key="name" #[name]>{{ content }}</template>
    </component>
  </div>
</template>
