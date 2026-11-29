export { default as TypeTable } from "./TypeTable.vue";

export interface ParameterNode {
  name: string;
  description: string;
}

export interface TypeNode {
  /** An additional description of the field. */
  description?: string;

  /** The type signature, in short. */
  type: string;

  /** The full type signature. */
  typeDescription?: string;

  /** A link for the type. */
  typeDescriptionLink?: string;

  default?: string;

  required?: boolean;
  deprecated?: boolean;

  /** The parameters, if the type is a function. */
  parameters?: ParameterNode[];

  returns?: string;
}
