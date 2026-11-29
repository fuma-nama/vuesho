import type { PageOperationProps } from "@vuesho/openapi/client";

export { default as Operation } from "./Operation.vue";

export interface OperationProps extends PageOperationProps {
  headingLevel?: number;
}
