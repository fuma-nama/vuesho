// The search dialog of a plugin in the app of a site, as a reader opens it and searches, for the tests of the packages
// of search services.
import { expect, vi } from "vitest";
import { createApp, h, nextTick, type Component } from "vue";
import type { PluginTheme, Theme } from "vuesho/client";
import type { Site } from "../../vuesho/src/site/site";
import { mount } from "./dom";
import { getSearchDialogProps, serve } from "./serve";
import { createTestState } from "./state";

const findInput = () => document.querySelector<HTMLInputElement>("[data-fd-search-dialog-input]");

/**
 * Opens the dialog that `theme`, the theme of a search plugin, gives the slot `search-dialog`, with the options the
 * server of `site` gives the dialog in `lang`, and waits for its input. The app has `theme` as the theme of a plugin,
 * then the site's `theme`, as a site's app has them, so the dialog renders the slots they fill, like `search-footer`.
 */
export async function openSearchDialog(
  site: Site,
  theme: PluginTheme,
  lang = "en",
  own: Theme = {},
) {
  const props = await getSearchDialogProps(serve(site), lang);
  const plugins = [{ plugin: "search", module: "search/theme", theme }];
  const { provide } = await createTestState({ lang, plugins, theme: own });
  const dialog = [theme.slots!["search-dialog"]].flat()[0] as Component;
  const app = createApp(() => h(dialog, { ...props, open: true }));
  provide(app);
  mount(app);
  await vi.waitFor(() => expect(findInput()).not.toBeNull());
}

/** Types a query into the open dialog. */
export async function typeQuery(query: string) {
  const field = findInput()!;
  field.value = query;
  field.dispatchEvent(new Event("input"));
  await nextTick();
}

/** The texts of the results the dialog shows. */
export const readSearchResults = () =>
  [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent?.trim());
