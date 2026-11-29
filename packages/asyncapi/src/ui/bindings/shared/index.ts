import type { Component, FunctionalComponent } from "vue";

export { default as CodeRow } from "./CodeRow.vue";
export { default as DestinationChannelBinding } from "./DestinationChannelBinding.vue";
export { default as Fields } from "./Fields.vue";
export { default as GroupRow } from "./GroupRow.vue";
export { default as HeadersMessageBinding } from "./HeadersMessageBinding.vue";
export { default as JsonRow } from "./JsonRow.vue";
export { default as JsonValue } from "./JsonValue.vue";
export { default as Row } from "./Row.vue";
export { default as SchemaRow } from "./SchemaRow.vue";
export { default as TagsRow } from "./TagsRow.vue";
export { default as ValueRow } from "./ValueRow.vue";

export type BindingComponent = Component<{ binding: unknown }>;

export interface ProtocolBindingDefinition {
  label: string;
  Server: BindingComponent;
  Channel: BindingComponent;
  Operation: BindingComponent;
  Message: BindingComponent;
}

const Empty: FunctionalComponent<{ binding: unknown }> = () => null;

/** A protocol, whose bindings without fields for readers render nothing. */
export function createBinding({
  label,
  Server = Empty,
  Channel = Empty,
  Operation = Empty,
  Message = Empty,
}: Partial<ProtocolBindingDefinition> & { label: string }): ProtocolBindingDefinition {
  return { label, Server, Channel, Operation, Message };
}
