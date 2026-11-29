<script setup lang="ts">
import { computed, shallowRef, type HTMLAttributes, type PropType } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  Crumb,
  FieldPanel,
  OverviewLayer,
  Panel,
  PanelNav,
  useFieldStack,
} from "@vuesho/api-docs/ui/components/playground/panels";
import type { Playground, PlaygroundClientOptions } from "@vuesho/openapi/playground";
import type { AuthTarget } from "./context";
import Overview from "./Overview.vue";

/** The overview of all request inputs, where nested fields open in their own panel. */
const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
  renderParameterField: {
    type: Function as PropType<PlaygroundClientOptions["renderParameterField"]>,
    default: undefined,
  },
  renderBodyField: {
    type: Function as PropType<PlaygroundClientOptions["renderBodyField"]>,
    default: undefined,
  },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const emit = defineEmits<{ submit: [event: Event] }>();
const t = useTranslations({ note: "playground" });
const fields = useFieldStack();
const authorizing = shallowRef<AuthTarget | null>(null);
const sectionNames = computed<Record<string, string>>(() => ({
  path: t("Path"),
  query: t("Query"),
  header: t("Header"),
  cookie: t("Cookies"),
  body: t("Body"),
}));
const className = computed(() => cn("@container grid min-h-0", props.class));
const onNavigate = fields.openNested([]);

function close() {
  authorizing.value = null;
}
// Auth panels are outside the request form.
</script>

<template>
  <div :class="className">
    <form novalidate class="contents" @submit="(e) => emit('submit', e)">
      <OverviewLayer :covered="authorizing !== null || fields.stack.value.length > 0">
        <Overview
          :auth="playground.auth"
          :body="playground.body.value"
          :section-names="sectionNames"
          :render-parameter-field="renderParameterField"
          :render-body-field="renderBodyField"
          @navigate="onNavigate"
          @authorize="(target) => (authorizing = target)"
        />
      </OverviewLayer>
      <FieldPanel
        v-if="!authorizing && fields.stack.value.length > 0"
        :fields="fields"
        :root="sectionNames[fields.stack.value[0].fieldName[0]]"
      />
    </form>
    <Panel v-if="authorizing" id="auth" motion="forward">
      <template #nav>
        <PanelNav :root="t('Authorization')" @root="close" @back="close">
          <Crumb>
            <span aria-current="page" class="truncate px-1.5 py-1 font-mono font-medium">
              {{ authorizing.field.schemeId }}
            </span>
          </Crumb>
        </PanelNav>
      </template>
      <component :is="authorizing.component" :field="authorizing.field" :close="close" />
    </Panel>
  </div>
</template>
