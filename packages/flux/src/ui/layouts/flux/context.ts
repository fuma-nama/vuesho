import { inject, type InjectionKey, type Ref } from "vue";
import { baseSlots, type BaseSlotsProps, type LinkItemType } from "vuesho/ui/layouts/shared";
import type { DocsParts } from "./index";

export interface LayoutContext {
  props: Readonly<Ref<BaseSlotsProps>>;
  menuItems: Readonly<Ref<LinkItemType[]>>;
  navItems: Readonly<Ref<LinkItemType[]>>;
  slots: Readonly<Ref<DocsParts>>;
}

export const LayoutKey: InjectionKey<LayoutContext> = Symbol.for("fd-flux-layout");

export function useFluxLayout() {
  const context = inject(LayoutKey, null);
  if (!context) {
    throw new Error(
      "Please use Flux layout components under <DocsLayout /> (`vuesho/ui/layouts/flux`).",
    );
  }
  return context;
}

export const { useBaseSlots } = baseSlots({
  useProps() {
    return useFluxLayout().props;
  },
});
