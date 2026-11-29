import { computed, inject, onBeforeUnmount, useId, type InjectionKey, type Ref } from "vue";

type CollectionKey = string | symbol;

export interface TabsContextType {
  items: Readonly<Ref<string[] | undefined>>;
  collection: CollectionKey[];
}

export const TabsKey: InjectionKey<TabsContextType> = Symbol.for("fd-tabs-items");

export function useTabContext() {
  const ctx = inject(TabsKey, null);
  if (!ctx) throw new Error("You must wrap your component in <Tabs>");
  return ctx;
}

/**
 * The index of this child among its siblings, inspired by Headless UI. Children register in the context in the order
 * they are set up, which works both with prerendering and with rendering in the browser only. The collection is
 * reactive, so the later siblings follow when one unmounts.
 */
export function useCollectionIndex() {
  const key = useId();
  const { collection } = useTabContext();

  onBeforeUnmount(() => {
    const idx = collection.indexOf(key);
    if (idx !== -1) collection.splice(idx, 1);
  });

  if (!collection.includes(key)) collection.push(key);
  return computed(() => collection.indexOf(key));
}

export function escapeValue(v: string): string {
  return v.toLowerCase().replace(/\s+/g, "-");
}
