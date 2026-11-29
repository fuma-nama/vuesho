import { inject, type InjectionKey, type Ref } from "vue";

export interface HoverPopoverContext {
  /** The delays of the trigger, in milliseconds. */
  delay: Ref<number>;
  closeDelay: Ref<number>;
  onPointerEnter: (event: PointerEvent) => void;
  onPointerLeave: (event: PointerEvent) => void;
  onTriggerClick: () => void;
  onOpenAutoFocus: (event: Event) => void;
}

export const HoverPopoverKey: InjectionKey<HoverPopoverContext> = Symbol.for("fd-hover-popover");

export function useHoverPopover(): HoverPopoverContext {
  const ctx = inject(HoverPopoverKey, null);
  if (!ctx) {
    throw new Error(
      "[Vuesho] A part of the hover popover is used outside `HoverPopover.Root`: render it under the root.",
    );
  }
  return ctx;
}
