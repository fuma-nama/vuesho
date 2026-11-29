<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import type { AsyncAPI } from "@vuesho/asyncapi";
import { getBindingKey } from "@vuesho/asyncapi/client";
import { useBindings } from "../../bindings";

/** What the address is in a broker, like a topic or a queue. */
const props = defineProps<{ protocol: string; channel: AsyncAPI.ChannelObject }>();
const t = useTranslations({ note: "channel address" });
const bindings = useBindings(() => props.channel.bindings);
const label = computed(() => {
  // Like `kafka` for `kafka-secure`.
  switch (getBindingKey(props.protocol)) {
    case "kafka":
    case "mqtt":
    case "googlepubsub":
    case "pulsar":
    case "sns":
    case "solace":
    case "mercure":
    case "ros2":
      return t("Topic");
    case "amqp":
      return bindings.value.get("amqp")?.is === "queue" ? t("Queue") : t("Routing Key");
    case "sqs":
      return t("Queue");
    case "nats":
      return t("Subject");
    case "redis":
      return t("Channel");
    case "ibmmq":
    case "jms":
    case "stomp":
    case "anypointmq":
      return t("Destination");
  }
});
</script>

<template>
  <span v-if="label" class="me-1.5 shrink-0 font-sans text-xs text-fd-muted-foreground">{{
    label
  }}</span>
</template>
