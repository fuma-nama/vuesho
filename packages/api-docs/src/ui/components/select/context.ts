import { inject, type Component, type InjectionKey, type Ref } from "vue";

/** An item of a select, whose label `SelectValue` shows for the selected value. */
export interface SelectItemData {
  value: unknown;
  label: string | Component;
}

/** `items` and the value of the root, which `SelectValue` reads as `<Select.Value />` of Base UI does. */
export interface SelectContextType {
  items: Readonly<Ref<readonly SelectItemData[] | undefined>>;
  value: Readonly<Ref<unknown>>;
}

export const SelectKey: InjectionKey<SelectContextType> = Symbol.for("fd-select");

export function useSelectContext(): SelectContextType {
  return inject(SelectKey)!;
}
