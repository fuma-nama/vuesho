import {
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
  computed,
  type MaybeRefOrGetter,
} from "vue";
import { useAnchorId } from "./context";

export { default as AnchorSection } from "./AnchorSection.vue";
export { useAnchorId };

/**
 * Calls `onLink` to reveal the anchor section whenever the URL hash links into it. Returns a function ref for the
 * revealed content, which scrolls to the hash once the content renders, when the browser couldn't.
 */
export function useAnchorLink(
  segments: MaybeRefOrGetter<string[] | false>,
  onLink: () => void,
): (element: unknown) => void {
  const id = useAnchorId(segments);
  const hash = shallowRef<string | null>(null);
  const linked = computed(() => {
    const value = hash.value;
    if (value === null || id.value === null) return null;

    const linksIntoSection = value === id.value || value.startsWith(`${id.value}.`);
    return linksIntoSection ? value : null;
  });
  let scrollOnRender = false;

  const onHashChange = () => {
    hash.value = getHash();
  };
  onMounted(() => {
    window.addEventListener("hashchange", onHashChange);
    onHashChange();
  });
  onBeforeUnmount(() => window.removeEventListener("hashchange", onHashChange));

  watch(linked, (value) => {
    if (!value) return;
    scrollOnRender = !document.getElementById(value);
    onLink();
  });

  return (element) => {
    if (!(element instanceof HTMLElement) || !scrollOnRender) return;
    scrollOnRender = false;
    (document.getElementById(getHash()) ?? element).scrollIntoView();
  };
}

function getHash(): string {
  const hash = window.location.hash.slice(1);
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
}
