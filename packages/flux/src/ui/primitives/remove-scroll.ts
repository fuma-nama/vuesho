import { onMounted, toValue, watch, type MaybeRefOrGetter } from "vue";

const lockAttribute = "data-scroll-locked";
const lockedProperties = [
  "overflow",
  "overscroll-behavior",
  "margin-right",
  "--removed-body-scroll-bar-size",
] as const;
// The styles of the body before the first lock, kept on the body with the count of locks, so every copy of this
// module, like one in a copy that `vuesho add` makes, restores the same styles.
const savedKey = Symbol.for("vuesho:remove-scroll");
type Saved = [property: string, value: string, priority: string][];
type LockedBody = HTMLElement & { [savedKey]?: Saved };

function lock() {
  const body: LockedBody = document.body;
  const count = Number(body.getAttribute(lockAttribute) ?? "0");

  if (count === 0) {
    const gap = window.innerWidth - document.documentElement.clientWidth;
    body[savedKey] = lockedProperties.map((property) => [
      property,
      body.style.getPropertyValue(property),
      body.style.getPropertyPriority(property),
    ]);
    body.style.setProperty("overflow", "hidden", "important");
    body.style.setProperty("overscroll-behavior", "contain");
    body.style.setProperty("margin-right", `${gap}px`, "important");
    body.style.setProperty("--removed-body-scroll-bar-size", `${gap}px`);
  }
  body.setAttribute(lockAttribute, String(count + 1));
}

function unlock() {
  const body: LockedBody = document.body;
  const count = Number(body.getAttribute(lockAttribute) ?? "1") - 1;

  if (count > 0) {
    body.setAttribute(lockAttribute, String(count));
    return;
  }
  body.removeAttribute(lockAttribute);
  for (const [property, value, priority] of body[savedKey] ?? []) {
    if (value) body.style.setProperty(property, value, priority);
    else body.style.removeProperty(property);
  }
  delete body[savedKey];
}

/**
 * `<RemoveScroll />` of `react-remove-scroll`. While enabled, it blocks the scroll of the page and removes its scroll
 * bar. `--removed-body-scroll-bar-size` on the body is the width of the removed scroll bar.
 */
export function useRemoveScroll(enabled: MaybeRefOrGetter<boolean>) {
  onMounted(() => {
    watch(
      () => toValue(enabled),
      (enabled, _, onCleanup) => {
        if (!enabled) return;
        lock();
        onCleanup(unlock);
      },
      { immediate: true },
    );
  });
}
