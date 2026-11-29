<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { PanelHeader } from "../panels";
import ClearButton from "./ClearButton.vue";

/** A request without a response, like a network error. */
const props = defineProps<
  {
    message: string;
    url: string;
    class?: HTMLAttributes["class"];
  } & /* @vue-ignore */ HTMLAttributes
>();
const emit = defineEmits<{ clear: [] }>();
const t = useTranslations({ note: "playground result display" });
const className = computed(() => cn("flex min-h-0 flex-1 flex-col", props.class));
</script>

<template>
  <div :class="className">
    <PanelHeader>
      <span class="size-2 shrink-0 rounded-full bg-red-500" />
      <span class="text-[0.8125rem] font-medium">{{ t("Request Failed") }}</span>
      <ClearButton class="ms-auto" @click="emit('clear')" />
    </PanelHeader>
    <div class="flex flex-col gap-3 overflow-auto p-4 text-sm">
      <p>{{ message }}</p>
      <p class="font-mono text-xs break-all text-fd-muted-foreground">{{ url }}</p>
      <p class="rounded-lg border bg-fd-secondary p-3 text-xs text-fd-muted-foreground">
        {{
          t(
            "Check the server URL. If the API does not allow cross-origin requests from this site, a proxy is needed.",
          )
        }}
      </p>
    </div>
  </div>
</template>
