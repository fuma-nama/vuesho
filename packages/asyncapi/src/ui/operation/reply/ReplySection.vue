<script setup lang="ts">
import { computed } from "vue";
import { T, useTranslations } from "vuesho/ui/translate";
import { useOperation, type OperationReply } from "@vuesho/asyncapi/client";
import { DirectionBadge } from "../../components/direction";
import { Markdown } from "../../components/markdown";
import { Address } from "../connection";
import { MessageList } from "../messages";
import { SectionHeader } from "../section";

/**
 * The reply of a request, which goes the other way of the operation.
 */
const props = defineProps<{ reply: OperationReply; headingLevel: number }>();
const t = useTranslations({ note: "operation page" });
const operation = useOperation();
const to = computed(() => {
  const { address, channel } = props.reply;
  if (address) return "address";
  if (channel === operation.value.channel) return "same";
  if (channel?.address) return "channel";
});
</script>

<template>
  <SectionHeader id="reply" :depth="headingLevel" :title="t('Reply')">
    <DirectionBadge :action="operation.action === 'send' ? 'receive' : 'send'" />
  </SectionHeader>
  <div v-if="to" class="mb-3 text-fd-muted-foreground prose-no-margin">
    <p v-if="to === 'address'">
      <T text="Sent to the address at {location} of the request." note="operation page">
        <template #location>
          <code>{{ reply.address!.location }}</code>
        </template>
      </T>
    </p>
    <p v-else-if="to === 'same'">{{ t("Sent back on the same channel.") }}</p>
    <div v-else class="not-prose flex flex-wrap items-center gap-2 text-sm">
      {{ t("Sent to") }}
      <Address :value="reply.channel!.address!" class="font-mono text-[0.8125rem]" />
    </div>
    <Markdown v-if="reply.address?.description" :md="reply.address.description" />
  </div>
  <MessageList id="reply" :messages="reply.messages" :heading-level="headingLevel + 1" />
</template>
