<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import { useServer } from "@vuesho/asyncapi/client";
import { SectionHeader } from "../section";
import RequirementCard from "./RequirementCard.vue";
import { useSecurityGroups } from "./security-groups";

/**
 * The security schemes of the server and of the operation. One of each list authorizes the operation.
 */
defineProps<{ headingLevel: number }>();
const t = useTranslations({ note: "operation page" });
const groups = useSecurityGroups();
const { server } = useServer();
// The lists differ by server, so a card is keyed by the server, which selects its first scheme again.
</script>

<template>
  <template v-if="groups.length > 0">
    <SectionHeader id="authorization" :depth="headingLevel" :title="t('Authorization')" />
    <div class="flex flex-col gap-4">
      <div v-for="(items, i) in groups" :key="i">
        <p v-if="groups.length > 1" class="mb-2 text-sm text-fd-muted-foreground not-prose">
          {{ i === 0 ? t("To connect to the server") : t("To perform the operation") }}
        </p>
        <RequirementCard :key="server?.id" :items="items" />
      </div>
    </div>
  </template>
</template>
