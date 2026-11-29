<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { Header } from "./slots/header";

defineProps</* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <Header />
</template>
