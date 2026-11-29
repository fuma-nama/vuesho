<script setup lang="ts">
import type { ContentPage } from "vuesho/client";
import SpaciousLayout from "vuesho/layouts/spacious";

defineProps<{ page: ContentPage }>();
</script>

<template>
  <!-- The spacious layout shows the `block` table of contents unless a style is given. -->
  <SpaciousLayout
    :page="page"
    :page-props="{
      tableOfContent: { style: 'normal' },
      tableOfContentPopover: { style: 'normal' },
    }"
  />
</template>
