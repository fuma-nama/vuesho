import type { Component } from "vue";

export interface SegmentedItem {
  value: string;
  label: string | Component;
}
