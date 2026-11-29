<script setup lang="ts">
import { Play } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { DialogTrigger } from "reka-ui";

/** Opens the playground dialog. The default slot replaces its icon, like with the status of a connection. */
const t = useTranslations({ note: "playground" });
const className = cn(
  buttonVariants({ variant: "primary", size: "sm" }),
  "group shrink-0 gap-1.5 rounded-[5px] px-3 transition-[background-color,scale] active:scale-[0.97] motion-reduce:transition-none",
);
</script>

<template>
  <DialogTrigger :class="className">
    <slot>
      <Play
        class="size-3 fill-current transition-transform duration-200 group-hover:translate-x-px motion-reduce:transition-none"
      />
    </slot>
    {{ t("Try in Playground") }}
  </DialogTrigger>
</template>
