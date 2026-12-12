import type { Point } from "./geometry";
import type { Lift, Slab } from "./plates";

export interface Offset {
  dx: number;
  dy: number;
  rise: number;
}

export type Offsets = Map<Slab | Lift, Offset>;

export interface Pointer {
  lean: Point;
  aim: Point;
  at?: Point;
  over?: string;
}

export interface Frame {
  tau: number;
  pointer: Pointer;
  offsets: Offsets;
}

export type Draw = (frame: Frame) => void;

export interface Writer {
  style: (el: Element, property: string, value: string | number) => void;
  attribute: (el: Element, name: string, value: string | number) => void;
  mirror: (el: Element, copy: Element) => void;
}

export function createWriter(): Writer {
  const styles = new WeakMap<Element, Map<string, string>>();
  const attributes = new WeakMap<Element, Map<string, string>>();
  const copies = new WeakMap<Element, Element[]>();
  const changed = (
    written: WeakMap<Element, Map<string, string>>,
    el: Element,
    key: string,
    value: string | number,
  ) => {
    const text = String(value);
    let values = written.get(el);
    if (!values) written.set(el, (values = new Map()));
    if (values.get(key) === text) return undefined;
    values.set(key, text);
    return text;
  };

  return {
    style(el, property, value) {
      const text = changed(styles, el, property, value);
      if (text === undefined) return;
      for (const target of [el, ...(copies.get(el) ?? [])]) {
        (target as HTMLElement | SVGElement).style.setProperty(property, text);
      }
    },
    attribute(el, name, value) {
      const text = changed(attributes, el, name, value);
      if (text === undefined) return;
      for (const target of [el, ...(copies.get(el) ?? [])]) target.setAttribute(name, text);
    },
    mirror(el, copy) {
      copies.set(el, [...(copies.get(el) ?? []), copy]);
    },
  };
}

export function findElement<T extends Element = SVGElement>(
  within: ParentNode,
  attribute: string,
  value?: string | number,
): T {
  const selector = value === undefined ? `[${attribute}]` : `[${attribute}="${value}"]`;
  const el = within.querySelector<T>(selector);
  if (!el) {
    throw new Error(
      `The hero has no element with ${selector.slice(1, -1)}, which its motion moves: draw it from the same data as the motion.`,
    );
  }
  return el;
}

export const translate = (dx: number, dy: number) => `translate(${dx}px, ${dy}px)`;
