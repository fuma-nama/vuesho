<script setup lang="ts">
import { computed, shallowRef, type PropType } from "vue";
import { ChevronRight, X } from "../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { DialogClose, DialogRoot, DialogTitle, DialogTrigger } from "reka-ui";
import { AnchorSection, useAnchorLink } from "@vuesho/api-docs/ui/auto-anchor";
import { DialogPopup } from "@vuesho/api-docs/ui/components/dialog";
import type { OperationCallback } from "@vuesho/openapi/client";
import { EndpointBar } from "../components/endpoint";
import { MethodLabel } from "../components/method-label";
import Operation from "./Operation.vue";

const props = defineProps({
  item: { type: Object as PropType<OperationCallback>, required: true },
  path: { type: String, required: true },
  headingLevel: { type: Number, required: true },
});
const t = useTranslations({ note: "operation page" });
const segments = computed(() => ["callbacks", props.item.name, props.item.path, props.item.method]);
const open = shallowRef(false);
const anchorRef = useAnchorLink(segments, () => {
  open.value = true;
});
const closeClass = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "ms-auto shrink-0 text-fd-muted-foreground",
);
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger
      class="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 border-t px-4 py-3 text-start transition-colors first:border-t-0 hover:bg-fd-accent/40 focus-visible:bg-fd-accent/40 focus-visible:outline-hidden"
    >
      <span class="col-span-2 font-mono text-[0.8125rem] font-medium">{{ item.name }}</span>
      <ChevronRight
        class="row-span-2 ms-1 size-4 self-center text-fd-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
      />
      <MethodLabel :method="item.method" class="text-xs" />
      <code class="text-xs wrap-anywhere text-fd-muted-foreground">{{ item.path }}</code>
    </DialogTrigger>
    <DialogPopup class="sm:max-h-[min(52rem,calc(100dvh-3rem))] sm:w-[min(64rem,calc(100vw-3rem))]">
      <div class="flex h-12 shrink-0 items-center gap-2 ps-4 pe-2 sm:ps-5">
        <DialogTitle class="truncate font-mono text-sm font-medium">{{ item.name }}</DialogTitle>
        <DialogClose as-child>
          <button :aria-label="t('Close')" :class="closeClass">
            <X />
          </button>
        </DialogClose>
      </div>
      <EndpointBar
        :method="item.method"
        :route="item.path"
        :deprecated="item.operation.deprecated"
        class="mx-3 mb-3 shrink-0 sm:mx-4"
      />
      <div
        :ref="anchorRef"
        class="fd-scroll-container prose prose-sm min-h-0 flex-1 overflow-y-auto border-t p-5 @container [--fd-docs-row-3:0px]"
      >
        <AnchorSection :segments="segments">
          <Operation
            type="webhook"
            :path="path"
            :heading-level="headingLevel"
            :method="item.method"
            :path-item="item.pathItem"
            :operation="item.operation"
          />
        </AnchorSection>
      </div>
    </DialogPopup>
  </DialogRoot>
</template>
