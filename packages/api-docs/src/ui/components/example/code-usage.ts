import {
  onBeforeUnmount,
  onMounted,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";

const selectedCodeUsages = new Map<string, string | null>();
const listeners = new Set<() => void>();

function getCodeUsageId(key: string): string | null {
  let id = selectedCodeUsages.get(key);
  if (id === undefined) {
    try {
      id = sessionStorage.getItem(key);
    } catch {
      id = null;
    }
    selectedCodeUsages.set(key, id);
  }

  return id;
}

/**
 * The id of the code sample language selected in the session, stored under `key`, or `null` until one is selected. It
 * is read once mounted, so the server and hydration render without it.
 */
export function useCodeUsageId(key: MaybeRefOrGetter<string>): Readonly<Ref<string | null>> {
  const id = shallowRef<string | null>(null);
  const update = () => {
    id.value = getCodeUsageId(toValue(key));
  };
  onMounted(() => {
    listeners.add(update);
    update();
    watch(() => toValue(key), update);
  });
  onBeforeUnmount(() => {
    listeners.delete(update);
  });
  return id;
}

export function selectCodeUsage(key: string, id: string) {
  selectedCodeUsages.set(key, id);
  try {
    sessionStorage.setItem(key, id);
  } catch {}
  for (const listener of listeners) listener();
}
