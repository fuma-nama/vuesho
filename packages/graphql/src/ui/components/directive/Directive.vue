<script setup lang="ts">
import { computed } from "vue";
import { print, type DirectiveNode } from "graphql";
import { cn } from "cn";
import { printDefaultValue, useGraphQL } from "@vuesho/graphql/client";
import { chipClassName, DetailsPopover, detailsMarkdownClassName } from "../chip";
import { Markdown } from "../markdown";

const props = defineProps<{ node: DirectiveNode }>();
const graphql = useGraphQL();
const name = computed(() => props.node.name.value);
const args = computed(() => print(props.node).slice(name.value.length + 1));
const definition = computed(() => graphql.value.schema.getDirective(name.value));
const descriptionClassName = cn("mt-1.5", detailsMarkdownClassName);
const argDescriptionClassName = cn("mt-0.5", detailsMarkdownClassName);
</script>

<template>
  <code
    v-if="!definition || (!definition.description && definition.args.length === 0)"
    :class="chipClassName"
    >{{ `@${name}` }}<span class="text-fd-muted-foreground">{{ args }}</span></code
  >
  <DetailsPopover v-else>
    {{ `@${name}` }}<span class="text-fd-muted-foreground">{{ args }}</span>
    <template #details>
      <p class="font-mono text-[0.8125rem]">
        <span class="font-medium">{{ `@${name}` }}</span>
        <span class="text-xs text-fd-muted-foreground">{{
          ` on ${definition.locations.join(" | ")}`
        }}</span>
      </p>
      <div v-if="definition.description" :class="descriptionClassName">
        <Markdown :md="definition.description" />
      </div>
      <dl
        v-if="definition.args.length > 0"
        class="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t pt-2.5 text-xs"
      >
        <template v-for="arg in definition.args" :key="arg.name">
          <dt class="font-mono">{{ arg.name }}</dt>
          <dd class="min-w-0">
            <code class="text-fd-muted-foreground">{{
              printDefaultValue(arg.default, arg.type) === undefined
                ? String(arg.type)
                : `${arg.type} = ${printDefaultValue(arg.default, arg.type)}`
            }}</code>
            <div v-if="arg.description" :class="argDescriptionClassName">
              <Markdown :md="arg.description" />
            </div>
          </dd>
        </template>
      </dl>
    </template>
  </DetailsPopover>
</template>
