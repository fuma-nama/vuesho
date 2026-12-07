<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, type PropType } from "vue";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { StfProvider, useDataEngine, useStf } from "@vuesho/stf";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { useQuery } from "../../../utils/use-query";
import {
  CheckRow,
  SelectRow,
  TextRow,
  ValueRow,
} from "@vuesho/api-docs/ui/components/playground/fields";
import type { OAuthFlows } from "@vuesho/openapi";
import { useOpenAPI, useServer } from "@vuesho/openapi/client";
import {
  requestOAuthToken,
  useAuthRedirect,
  type AuthField,
  type DeviceUserCode,
  type OAuthFlowType,
  type OAuthInput,
} from "@vuesho/openapi/playground";
import DeviceVerification from "./DeviceVerification.vue";

type Credentials = Pick<OAuthInput, "clientId" | "clientSecret" | "username" | "password">;

const props = defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
  flows: { type: Object as PropType<OAuthFlows>, required: true },
  close: { type: Function as PropType<() => void>, required: true },
});
const t = useTranslations({ note: "OAuth dialog" });
const engine = useDataEngine();
const redirect = useAuthRedirect(() => props.field);
const runtime = useOpenAPI();
const storageKey = `${runtime.value.storageKeyPrefix}oauth-${props.field.schemeId}`;
const { resolveUrl } = useServer();
const type = shallowRef(Object.keys(props.flows)[0] as OAuthFlowType);
const clientAuth = shallowRef<"body" | "header">("header");
const scopes = shallowRef(new Set(props.field.scopes));
const userCode = shallowRef<DeviceUserCode>();
let controller: AbortController | undefined;
const stf = useStf({});
const location = shallowRef<{ origin: string; pathname: string }>();
onMounted(() => {
  location.value = { origin: window.location.origin, pathname: window.location.pathname };
  let stored: Partial<Credentials> = {};
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Credentials;
  } catch {
    // Blocked storage or a malformed value.
  }
  if (stored.clientId !== undefined) stf.dataEngine.update(["clientId"], stored.clientId);
});

const stringField: Exclude<JsonSchema, boolean> = { type: "string" };
const secretField: Exclude<JsonSchema, boolean> = { type: "string", format: "password" };

const flowItems = computed(() => {
  const flowInfo: Record<OAuthFlowType, { name: string; description: string }> = {
    authorizationCode: {
      name: t("Authorization code"),
      description: t("Authenticate with 3rd party services"),
    },
    clientCredentials: {
      name: t("Client Credentials"),
      description: t("Intended for the server-to-server authentication."),
    },
    implicit: {
      name: t("Implicit"),
      description: t("Retrieve the access token directly."),
    },
    password: {
      name: t("Resource Owner Password Flow"),
      description: t("Authenticate using username and password."),
    },
    deviceAuthorization: {
      name: t("Device Authorization"),
      description: t("Authenticate with device."),
    },
  };

  return Object.keys(props.flows).map((key) => ({
    value: key,
    label: flowInfo[key as OAuthFlowType].name,
    description: flowInfo[key as OAuthFlowType].description,
  }));
});
const clientAuthItems = computed(() => [
  {
    value: "header",
    label: t("Send as Basic Auth header"),
    description: t("Send the client ID and secret in the Authorization header."),
  },
  {
    value: "body",
    label: t("Send client credentials in body"),
    description: t("Include the client ID and secret in the token request body."),
  },
]);
const redirects = computed(() => type.value === "authorizationCode" || type.value === "implicit");
const serverUrl = computed(() => resolveUrl());
const urls = computed(() => {
  const flow = props.flows[type.value] as
    | Partial<Record<"authorizationUrl" | "deviceAuthorizationUrl" | "tokenUrl", string>>
    | undefined;
  const resolve = (url?: string) => (url ? new URL(url, serverUrl.value).href : undefined);

  return {
    authorization: resolve(flow?.authorizationUrl),
    deviceAuthorization: resolve(flow?.deviceAuthorizationUrl),
    token: resolve(flow?.tokenUrl),
  };
});
const redirectUri = computed(() => {
  if (!location.value) return;
  const { origin, pathname } = location.value;
  return new URL(runtime.value.oauthRedirectUrl ?? pathname, origin).href;
});
const scopeOptions = computed(() => {
  const out: Record<string, string> = { ...props.flows[type.value]?.scopes };
  for (const scope of props.field.scopes) out[scope] ??= "";
  return out;
});
const note = computed(() => {
  if (redirects.value) return t("You will be redirected to authorize, then back to this page.");
  if (type.value === "deviceAuthorization") {
    return t("You will get a code to enter on the verification page.");
  }
  return undefined;
});

const { start, isLoading, error } = useQuery(async () => {
  const credentials = stf.dataEngine.getData() as Credentials;
  try {
    // The secrets are not stored.
    localStorage.setItem(storageKey, JSON.stringify({ clientId: credentials.clientId }));
  } catch {
    // With blocked storage, the client ID is not remembered.
  }
  const current = (controller = new AbortController());

  try {
    const token = await requestOAuthToken(props.field.scheme, type.value, {
      ...credentials,
      schemeId: props.field.schemeId,
      scopes: Array.from(scopes.value),
      clientAuth: clientAuth.value,
      serverUrl: serverUrl.value,
      redirectUrl: runtime.value.oauthRedirectUrl,
      proxyUrl: runtime.value.proxyUrl,
      redirect,
      onUserCode: (code) => {
        userCode.value = code;
      },
      signal: current.signal,
    });
    if (!token) return;

    engine.value.update(props.field.fieldName, token);
    props.close();
  } catch (e) {
    if (!current.signal.aborted) throw e;
  } finally {
    userCode.value = undefined;
  }
});

onBeforeUnmount(() => controller?.abort());

function cancel() {
  controller?.abort();
}

function setScope(scope: string, checked: boolean) {
  const next = new Set(scopes.value);
  if (checked) next.add(scope);
  else next.delete(scope);
  scopes.value = next;
}

const noteClassName = computed(() =>
  cn("min-w-0 flex-1 text-xs", error.value ? "text-red-400" : "text-fd-muted-foreground"),
);
const submitClassName = cn(
  buttonVariants({ variant: "primary", size: "sm" }),
  "shrink-0 gap-1.5 px-3",
);
</script>

<template>
  <DeviceVerification v-if="userCode" :code="userCode" @cancel="cancel" />
  <StfProvider v-else :value="stf">
    <form novalidate @submit.prevent="start()">
      <SelectRow
        name="flow"
        :value="type"
        :items="flowItems"
        @update:value="(v) => (type = v as OAuthFlowType)"
      />
      <ValueRow
        name="client_id"
        :required="type !== 'password'"
        :description="t('The client ID of your OAuth application.')"
        :field-name="['clientId']"
        :field="stringField"
      />
      <ValueRow
        v-if="type !== 'implicit'"
        name="client_secret"
        :required="type === 'clientCredentials'"
        :description="t('The client secret of your OAuth application.')"
        :field-name="['clientSecret']"
        :field="secretField"
      />
      <template v-if="type === 'password'">
        <ValueRow name="username" required :field-name="['username']" :field="stringField" />
        <ValueRow name="password" required :field-name="['password']" :field="secretField" />
      </template>
      <SelectRow
        v-if="type !== 'implicit'"
        name="client_auth"
        :value="clientAuth"
        :items="clientAuthItems"
        @update:value="(v) => (clientAuth = v as 'body' | 'header')"
      />
      <TextRow v-if="urls.authorization" name="authorization_url">{{ urls.authorization }}</TextRow>
      <TextRow v-if="urls.deviceAuthorization" name="device_authorization_url">{{
        urls.deviceAuthorization
      }}</TextRow>
      <TextRow v-if="urls.token" name="token_url">{{ urls.token }}</TextRow>
      <TextRow
        v-if="redirects && redirectUri"
        name="redirect_uri"
        :description="t('Add this to the allowed redirect URIs of your OAuth application.')"
        copyable
        >{{ redirectUri }}</TextRow
      >
      <template v-if="Object.keys(scopeOptions).length > 0">
        <p class="flex h-9 items-center border-b px-4 text-xs font-medium text-fd-muted-foreground">
          {{ t("Scopes") }}
        </p>
        <CheckRow
          v-for="(description, scope) in scopeOptions"
          :key="scope"
          :name="scope"
          :checked="scopes.has(scope)"
          @update:checked="(checked) => setScope(scope, checked)"
        >
          {{ description }}
        </CheckRow>
      </template>
      <div class="flex items-center gap-3 px-4 py-3">
        <p :class="noteClassName">{{ error ? String(error) : note }}</p>
        <button type="submit" :disabled="isLoading" :class="submitClassName">
          <Spinner v-if="isLoading" class="size-3" />
          {{ t("Authorize") }}
        </button>
      </div>
    </form>
  </StfProvider>
</template>
