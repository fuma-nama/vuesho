import type { PageModule } from "../markdown/outputs-server";
import { toPageDataPath } from "../pages/app-data";
import type { AppState } from "./app";

// In development, a page module takes its hot update in its own `import.meta.hot.accept()`, which the compiler adds
// (`markdown/vite/plugin.ts`), since only that callback receives the new module: the browser keeps a module by its URL,
// so the app importing the URL of the page again would get the old one.

/** The module that last replaced each page module, by its file, which the page renders from then on. */
export const hotUpdatedModules = new Map<string, PageModule>();
/** The apps, which forget the pages of an updated module. */
export const pageHotUpdateListeners = new Set<(file: string) => void>();

/**
 * The pages that each module renders, by its file, in development in the browser. One file can be several pages: a
 * file with params is a page per value, and a language without its own file shows the file of another language.
 */
export const pagesOfModules = new Map<string, Set<string>>();

/** Takes the module that replaces a page module, from the `import.meta.hot.accept()` of the page module. */
export function applyPageHotUpdate(file: string, mod: PageModule): void {
  hotUpdatedModules.set(file, mod);
  for (const listener of pageHotUpdateListeners) listener(file);
}

/** Forgets what the app loaded for the pages that render a module, and tells whether the page shown renders it. */
export function forgetPagesOfModule(state: AppState, file: string): boolean {
  for (const url of pagesOfModules.get(file) ?? []) state.load.forget(toPageDataPath(url));
  return state.shown.value?.files.includes(file) ?? false;
}
