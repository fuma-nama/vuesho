import type { Component } from "vue";

// A component of the theme, like a layout or a body, is the component or a function that imports it, as a lazy route
// component of Vue Router is. As there, a functional component declares its props to be told from such a function.

/**
 * The module of a component of the theme. A body's module can export more than its component, like the components of
 * the table of contents of the page it renders.
 */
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
