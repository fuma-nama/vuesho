import { onMounted, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

// Base UI's scroll area makes its viewport a tab stop only when it scrolls, where Reka UI's always is one.
export function useHasOverflow(
  element: MaybeRefOrGetter<HTMLElement | null | undefined>,
): Readonly<Ref<boolean>> {
  const hasOverflow = shallowRef(false);

  onMounted(() => {
    watch(
      () => toValue(element),
      (element, _, onCleanup) => {
        if (!element) return;

        const observer = new ResizeObserver(() => {
          hasOverflow.value =
            element.scrollHeight > element.clientHeight ||
            element.scrollWidth > element.clientWidth;
        });
        observer.observe(element);
        for (const child of element.children) observer.observe(child);
        onCleanup(() => observer.disconnect());
      },
      { immediate: true },
    );
  });

  return hasOverflow;
}
