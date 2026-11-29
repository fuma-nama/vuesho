<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import { DialogRoot } from "reka-ui";
import { DialogPopup, PlaygroundTrigger } from "@vuesho/api-docs/ui/components/dialog";
import { StatusDot } from "@vuesho/api-docs/ui/components/playground/log";
import { usePlayground } from "@vuesho/graphql/playground";
import { OperationBar } from "../operation/bar";
import PlaygroundDialog from "./PlaygroundDialog.vue";

/** The bar of the operation, with a playground dialog that sends it. */
const t = useTranslations({ note: "graphql playground" });
const playground = usePlayground();
const { status, log } = playground;
</script>

<template>
  <DialogRoot @update:open="(open) => open && playground.open()">
    <OperationBar>
      <PlaygroundTrigger>
        <StatusDot
          v-if="status !== 'closed'"
          :status="status"
          :activity="log.at(-1)?.id"
          :label="status === 'open' ? t('Subscribed') : t('Subscribing')"
          class="ring-fd-primary-foreground/30"
        />
      </PlaygroundTrigger>
    </OperationBar>
    <DialogPopup class="sm:h-[min(52rem,calc(100dvh-3rem))] sm:w-[min(80rem,calc(100vw-3rem))]">
      <PlaygroundDialog :playground="playground" />
    </DialogPopup>
  </DialogRoot>
</template>
