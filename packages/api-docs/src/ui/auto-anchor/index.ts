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
  // The hash is read once mounted and on each change, so the server and hydration render without it.
  const hash = shallowRef<string | null>(null);
  // The hash, when it links into the section, so each link into it reveals the section again.
  const linked = computed(() => {
    const value = hash.value;
    return value !== null &&
      id.value !== null &&
      (value === id.value || value.startsWith(`${id.value}.`))
      ? value
      : null;
  });
  let scroll = false;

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
    scroll = !document.getElementById(value);
    onLink();
  });

  return (element) => {
    if (!(element instanceof HTMLElement) || !scroll) return;
    scroll = false;
    (document.getElementById(getHash()) ?? element).scrollIntoView();
  };
}

/** The URL hash, decoded as the browser decodes it to find its target. */
function getHash(): string {
  const hash = window.location.hash.slice(1);
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
}
