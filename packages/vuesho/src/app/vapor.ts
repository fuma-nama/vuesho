import type { App, Plugin } from "vue";

// Vue's build for Node lacks `vaporInteropPlugin`, and its server renderer renders a Vapor component without it.

let app: App | undefined;
let interop: Plugin | undefined;

/**
 * Installs Vue's interop of Vapor components in the app of the browser: at once, for a page that loads once the app is
 * created, or when it is created, for a component that loaded before it, like one in a slot of the theme.
 */
export function installVaporInterop(plugin: Plugin): void {
  interop = plugin;
  app?.use(plugin);
}

export function setVaporApp(created: App): void {
  app = created;
  if (interop) created.use(interop);
}
