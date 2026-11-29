<script setup lang="ts">
import { computed, useSlots, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useAnchorId } from "@vuesho/api-docs/ui/auto-anchor";
import { useOperation } from "@vuesho/graphql/client";
import { KindLabel } from "../../components/badge";
import { DirectiveRow } from "../../components/directive";
import { TypeAnnotation } from "../../components/type-annotation";

/**
 * The signature of the operation, like `QUERY customer(id: ID!): Customer`. The default slot holds actions, like the
 * trigger of the playground.
 */
const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const slots = useSlots();
const operation = useOperation();
const returns = useAnchorId(["returns"]);
const argumentsId = useAnchorId(["arguments"]);
// Each argument takes a line of its own when the signature doesn't fit on one line (the "Fab Four" technique).
const argumentClassName =
  "basis-[calc((var(--signature)-100%)*999)] ps-[clamp(0px,calc((var(--signature)-100%)*999),2ch)]";
const className = computed(() =>
  cn(
    "not-prose @container rounded-xl border bg-fd-card text-sm text-fd-card-foreground",
    props.class,
  ),
);
const signatureClassName = computed(() =>
  cn(
    "flex min-w-0 flex-1 flex-wrap overflow-x-auto py-1.5 text-[0.8125rem] leading-5 whitespace-pre [scrollbar-width:none]",
    // A narrow bar gives the signature its own line under the actions.
    slots.default && "@max-lg:order-last @max-lg:basis-full @max-lg:pt-0 @max-lg:pb-1",
  ),
);
// The width of the signature on one line, with the padding of the names of the arguments.
const signatureStyle = computed(() => {
  const { field } = operation.value;
  let length = field.name.length + String(field.type).length + 2;
  for (const arg of field.args) length += arg.name.length + String(arg.type).length + 4;
  return { "--signature": `calc(${length}ch + ${field.args.length / 2}rem)` };
});
const nameClassName = computed(() =>
  operation.value.field.deprecationReason != null ? "line-through" : undefined,
);
const argumentNameClassName = (deprecated: boolean) =>
  cn(
    "rounded-md bg-fd-primary/10 px-1 text-fd-primary transition-colors group-hover/argument:bg-fd-primary/20",
    deprecated && "line-through",
  );
</script>

<template>
  <div :class="className">
    <div class="flex min-h-11 flex-wrap items-start gap-x-3 p-1.5 ps-3.5">
      <KindLabel :kind="operation.kind" class="text-xs leading-8" />
      <code :style="signatureStyle" :class="signatureClassName"
        ><span
          ><span :class="nameClassName">{{ operation.field.name }}</span
          ><span v-if="operation.field.args.length > 0" class="text-fd-muted-foreground"
            >(</span
          ></span
        ><span v-for="(arg, i) in operation.field.args" :key="arg.name" :class="argumentClassName"
          ><a :href="`#${argumentsId}`" class="group/argument"
            ><span :class="argumentNameClassName(arg.deprecationReason != null)">{{
              arg.name
            }}</span
            ><span
              class="text-fd-muted-foreground transition-colors group-hover/argument:text-fd-accent-foreground"
              >: {{ String(arg.type) }}</span
            ></a
          ><span v-if="i < operation.field.args.length - 1" class="text-fd-muted-foreground"
            >,
          </span></span
        ><span class="text-fd-muted-foreground"
          >{{ operation.field.args.length > 0 ? ")" : "" }}:
          <TypeAnnotation :type="operation.field.type" :href="`#${returns}`" /></span
      ></code>
      <div v-if="$slots.default" class="ms-auto flex h-8 shrink-0 items-center"><slot /></div>
    </div>
    <DirectiveRow :directives="operation.directives" />
  </div>
</template>
