import { inject, type InjectionKey, type Ref } from "vue";

export interface PopupContextObject {
  triggerId: string;
  open: Ref<boolean>;
  handleOpen: (e: PointerEvent) => void;
  handleClose: (e: PointerEvent) => void;
}

export const PopupKey: InjectionKey<PopupContextObject> = Symbol.for("fd-twoslash-popup");

/** Closes the popup that opened last, which the next popup to open closes. */
export const opening: { close?: () => void } = {};

export function usePopupContext(): PopupContextObject {
  const ctx = inject(PopupKey, undefined);
  if (!ctx) throw new Error("Missing Popup Context");
  return ctx;
}
