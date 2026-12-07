import { inject, type InjectionKey, type Ref } from "vue";
import { baseSlots, type BaseSlotsProps, type LayoutTab, type LinkItemType } from "../shared";
import type { DocsLayoutProps, DocsParts } from "./index";

export interface SlotsProps extends BaseSlotsProps<DocsLayoutProps> {
  tabs: LayoutTab[];
  aiChat?: DocsLayoutProps["aiChat"];
}

export interface LayoutContext {
  props: Readonly<Ref<SlotsProps>>;
  navItems: Readonly<Ref<LinkItemType[]>>;
  menuItems: Readonly<Ref<LinkItemType[]>>;
  slots: Readonly<Ref<DocsParts>>;
}

export const LayoutKey: InjectionKey<LayoutContext> = Symbol.for("fd-glass-layout");

export function useGlassLayout(): LayoutContext {
  const context = inject(LayoutKey, null);
  if (!context) {
    throw new Error(
      "Please use Glass layout components under <DocsLayout /> (`vuesho/ui/layouts/glass`).",
    );
  }
  return context;
}

export const { useBaseSlots } = baseSlots({
  useProps() {
    return useGlassLayout().props;
  },
});
