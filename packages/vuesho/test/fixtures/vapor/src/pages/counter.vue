<script setup vapor lang="ts">
import { ref } from "vue";
import { Link, definePage } from "vuesho/client";
import HomeLayout from "vuesho/layouts/home";
import VaporBox from "../VaporBox.vue";

definePage({
  render: "dynamic",
  data: { title: "Counter", description: "A custom page in Vapor mode" },
  props: () => ({ greeting: "Hello from the server" }),
});

const props = defineProps<{ greeting: string }>();
const count = ref(0);
const bumps = ref(0);
</script>

<template>
  <HomeLayout>
    <div id="vapor-page">
      <h1 class="vapor-title">Vapor counter</h1>
      <p id="greeting">{{ props.greeting }}</p>
      <button id="page-button" type="button" @click="count++">Clicked {{ count }} times</button>
      <VaporBox title="A box" @bump="bumps++">
        <p id="box-text">The slot of the box, {{ bumps }} bumps</p>
      </VaporBox>
      <Link id="to-home" href="/">Home</Link>
    </div>
  </HomeLayout>
</template>

<style scoped>
.vapor-title {
  letter-spacing: 1px;
}
</style>
