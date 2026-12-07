import { inject, type Component, type InjectionKey, type Ref } from "vue";

/** An item of a select, whose label `SelectValue` shows for the selected value. */
export interface SelectItemData {
  value: unknown;
  label: string | Component;
}

export interface SelectContextType {
  items: Readonly<Ref<readonly SelectItemData[] | undefined>>;
  value: Readonly<Ref<unknown>>;
}

export const SelectKey: InjectionKey<SelectContextType> = Symbol.for("fd-select");

export function useSelectContext(): SelectContextType {
  return inject(SelectKey)!;
}
