<script setup lang="ts">
import type { PropType } from "vue";
import { Check, Copy, ExternalLink } from "../../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";
import { useTranslations } from "vuesho/ui/translate";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { iconButtonClassName } from "@vuesho/api-docs/ui/components/playground/panels";
import type { DeviceUserCode } from "@vuesho/openapi/playground";

/** Shows the code of a device authorization until users enter it. */
const props = defineProps({
  code: { type: Object as PropType<DeviceUserCode>, required: true },
});
const emit = defineEmits<{ cancel: [] }>();
const t = useTranslations({ note: "OAuth dialog" });
const tPlayground = useTranslations({ note: "playground" });
const [isCopied, onCopy] = useCopyButton(() => navigator.clipboard.writeText(props.code.userCode));
const openClassName = cn(buttonVariants({ variant: "primary", size: "sm" }), "gap-1.5 px-3");
const cancelClassName = cn(buttonVariants({ variant: "secondary", size: "sm" }), "shrink-0 px-3");
</script>

<template>
  <div
    class="flex flex-col items-center gap-4 border-b px-4 py-8 text-center starting:opacity-0 motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:starting:translate-y-1"
  >
    <p class="text-xs text-fd-muted-foreground">
      {{ t("Enter this code on the verification page.") }}
    </p>
    <div class="flex items-center gap-1 rounded-lg border bg-fd-secondary py-1 ps-4 pe-1">
      <code class="font-mono text-xl font-medium tracking-widest select-all">
        {{ code.userCode }}
      </code>
      <button
        type="button"
        :aria-label="
          isCopied
            ? tPlayground('Copied', { note: 'aria-label' })
            : tPlayground('Copy', { note: 'aria-label' })
        "
        :class="iconButtonClassName"
        @click="onCopy"
      >
        <Check v-if="isCopied" />
        <Copy v-else />
      </button>
    </div>
    <a
      :href="code.verificationUriComplete ?? code.verificationUri"
      target="_blank"
      rel="noreferrer"
      :class="openClassName"
    >
      {{ t("Open verification page") }}
      <ExternalLink class="size-3.5" />
    </a>
  </div>
  <div class="flex items-center gap-3 px-4 py-3">
    <p class="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-fd-muted-foreground">
      <Spinner class="size-3" />
      {{ t("Waiting for authorization...") }}
    </p>
    <button type="button" :class="cancelClassName" @click="emit('cancel')">
      {{ t("Cancel") }}
    </button>
  </div>
</template>
