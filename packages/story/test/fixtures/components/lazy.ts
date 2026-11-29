import { defineAsyncComponent } from "vue";

export const LazyButton = defineAsyncComponent(() => import("./Button.vue"));
