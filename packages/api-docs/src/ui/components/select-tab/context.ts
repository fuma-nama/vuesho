import { inject, type InjectionKey, type Ref } from "vue";

export interface SelectTabsContextType {
  value: Readonly<Ref<string | null>>;
  setValue: (type: string | null) => void;
}

export const SelectTabsKey: InjectionKey<SelectTabsContextType> = Symbol.for("fd-select-tabs");

export function useSelectTabsContext(): SelectTabsContextType {
  return inject(SelectTabsKey)!;
}
