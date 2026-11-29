<script setup lang="ts">
import { computed, onMounted, shallowRef, useId, watch } from "vue";
import { Braces, RotateCcw, WandSparkles } from "../../icons";
import {
  GraphQLError,
  parse,
  print,
  validate,
  type DocumentNode,
  type GraphQLSchema,
} from "graphql";
import { useTranslations } from "vuesho/ui/translate";
import { iconButtonClassName, Section } from "@vuesho/api-docs/ui/components/playground/panels";
import { useGraphQL, useOperation } from "@vuesho/graphql/client";
import { CodeEditor } from "../../components/code-editor";

const props = defineProps<{ query: string }>();
const emit = defineEmits<{
  "update:query": [query: string];
  /** Loads the selected example again. */
  reset: [];
}>();
const t = useTranslations({ note: "graphql playground" });
const graphql = useGraphQL();
const operation = useOperation();
/** The errors listed under the editor. The others are counted. */
const maxErrors = 3;

function validateQuery(
  schema: GraphQLSchema,
  query: string,
): { document?: DocumentNode; errors: readonly GraphQLError[] } {
  if (query.trim().length === 0) return { errors: [] };

  try {
    const document = parse(query);
    return { document, errors: validate(schema, document) };
  } catch (e) {
    return { errors: e instanceof GraphQLError ? [e] : [] };
  }
}

// Validating is costly, so the errors trail the editor by a frame instead of blocking keystrokes, as the deferred
// value of the source does.
const deferredQuery = shallowRef(props.query);
onMounted(() => {
  watch(
    () => props.query,
    (query, _, onCleanup) => {
      const frame = requestAnimationFrame(() => {
        deferredQuery.value = query;
      });
      onCleanup(() => cancelAnimationFrame(frame));
    },
  );
});
const result = computed(() => validateQuery(graphql.value.schema, deferredQuery.value));
const errorsId = useId();

function format() {
  try {
    emit("update:query", print(parse(props.query)));
  } catch {
    // It was edited into an invalid document since it was validated.
  }
}
</script>

<template>
  <Section :icon="Braces" :title="t('Operation')">
    <template #actions>
      <div class="flex items-center -me-1.25">
        <button
          type="button"
          :title="t('Format')"
          :aria-label="t('Format')"
          :disabled="!result.document"
          :class="iconButtonClassName"
          @click="format"
        >
          <WandSparkles />
        </button>
        <button
          v-if="operation.examples.length > 0"
          type="button"
          :title="t('Reset')"
          :aria-label="t('Reset')"
          :class="iconButtonClassName"
          @click="emit('reset')"
        >
          <RotateCcw />
        </button>
      </div>
    </template>
    <CodeEditor
      :value="query"
      lang="graphql"
      :aria-label="t('Operation')"
      :aria-invalid="result.errors.length > 0"
      :aria-describedby="result.errors.length > 0 ? errorsId : undefined"
      @update:value="(next) => emit('update:query', next)"
    />
    <ul
      v-if="result.errors.length > 0"
      :id="errorsId"
      class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t px-4 py-2.5 font-mono text-xs"
    >
      <li
        v-for="(error, i) in result.errors.slice(0, maxErrors)"
        :key="i"
        class="col-span-2 grid grid-cols-subgrid"
      >
        <span class="text-fd-muted-foreground tabular-nums">{{
          error.locations && `${error.locations[0]!.line}:${error.locations[0]!.column}`
        }}</span>
        <span class="text-red-600 dark:text-red-400">{{ error.message }}</span>
      </li>
      <li v-if="result.errors.length > maxErrors" class="col-start-2 text-fd-muted-foreground">
        {{ t("+{count} more", { variables: { count: String(result.errors.length - maxErrors) } }) }}
      </li>
    </ul>
  </Section>
</template>
