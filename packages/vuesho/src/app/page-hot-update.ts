import type { PageModule } from "../markdown/outputs-server";
import { toPageDataPath } from "../pages/app-data";
import type { AppState } from "./app";

// Only the `import.meta.hot.accept()` of a page module receives its new module: the browser keeps a module by its URL,
// so importing the URL of the page again gives the old one.

export const hotUpdatedModules = new Map<string, PageModule>();
export const pageHotUpdateListeners = new Set<(file: string) => void>();

export const pagesOfModules = new Map<string, Set<string>>();

/** Takes the module that replaces a page module, from the `import.meta.hot.accept()` of the page module. */
export function applyPageHotUpdate(file: string, mod: PageModule): void {
  hotUpdatedModules.set(file, mod);
  for (const listener of pageHotUpdateListeners) listener(file);
}

export function forgetPagesOfModule(state: AppState, file: string): boolean {
  for (const url of pagesOfModules.get(file) ?? []) state.load.forget(toPageDataPath(url));
  return state.shown.value?.files.includes(file) ?? false;
}
