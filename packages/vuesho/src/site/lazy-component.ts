import type { Component } from "vue";

// As with a lazy route component of Vue Router, a functional component declares its props to be told from a function
// that imports one.

type ComponentModule = { default: Component; tocComponents?: Readonly<Record<string, unknown>> };

export async function loadComponentModule(value: object): Promise<ComponentModule> {
  if (typeof value === "object" || "props" in value || "displayName" in value) {
    return { default: value as Component };
  }

  const loaded = await (value as () => Promise<Component | ComponentModule>)();
  return "default" in loaded ? (loaded as ComponentModule) : { default: loaded };
}

export async function loadComponent(value: object): Promise<Component> {
  const loaded = await loadComponentModule(value);
  return loaded.default;
}
