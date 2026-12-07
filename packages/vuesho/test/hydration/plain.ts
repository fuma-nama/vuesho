import { createSSRApp, defineComponent, h, onMounted, shallowRef } from "vue";

const Counter = defineComponent({
  setup() {
    const mounted = shallowRef(false);
    onMounted(() => (mounted.value = true));
    return () => h("main", { "data-mounted": mounted.value ? "" : undefined }, "plain");
  },
});

export const plainApp = () => ({ app: createSSRApp(Counter) });
