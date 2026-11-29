import { inject, type Component, type InjectionKey, type Ref } from "vue";
import type { AuthField, AuthPanelProps } from "@vuesho/openapi/playground";

/** A panel of an auth field to open. */
export interface AuthTarget {
  field: AuthField;
  component: Component<AuthPanelProps>;
}

/** The auth field whose rows render, which `AuthValue` and `AuthPanelRow` read. */
export interface AuthFieldContext {
  field: Readonly<Ref<AuthField>>;
  onAuthorize: (target: AuthTarget) => void;
}

export const AuthFieldKey: InjectionKey<AuthFieldContext> = Symbol.for("fd-openapi-auth-field");

export function useAuthField(): AuthFieldContext {
  return inject(AuthFieldKey)!;
}
