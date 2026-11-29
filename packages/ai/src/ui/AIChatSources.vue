<script setup lang="ts">
import { Link } from "vuesho/client";
import { useTranslations } from "vuesho/ui/translate";
import { stagger } from "./context";

defineProps<{ sources: { url: string; title?: string | null; label?: string | null }[] }>();
const t = useTranslations({ note: "AI chat" });
</script>

<template>
  <ol
    v-if="sources.length > 0"
    :aria-label="t('Sources', { note: 'aria-label' })"
    class="flex flex-wrap gap-1.5"
  >
    <li
      v-for="(source, i) in sources"
      :key="i"
      class="motion-safe:animate-fd-roll-in"
      :style="stagger()"
    >
      <Link
        :href="source.url"
        class="flex h-7 max-w-56 items-center gap-1.5 rounded-lg border bg-fd-card ps-1.5 pe-2 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
      >
        <span
          class="flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-md bg-fd-secondary px-1 font-mono text-[10.5px] tabular-nums"
        >
          {{ source.label ?? i + 1 }}
        </span>
        <span class="truncate">{{ source.title ?? source.url }}</span>
      </Link>
    </li>
  </ol>
</template>
