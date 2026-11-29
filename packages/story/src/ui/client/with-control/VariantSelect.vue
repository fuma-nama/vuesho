<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import { useStory } from "../../provider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";

const t = useTranslations({ note: "story controls" });
const { presets, variant, setVariant } = useStory();
</script>

<template>
  <Select :value="variant" @update:value="(value) => value !== null && setVariant(value as string)">
    <SelectTrigger
      class="h-7 w-auto max-w-64 gap-1.5 border-0 bg-transparent px-2 text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2"
    >
      <span class="text-fd-muted-foreground">{{ t("Variant") }}</span>
      <SelectValue class="truncate font-medium" />
    </SelectTrigger>
    <SelectContent align="end">
      <SelectItem v-for="item in presets" :key="item.variant" :value="item.variant" class="text-xs">
        <span class="flex flex-col">
          {{ item.variant }}
          <span v-if="item.description" class="text-fd-muted-foreground">
            {{ item.description }}
          </span>
        </span>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
