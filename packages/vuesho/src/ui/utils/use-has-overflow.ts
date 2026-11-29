import { onMounted, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

/**
 * Whether the content of a scroll container overflows it, as Base UI's scroll area measures it to make its viewport a
 * tab stop only when it scrolls, which Reka UI's always is.
 *
 * @returns `false` on the server, during hydration, and until the element is measured, as in Base UI.
 */
export function useHasOverflow(
  element: MaybeRefOrGetter<HTMLElement | null | undefined>,
): Readonly<Ref<boolean>> {
  const hasOverflow = shallowRef(false);

  onMounted(() => {
    watch(
      () => toValue(element),
      (element, _, onCleanup) => {
        if (!element) return;

        // The content resizes when a folder of the sidebar opens, and the viewport when the window does.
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
