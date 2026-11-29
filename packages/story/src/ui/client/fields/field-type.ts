import { computed, toValue, type MaybeRefOrGetter, type Ref } from "vue";
import {
  stringifyFieldKey,
  useDataEngine,
  useFieldValue,
  useNamespace,
  type FieldKey,
} from "@vuesho/stf";
import { getDefaultValue, isValid, type TypeNode } from "@vuesho/story/type-tree";

/** The select of the members of a union, which `TypeSelect` renders. */
export interface TypeSelector {
  value: number;
  options: TypeNode[];
  onChange: (index: number) => void;
}

/**
 * The type a field is edited as: the selected member of a union, with the select that changes it.
 */
export function useFieldType(
  fieldName: MaybeRefOrGetter<FieldKey>,
  node: MaybeRefOrGetter<TypeNode>,
): { node: Readonly<Ref<TypeNode>>; selector: Readonly<Ref<TypeSelector | undefined>> } {
  const engine = useDataEngine();
  // Stored outside the arguments, as a value can match several members.
  const selections = useNamespace({ namespace: "unions", initial: () => ({}) });
  const [selected, setSelected] = useFieldValue<number | undefined>(
    () => [stringifyFieldKey(toValue(fieldName))],
    { stf: selections },
  );
  const state = computed((): { node: TypeNode; selector?: TypeSelector } => {
    const current = toValue(node);
    const resolved = current.type === "intersection" ? current.intersection : current;
    if (resolved.type !== "union") return { node: resolved };

    const { types } = resolved;
    const index =
      selected.value ??
      Math.max(
        0,
        types.findIndex((item) => isValid(item, engine.value.get(toValue(fieldName)))),
      );
    const member = types[index]!;

    return {
      node: member.type === "intersection" ? member.intersection : member,
      selector: {
        value: index,
        options: types,
        onChange(next) {
          setSelected(next);
          engine.value.update(toValue(fieldName), getDefaultValue(types[next]!));
        },
      },
    };
  });

  return {
    node: computed(() => state.value.node),
    selector: computed(() => state.value.selector),
  };
}
