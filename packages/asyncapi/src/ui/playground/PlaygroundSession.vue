<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { DialogRoot } from "reka-ui";
import { DialogPopup, PlaygroundTrigger } from "@vuesho/api-docs/ui/components/dialog";
import { StatusDot } from "@vuesho/api-docs/ui/components/playground/log";
import { usePlayground } from "@vuesho/asyncapi/playground";
import { ConnectionBar } from "../operation/connection";
import PlaygroundDialog from "./PlaygroundDialog.vue";

const t = useTranslations({ note: "playground" });
const playground = usePlayground();
const { status, log } = playground;
const activity = computed(() => log.value.at(-1)?.id);
</script>

<template>
  <DialogRoot>
    <ConnectionBar>
      <PlaygroundTrigger>
        <template v-if="status !== 'closed'" #default>
          <StatusDot
            :status="status"
            :activity="activity"
            :label="status === 'open' ? t('Connected') : t('Connecting')"
            class="ring-fd-primary-foreground/30"
          />
        </template>
      </PlaygroundTrigger>
    </ConnectionBar>
    <DialogPopup class="sm:h-[min(52rem,calc(100dvh-3rem))] sm:w-[min(80rem,calc(100vw-3rem))]">
      <PlaygroundDialog :playground="playground" />
    </DialogPopup>
  </DialogRoot>
</template>
