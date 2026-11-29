import { slug } from "github-slugger";
import {
  computed,
  inject,
  toValue,
  type ComputedRef,
  type InjectionKey,
  type MaybeRefOrGetter,
} from "vue";

export const AnchorKey: InjectionKey<Readonly<ComputedRef<string>>> = Symbol.for("fd-anchor");

/** The anchor ID of the section, with `segments` slugified and appended with `.`. */
export function useAnchorId(segments: MaybeRefOrGetter<string[]>): ComputedRef<string>;
export function useAnchorId(
  segments: MaybeRefOrGetter<string[] | false>,
): ComputedRef<string | null>;
export function useAnchorId(
  segments: MaybeRefOrGetter<string[] | false>,
): ComputedRef<string | null> {
  const parent = inject(AnchorKey, undefined);
  return computed(() => {
    const value = toValue(segments);
    if (!value) return null;
    let id = parent?.value ?? "";
    for (const segment of value) {
      const slugged = slug(segment);
      if (slugged) id = id ? `${id}.${slugged}` : slugged;
    }
    return id;
  });
}
