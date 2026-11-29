<script setup lang="ts">
import { computed, useId } from "vue";
import { ChevronRight } from "../../icons";
import { isPlainObject, useFieldValue, type FieldKey } from "@vuesho/stf";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import Row from "./Row.vue";
import { slotClassName } from "./shared";

/** An object or array, opened in its own panel. */
const props = defineProps<{ name: string; fieldName: FieldKey; type: string; required: boolean }>();
const emit = defineEmits<{ navigate: [] }>();
const t = useTranslations({ note: "story arguments form" });
const id = useId();
const [preview] = useFieldValue(() => props.fieldName, {
  compute(value): string | null {
    if (Array.isArray(value)) {
      if (value.length === 0) return "[]";
      return value.length === 1
        ? t("1 item")
        : t("{count} items", { variables: { count: String(value.length) } });
    }
    if (!isPlainObject(value)) return null;
    const keys = Object.keys(value);
    if (keys.length === 0) return "{}";
    return `{ ${keys.slice(0, 3).join(", ")}${keys.length > 3 ? ", …" : ""} }`;
  },
});
const previewClassName = computed(() =>
  cn(
    "min-w-0 flex-1 truncate pe-2 font-mono text-xs",
    preview.value === null ? "text-fd-muted-foreground/70" : "text-fd-muted-foreground",
  ),
);
</script>

<template>
  <Row :name="name" :required="required" :html-for="id">
    <button
      :id="id"
      type="button"
      class="group/nav flex min-w-0 flex-1 items-center ps-3 text-start outline-hidden"
      @click="emit('navigate')"
    >
      <span :class="previewClassName">{{ preview ?? t("Not set") }}</span>
      <span
        :title="type"
        class="max-w-1/2 shrink-0 truncate pe-1 font-mono text-xs text-fd-muted-foreground"
      >
        {{ type }}
      </span>
      <span :class="slotClassName">
        <ChevronRight
          class="size-3.5 text-fd-muted-foreground transition-transform duration-200 group-hover/nav:translate-x-0.5 motion-reduce:transition-none"
        />
      </span>
    </button>
  </Row>
</template>
