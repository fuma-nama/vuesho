import { expect, vi } from "vitest";
import { createApp, h, nextTick, type Component } from "vue";
import type { PluginTheme, Theme } from "vuesho/client";
import type { Site } from "../../vuesho/src/site/site";
import { mount } from "./dom";
import { getSearchDialogProps, serve } from "./serve";
import { createTestState } from "./state";

const findInput = () => document.querySelector<HTMLInputElement>("[data-fd-search-dialog-input]");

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

export async function typeQuery(query: string) {
  const field = findInput()!;
  field.value = query;
  field.dispatchEvent(new Event("input"));
  await nextTick();
}

export const readSearchResults = () =>
  [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent?.trim());
