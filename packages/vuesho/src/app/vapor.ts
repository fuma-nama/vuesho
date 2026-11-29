import type { App, Plugin } from "vue";

// A component in Vapor mode renders in an app of the virtual DOM once the app has `vaporInteropPlugin` of Vue 3.6
// (https://github.com/vuejs/core/releases/tag/v3.6.0-beta.1). Each Vapor component of the site imports a module that
// hands the plugin here (`vite/vapor.ts`), so only a site with one loads the runtime of Vapor. The server needs no
// interop, since it renders a Vapor component with Vue's server renderer, and Vue's build for Node lacks the plugin.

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

/** Gives the app of the browser the interop that a component handed before the app was created. */
export function setVaporApp(created: App): void {
  app = created;
  if (interop) created.use(interop);
}
