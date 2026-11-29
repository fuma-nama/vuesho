<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { cva } from "class-variance-authority";
import { ChevronDown } from "../../icons";
import { Link } from "vuesho/client";
import { useTranslations } from "../../translate";
import { cn } from "cn";
import { getHash } from "../../utils/urls";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import type { TypeNode } from "./index";

const fieldVariants = cva("text-fd-muted-foreground not-prose pe-2");

const props = defineProps<{ parentId?: string; name: string; item: TypeNode }>();
const slots = defineSlots<{ [field: string]: () => unknown }>();
const t = useTranslations({ note: "type table" });
const open = ref(false);
const id = computed(() => (props.parentId ? `${props.parentId}-${props.name}` : undefined));
const parameters = computed(() => props.item.parameters ?? []);

onMounted(() => {
  watch(
    id,
    (id) => {
      const hash = getHash();
      if (!id || !hash) return;
      if (id === hash) open.value = true;
    },
    { immediate: true },
  );
});

function onOpenChange(v: boolean) {
  if (v && id.value) {
    // Keep the history state, because the router stores the scroll position of the entry in it.
    window.history.replaceState(window.history.state, "", `#${id.value}`);
  }
  open.value = v;
}

const className = computed(() =>
  cn(
    "rounded-xl border overflow-hidden scroll-m-20 transition-all",
    open.value ? "shadow-sm bg-fd-background not-last:mb-2" : "border-transparent",
  ),
);
const nameClass = computed(() =>
  cn(
    "text-fd-primary min-w-fit w-1/4 font-mono font-medium pe-2",
    props.item.deprecated && "line-through text-fd-muted-foreground",
  ),
);
const fieldClass = cn(fieldVariants());
</script>

<template>
  <Collapsible as-child :open="open" @update:open="onOpenChange">
    <div :id="id" :class="className">
      <CollapsibleTrigger
        class="relative flex flex-row items-center w-full group text-start px-3 py-2 not-prose hover:bg-fd-accent"
      >
        <code :class="nameClass">{{ name }}{{ item.required ? "" : "?" }}</code>
        <Link
          v-if="item.typeDescriptionLink"
          :href="item.typeDescriptionLink"
          class="underline @max-xl:hidden"
        >
          <slot name="type">{{ item.type }}</slot>
        </Link>
        <span v-else class="@max-xl:hidden"><slot name="type">{{ item.type }}</slot></span>
        <ChevronDown
          class="absolute inset-e-2 size-4 text-fd-muted-foreground transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div
          class="grid grid-cols-[1fr_3fr] gap-y-4 text-sm p-3 overflow-auto fd-scroll-container border-t"
        >
          <div class="prose prose-sm col-span-full prose-no-margin empty:hidden">
            <slot name="description">{{ item.description }}</slot>
          </div>
          <template v-if="item.typeDescription || slots.typeDescription">
            <p :class="fieldClass">{{ t("Type") }}</p>
            <p class="my-auto not-prose">
              <slot name="typeDescription">{{ item.typeDescription }}</slot>
            </p>
          </template>
          <template v-if="item.default || slots.default">
            <p :class="fieldClass">{{ t("Default") }}</p>
            <p class="my-auto not-prose"><slot name="default">{{ item.default }}</slot></p>
          </template>
          <template v-if="parameters.length > 0">
            <p :class="fieldClass">{{ t("Parameters") }}</p>
            <div class="flex flex-col gap-2">
              <div
                v-for="param in parameters"
                :key="param.name"
                class="inline-flex items-center flex-wrap gap-1"
              >
                <p class="font-medium not-prose text-nowrap">{{ param.name }} -</p>
                <div class="prose prose-sm prose-no-margin">
                  <slot :name="`parameters.${param.name}`">{{ param.description }}</slot>
                </div>
              </div>
            </div>
          </template>
          <template v-if="item.returns || slots.returns">
            <p :class="fieldClass">{{ t("Returns") }}</p>
            <div class="my-auto prose prose-sm prose-no-margin">
              <slot name="returns">{{ item.returns }}</slot>
            </div>
          </template>
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>
</template>
