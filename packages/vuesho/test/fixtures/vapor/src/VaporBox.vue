<script setup vapor lang="ts">
import { ref } from "vue";

defineProps<{ title: string }>();
const emit = defineEmits<{ bump: [] }>();
const open = ref(true);
</script>

<template>
  <section class="vapor-box">
    <h2>{{ title }}</h2>
    <button id="box-toggle" type="button" @click="open = !open">
      {{ open ? "Hide" : "Show" }}
    </button>
    <button id="box-bump" type="button" @click="emit('bump')">Bump</button>
    <div v-if="open" id="box-slot"><slot /></div>
  </section>
</template>
