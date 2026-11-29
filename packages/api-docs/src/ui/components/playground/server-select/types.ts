import type { Component } from "vue";

export interface ServerOption {
  value: string;
  label: string | Component;
  /** Keeps the popover open after it is selected, to edit its variables. */
  hasVariables?: boolean;
}

export interface ServerVariable {
  enum?: string[];
  description?: string;
  examples?: string[];
}
