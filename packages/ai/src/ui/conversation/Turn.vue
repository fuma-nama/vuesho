<script setup lang="ts">
import { onMounted } from "vue";
import { useConversation } from "./context";

const { pin } = useConversation();
onMounted(() => pin());
</script>

<template>
  <div class="flex flex-col gap-4"><slot /></div>
</template>
