<script setup lang="ts">
import { Check, Copy } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";

/** Copies the TypeScript definitions of a schema, generated on click. */
const props = defineProps<{
  name: string;
  generate: () => string | undefined | Promise<string | undefined>;
}>();
const t = useTranslations({ note: "TypeScript definitions" });
const [isChecked, onCopy] = useCopyButton(() => {
  const code = props.generate();
  if (typeof code === "string") return navigator.clipboard.writeText(code);
  return Promise.resolve(code).then((code) => {
    if (code) return navigator.clipboard.writeText(code);
  });
});
const className = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "-my-1 shrink-0 gap-1.5 text-fd-muted-foreground [&_svg]:size-3.5",
);
</script>

<template>
  <button
    type="button"
    :title="t('Use the {name} type in TypeScript.', { variables: { name } })"
    :class="className"
    @click="onCopy"
  >
    <Check v-if="isChecked" />
    <Copy v-else />
    TypeScript
  </button>
</template>
