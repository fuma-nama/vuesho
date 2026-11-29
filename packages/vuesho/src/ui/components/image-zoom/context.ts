import type { CSSProperties, ImgHTMLAttributes, InjectionKey, VNodeChild } from "vue";

/** A node, or the `caption` slot of `<ImageZoom />`. */
export type Caption = VNodeChild | (() => VNodeChild);

export interface Item {
  element: HTMLElement;
  image: ImgHTMLAttributes;
  caption?: Caption;
}

export interface Slide extends Item {
  style?: CSSProperties;
}

export interface LightboxContextType {
  register: (item: Item) => () => void;
  open: (element: HTMLElement) => void;
}

export const LightboxKey: InjectionKey<LightboxContextType> = Symbol.for("fd-lightbox");
