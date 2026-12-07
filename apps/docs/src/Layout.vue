<script setup lang="ts">
import type { ContentPage } from "vuesho/client";
import SpaciousLayout from "vuesho/layouts/spacious";

defineProps<{ page: ContentPage }>();
</script>

<template>
  <SpaciousLayout
    :page="page"
    :page-props="{
      tableOfContent: { style: 'normal' },
      tableOfContentPopover: { style: 'normal' },
    }"
  />
</template>
