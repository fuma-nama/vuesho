<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { TabsContent } from "../ui/tabs";

defineProps<{ value: string; id?: string } & /* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <TabsContent :id="id" :value="value">
    <slot />
  </TabsContent>
</template>
