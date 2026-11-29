<script setup lang="ts">
import {
  computed,
  useTemplateRef,
  type AnchorHTMLAttributes,
  type ComponentPublicInstance,
} from "vue";
import { ChevronDown } from "../../../icons";
import { Link } from "vuesho/client";
import { cn } from "cn";
import { useAutoScroll, useFolder, useSidebar } from "./context";

const props = withDefaults(
  defineProps<
    {
      href?: string;
      external?: boolean;
      prefetch?: boolean;
      active?: boolean;
    } & /* @vue-ignore */ AnchorHTMLAttributes
  >(),
  { external: undefined, prefetch: undefined, active: false },
);
const link = useTemplateRef<ComponentPublicInstance>("link");
const { open, setOpen, collapsible } = useFolder()!;
const { prefetch } = useSidebar();
const iconClass = computed(() =>
  cn("ms-auto transition-transform", !open.value && "-rotate-90 rtl:rotate-90"),
);

useAutoScroll(
  () => props.active,
  () => link.value?.$el as HTMLElement | undefined,
);

// This listens in the capture phase, because the link navigates on click before a listener on it could prevent that.
function onClick(e: MouseEvent) {
  if (!collapsible.value) return;

  if (e.target instanceof Element && e.target.matches("[data-icon], [data-icon] *")) {
    setOpen(!open.value);
    e.preventDefault();
  } else {
    setOpen(props.active ? !open.value : true);
  }
}
</script>

<template>
  <Link
    ref="link"
    :href="href"
    :external="external"
    :data-active="active"
    :aria-current="active ? 'page' : undefined"
    :prefetch="props.prefetch ?? prefetch"
    @click.capture="onClick"
  >
    <slot />
    <ChevronDown v-if="collapsible" data-icon :class="iconClass" />
  </Link>
</template>
