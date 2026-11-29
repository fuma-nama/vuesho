import { useFieldValue, type FieldKey } from "@vuesho/stf";
import type { PlaygroundClientOptions } from "@vuesho/openapi/playground";

export { default } from "./PlaygroundClient.vue";
export { DefaultResultDisplay } from "../components/result-display";
export type {
  ParameterFieldContext,
  PlaygroundClientOptions,
  ResultDisplayProps,
} from "@vuesho/openapi/playground";

/** The props of the playground. Its attributes go to the endpoint bar. */
export type PlaygroundClientProps = PlaygroundClientOptions;

export const Custom = {
  /** Gives the value of a field of the playground and its setter, for a field of `renderParameterField`. */
  useController(
    fieldName: FieldKey,
    options?: {
      defaultValue?: unknown;
    },
  ) {
    const [value, setValue] = useFieldValue(fieldName, options);
    return {
      value,
      setValue,
    };
  },
};
