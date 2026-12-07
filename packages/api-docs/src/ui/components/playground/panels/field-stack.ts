import { shallowRef, type Ref } from "vue";
import { useDataEngine } from "@vuesho/stf";
import { useSchemaUtils } from "../schema";
import { getNestedFields, resolveField, type FieldEntry, type NavigateFn } from "../fields";
import type { Motion } from "./classes";

export interface FieldStack {
  stack: Readonly<Ref<FieldEntry[]>>;
  motion: Readonly<Ref<Motion>>;
  navigate: (next: FieldEntry[], nextMotion?: Motion) => void;
  /** Opens a field nested in the last of `parents`. */
  openNested: (parents: FieldEntry[]) => NavigateFn;
}

/** The path to the nested field open in a panel. */
export function useFieldStack(): FieldStack {
  const engine = useDataEngine();
  const { generateDefault } = useSchemaUtils();
  const stack = shallowRef<FieldEntry[]>([]);
  const motion = shallowRef<Motion>("forward");

  function navigate(next: FieldEntry[], nextMotion?: Motion) {
    const target = next.at(-1);
    if (target) {
      engine.value.init(target.fieldName, () => {
        const field = resolveField(target.schema, undefined);
        return field ? generateDefault(field) : undefined;
      });
    }
    motion.value = nextMotion ?? (next.length >= stack.value.length ? "forward" : "back");
    stack.value = next;
  }

  return {
    stack,
    motion,
    navigate,
    openNested(parents) {
      return (entry, siblings) =>
        navigate([...parents, { ...entry, siblings: getNestedFields(engine.value, siblings) }]);
    },
  };
}
