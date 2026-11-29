import { shallowRef, type Ref } from "vue";

interface Query<I extends unknown[], T> {
  start: (...input: I) => Promise<T | void>;
  reset: () => void;
  data: Readonly<Ref<T | undefined>>;
  error: Readonly<Ref<unknown>>;
  isLoading: Readonly<Ref<boolean>>;
}

/** The state of an async call, like sending a request. `fn` is read when `start` is called. */
export function useQuery<I extends unknown[], T>(fn: (...input: I) => Promise<T>): Query<I, T> {
  const isLoading = shallowRef(false);
  const data = shallowRef<T>();
  const error = shallowRef<unknown>();

  return {
    isLoading,
    data,
    error,
    start(...input) {
      isLoading.value = true;

      return fn(...input)
        .then((res) => {
          data.value = res;
          error.value = undefined;
          return res;
        })
        .catch((err: unknown) => {
          data.value = undefined;
          error.value = err;
        })
        .finally(() => {
          isLoading.value = false;
        });
    },
    reset() {
      data.value = undefined;
      error.value = undefined;
      isLoading.value = false;
    },
  };
}
