<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { MessageCircleIcon } from "./icons";
import { useAIChat } from "./context";

/** a floating button that toggles the chat */
const props = defineProps<{ class?: HTMLAttributes["class"] }>();
const { open, setOpen } = useAIChat();
const t = useTranslations({ note: "AI chat" });
const className = computed(() =>
  cn(
    buttonVariants({ variant: "secondary" }),
    "fixed inset-e-[calc(--spacing(4)+var(--removed-body-scroll-bar-size,0px))] bottom-4 z-20 gap-2 rounded-2xl text-fd-muted-foreground shadow-lg transition-[translate,opacity] motion-reduce:transition-none",
    open.value && "translate-y-10 opacity-0",
    props.class,
  ),
);
</script>

<template>
  <button
    type="button"
    :aria-expanded="open"
    :class="className"
    :inert="open"
    @click="setOpen(!open)"
  >
    <MessageCircleIcon aria-hidden="true" class="size-4.5" />{{ t("Ask AI") }}
  </button>
</template>
