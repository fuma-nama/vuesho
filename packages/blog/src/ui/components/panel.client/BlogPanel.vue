<script setup lang="ts">
import { ChevronDown, ShareIcon } from "../../icons";
import { computed, shallowRef } from "vue";
import { TOCScrollArea, useTOCItems } from "vuesho/ui/components/toc";
import { TOCItem, TOCItems } from "vuesho/ui/components/toc/default";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "vuesho/ui/components/ui/collapsible";
import { T } from "vuesho/ui/translate";
import { cn } from "cn";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";

const panelButton =
  "inline-flex items-center font-medium gap-2 px-3 py-2 transition-all duration-150 rounded-lg hover:text-fd-accent-foreground hover:bg-fd-accent active:scale-95";

const items = useTOCItems();
const open = shallowRef(false);
const [isSuccessful, onCopy] = useCopyButton(() => {
  if (navigator.share) {
    return navigator.share({ title: document.title, url: location.href });
  } else {
    return navigator.clipboard.writeText(location.href);
  }
});
const triggerClass = cn(panelButton, "min-w-0");
const chevronClass = computed(() =>
  cn("size-3.5 shrink-0 text-fd-muted-foreground transition-transform", open.value && "rotate-180"),
);
const shareClass = cn(panelButton, "ms-auto text-fd-muted-foreground");
</script>

<template>
  <Collapsible
    v-model:open="open"
    class="fixed w-full max-w-[calc(100%---spacing(4))] left-1/2 -translate-x-1/2 bottom-2 border shadow-md text-sm bg-fd-secondary/80 backdrop-blur-sm z-20 p-1 rounded-xl sm:max-w-[400px] sm:bottom-4"
  >
    <CollapsibleContent>
      <TOCScrollArea class="max-h-[min(600px,calc(100vh---spacing(30)))]">
        <TOCItems>
          <TOCItem v-for="item in items" :key="item.url" :item="item" @click="open = false" />
        </TOCItems>
      </TOCScrollArea>
    </CollapsibleContent>
    <div class="flex flex-row gap-2">
      <CollapsibleTrigger v-if="items.length > 0" :class="triggerClass">
        <span class="truncate">
          <T text="Table of Contents" note="blog panel" />
        </span>
        <ChevronDown :class="chevronClass" />
      </CollapsibleTrigger>
      <button :class="shareClass" @click="onCopy">
        <ShareIcon class="size-3.5 shrink-0" />
        <T v-if="isSuccessful" text="Copied" note="blog panel" />
        <T v-else text="Share" note="blog panel" />
      </button>
    </div>
  </Collapsible>
</template>
