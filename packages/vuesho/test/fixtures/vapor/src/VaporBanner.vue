<script setup vapor lang="ts">
import { ref } from "vue";
import { useRoute } from "vuesho/client";

const route = useRoute();
const clicks = ref(0);
</script>

<template>
  <div id="vapor-banner">
    <span id="banner-text">Banner on {{ route.path }}: {{ clicks }} clicks</span>
    <button id="banner-click" type="button" @click="clicks++">Click</button>
  </div>
</template>
