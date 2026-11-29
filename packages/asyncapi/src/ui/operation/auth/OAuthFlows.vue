<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import type { AsyncAPI } from "@vuesho/asyncapi";
import Detail from "./Detail.vue";
import Details from "./Details.vue";
import UrlDetail from "./UrlDetail.vue";

const props = defineProps<{ flows: AsyncAPI.OAuthFlowsObject }>();
const t = useTranslations({ note: "security scheme" });
const items = computed(() => {
  const names = {
    authorizationCode: t("Authorization code"),
    clientCredentials: t("Client credentials"),
    implicit: t("Implicit"),
    password: t("Password"),
  };

  return Object.entries(names).flatMap(([key, title]) => {
    const flow = props.flows[key as keyof typeof names] as
      | Partial<AsyncAPI.OAuthFlowObject>
      | undefined;
    if (!flow) return [];

    return [{ key, title, flow, scopes: Object.entries(flow.availableScopes ?? {}) }];
  });
});
</script>

<template>
  <Details v-for="{ key, title, flow, scopes } in items" :key="key" :title="title">
    <UrlDetail :label="t('Authorization URL')" :url="flow.authorizationUrl" />
    <UrlDetail :label="t('Token URL')" :url="flow.tokenUrl" />
    <UrlDetail :label="t('Refresh URL')" :url="flow.refreshUrl" />
    <Detail v-if="scopes.length > 0" :label="t('Scopes')">
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <template v-for="[scope, description] in scopes" :key="scope">
          <dt>
            <code>{{ scope }}</code>
          </dt>
          <dd class="text-fd-muted-foreground">{{ description }}</dd>
        </template>
      </dl>
    </Detail>
  </Details>
</template>
