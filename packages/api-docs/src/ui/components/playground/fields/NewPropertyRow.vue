<script setup lang="ts">
import { shallowRef } from "vue";
import { Plus } from "../../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";

const emit = defineEmits<{ append: [name: string] }>();
const t = useTranslations({ note: "playground" });
const name = shallowRef("");
function add() {
  emit("append", name.value);
  name.value = "";
}
function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  add();
}
const buttonClassName = cn(buttonVariants({ variant: "secondary", size: "sm" }), "px-2.5");
</script>

<template>
  <div class="flex min-h-10 items-center gap-2 border-b ps-4 pe-4 last:border-b-0">
    <Plus class="size-3.5 shrink-0 text-fd-muted-foreground" />
    <input
      :value="name"
      :aria-label="t('Property Name')"
      :placeholder="t('Enter Property Name')"
      class="h-10 min-w-0 flex-1 bg-transparent font-mono text-[0.8125rem] outline-hidden placeholder:text-fd-muted-foreground/70"
      @input="(event) => (name = (event.target as HTMLInputElement).value)"
      @keydown="onKeyDown"
    />
    <button
      type="button"
      :disabled="name.trim().length === 0"
      :class="buttonClassName"
      @click="add"
    >
      {{ t("Add") }}
    </button>
  </div>
</template>
