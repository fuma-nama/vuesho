<script setup lang="ts">
import { computed, nextTick, provide, shallowRef, useTemplateRef, type HTMLAttributes } from "vue";
import { FilterIcon, FilterXIcon } from "../../../icons";
import { useSchemaUI } from "@vuesho/api-docs/json-schema";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import Breadcrumbs from "./Breadcrumbs.vue";
import { motionClassNames, scrollMarginClassName, TypeKey } from "./context";
import ObjectProperty from "./ObjectProperty.vue";
import SchemaDescription from "./SchemaDescription.vue";

/** The last schema of the path, with the path from `from` as breadcrumbs. */
const props = withDefaults(
  defineProps<{ from?: number; id?: string; class?: HTMLAttributes["class"] }>(),
  { from: 0 },
);
const slots = defineSlots<{ selector?: () => unknown; actions?: () => unknown }>();
const t = useTranslations({ note: "schema UI" });
const { path, open, back } = useSchemaUI();
const index = computed(() => path.value.length - 1);
const item = computed(() => path.value[index.value]!);
const panelKey = computed(() => `${index.value}\0${item.value.name}\0${item.value.$ref}`);
// The filter of each panel starts empty.
const filter = shallowRef({ key: "", value: "" });
const search = computed(() => (filter.value.key === panelKey.value ? filter.value.value : ""));
const query = computed(() => search.value.trim().toLowerCase());
// The side that the next panel slides in from.
const motion = shallowRef<keyof typeof motionClassNames>();
const header = useTemplateRef<HTMLDivElement>("header");
const filterable = computed(
  () => item.value.schema.type === "object" && item.value.schema.props.length > 0,
);
// The root property above already describes its own schema.
const described = computed(
  () => props.from > 0 && index.value === props.from && item.value.$ref === path.value[0]!.$ref,
);
const properties = computed(() => {
  const { schema } = item.value;
  if (schema.type !== "object") return [];
  return schema.props.filter(
    (prop) => !query.value || prop.name.toLowerCase().includes(query.value),
  );
});

// The opened schema replaces the properties above, so this scrolls back to the breadcrumbs.
async function navigate(direction: keyof typeof motionClassNames, update: () => void) {
  // The panel renders before the scroll, since Safari stops a scroll when the layout changes.
  motion.value = direction;
  update();
  await nextTick();
  header.value?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

provide(TypeKey, {
  open: (name, $ref) => void navigate("forward", () => open(name, $ref)),
});

const className = computed(() =>
  cn(
    // A scroll container, like `overflow-hidden`, would drop the scroll margin of the header.
    "@container overflow-clip rounded-xl border bg-fd-card text-fd-card-foreground",
    scrollMarginClassName,
    props.class,
  ),
);
const headerClassName = cn("not-prose flex flex-wrap border-b", scrollMarginClassName);
const actionsClassName = computed(() =>
  cn(
    "flex h-9 items-center gap-1 pe-1",
    // It takes a row of its own in narrow cards, to leave the breadcrumbs room.
    filterable.value && "@max-xl:basis-full @max-xl:border-t @max-xl:ps-1.5",
  ),
);
const panelClassName = computed(() =>
  cn(
    "px-3",
    motion.value &&
      "starting:opacity-0 motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]",
    motion.value && motionClassNames[motion.value],
  ),
);
function onFilter(event: Event) {
  filter.value = { key: panelKey.value, value: (event.target as HTMLInputElement).value };
}
</script>

<template>
  <div :id="id" :class="className">
    <div ref="header" :class="headerClassName">
      <div
        v-if="slots.selector"
        class="flex h-9 basis-full items-center border-b ps-1.5 pe-1 text-[0.8125rem]"
      >
        <slot name="selector" />
      </div>
      <Breadcrumbs
        :from="from"
        :unions="item.unions"
        @back="(index) => navigate('back', () => back(index))"
      />
      <div v-if="filterable || slots.actions" :class="actionsClassName">
        <label
          v-if="filterable"
          class="flex h-7 cursor-text items-center gap-1.5 rounded-md border bg-fd-secondary px-2 text-fd-muted-foreground transition-shadow focus-within:ring-1 focus-within:ring-fd-ring @max-xl:flex-1 @xl:w-40"
        >
          <FilterIcon class="size-3.5 shrink-0" />
          <input
            :value="search"
            :aria-label="t('Filter Properties')"
            :placeholder="t('Filter Properties')"
            class="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-fd-foreground outline-hidden placeholder:text-fd-muted-foreground"
            @input="onFilter"
          />
        </label>
        <slot name="actions" />
      </div>
    </div>
    <div :key="panelKey" :class="panelClassName">
      <SchemaDescription v-if="!described" :schema="item.schema" class="py-2.5" />
      <template v-if="item.schema.type === 'object'">
        <ObjectProperty
          v-for="prop in properties"
          :key="prop.name"
          :name="prop.name"
          :type="prop.$type"
          :required="prop.required"
          :parent-index="index"
        />
        <div
          v-if="properties.length === 0 && query"
          class="not-prose my-3 flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center text-fd-muted-foreground"
        >
          <FilterXIcon class="box-content size-4 rounded-lg border bg-fd-secondary p-2" />
          <p>
            {{ t("No property matching") }}
            <span class="font-medium break-all text-fd-foreground">{{ `"${search}"` }}</span>
          </p>
        </div>
      </template>
      <ObjectProperty
        v-else-if="item.schema.type === 'array'"
        name="[index: integer]"
        :type="item.schema.item.$type"
        :parent-index="index"
      />
    </div>
  </div>
</template>
