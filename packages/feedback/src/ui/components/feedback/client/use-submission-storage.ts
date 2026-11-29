import { computed, onMounted, shallowRef, watch, type ShallowRef } from "vue";

export function useSubmissionStorage<Result>(
  key: () => string,
  validate: (v: unknown) => Result | null,
): { previous: Readonly<ShallowRef<Result | null>>; setPrevious: (result: Result | null) => void } {
  const storageKey = computed(() => `docs-feedback-${key()}`);
  const value = shallowRef<Result | null>(null);

  function read() {
    const item = localStorage.getItem(storageKey.value);
    if (item === null) return;
    const validated = validate(JSON.parse(item));

    if (validated !== null) value.value = validated;
  }
  onMounted(read);
  watch(storageKey, read);

  return {
    previous: value,
    setPrevious(result) {
      if (result) localStorage.setItem(storageKey.value, JSON.stringify(result));
      else localStorage.removeItem(storageKey.value);

      value.value = result;
    },
  };
}
