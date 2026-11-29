<script setup lang="ts">
import { buttonVariants } from "../../../components/ui/button";
import { useTranslations } from "../../../translate";
import { cn } from "cn";

const t = useTranslations({ note: "skip link" });
const className = cn(
  buttonVariants({ variant: "secondary" }),
  "fixed top-2 start-2 z-50 rounded-lg px-3 shadow-lg not-focus-visible:sr-only",
);
</script>

<template>
  <a href="#nd-page" :class="className">{{ t("Skip to Content") }}</a>
</template>
